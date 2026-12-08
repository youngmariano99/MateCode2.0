import { db } from "../../../offline/dexie/db";
import { Resultado } from "../../../shared/utilidades/resultado";
import { ErrorDominio } from "../../../domain/errores/error-base";
import {
  avisosMinimosDelArbol,
  importarArbolPersonalSchema,
  importarProyectoBajoObjetivoSchema,
  normalizarInputProyectos,
  importarEntregableBajoProyectoSchema,
  normalizarInputEntregables,
  importarActividadesBajoEntregableSchema,
  normalizarInputActividades,
  importarFasesBajoEntregableSchema,
  type ItemObjetivoJson,
  type ItemProyectoJson,
  type ItemEntregableJson,
  type ItemActividadJson,
  type ItemFaseJson,
} from "../../../domain/entidades/planificacion-jerarquica.entity";
import { GestionarAreasUseCase } from "./gestionar-areas.use-case";
import { GestionarObjetivosUseCase } from "./gestionar-objetivos.use-case";
import { GestionarProyectosPersonalUseCase } from "./gestionar-proyectos-personal.use-case";
import { GestionarEntregablesUseCase } from "./gestionar-entregables.use-case";
import { GestionarActividadesUseCase } from "./gestionar-actividades.use-case";
import { GestionarFasesUseCase } from "./gestionar-fases.use-case";
import { DistribuirPlanUseCase } from "./distribuir-plan.use-case";
import { GestionarProcedimientosUseCase } from "./gestionar-procedimientos.use-case";
import { GestionarProgresionNivelesUseCase } from "./gestionar-progresion-niveles.use-case";
import {
  expandirReparto,
  type RepartoJson,
} from "../../../domain/entidades/distribucion-personal.entity";
import {
  obtenerDiaTareaHoy,
  sumarDias,
} from "../../../domain/entidades/personal.entity";

/** Arma un mensaje legible a partir de los issues de zod — mismo criterio que en importar-planificacion.use-case.ts. */
function mensajeDeIssues(
  issues: { path: PropertyKey[]; message: string }[]
): string {
  return issues
    .map((i) => `${i.path.map(String).join(".") || "(raíz)"}: ${i.message}`)
    .join(" — ");
}

interface ResultadoCreacion {
  creados: number;
  /** Elementos que ya existían (mismo título bajo el mismo padre) y se reusaron en vez de duplicarse. */
  omitidos: number;
  errores: string[];
}

function combinar(...resultados: ResultadoCreacion[]): ResultadoCreacion {
  return resultados.reduce(
    (acc, r) => ({
      creados: acc.creados + r.creados,
      omitidos: acc.omitidos + r.omitidos,
      errores: [...acc.errores, ...r.errores],
    }),
    { creados: 0, omitidos: 0, errores: [] as string[] }
  );
}

function igual(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Arma la jerarquía Área→Objetivo→Proyecto→Entregable→Actividad a partir
 * del JSON que devuelve una IA — un solo use-case, 5 puntos de entrada
 * (árbol completo / objetivo / proyecto / entregable / actividades), todos
 * validados con zod antes de tocar nada y todos delegando en los use-cases
 * ya existentes (mismos límites, misma auditoría, mismo recompute). Los
 * niveles ya existentes se resuelven por título EXACTO (como
 * `resolverEjercicioPorNombre` en rutinas); si no matchea, no se inventa un
 * id — se reporta como no encontrado y se sigue con el resto (aditivo, no
 * bloqueante), salvo que el nivel de entrada completo dependa de esa
 * resolución (ver cada método).
 */
export class ImportarArbolPersonalUseCase {
  private readonly areas = new GestionarAreasUseCase();
  private readonly objetivos = new GestionarObjetivosUseCase();
  private readonly proyectos = new GestionarProyectosPersonalUseCase();
  private readonly entregables = new GestionarEntregablesUseCase();
  private readonly actividades = new GestionarActividadesUseCase();
  private readonly fases = new GestionarFasesUseCase();
  private readonly distribuir = new DistribuirPlanUseCase();
  private readonly procedimientos = new GestionarProcedimientosUseCase();
  private readonly progresionNiveles = new GestionarProgresionNivelesUseCase();

  /** Expande un "reparto" compacto a una Actividad por día con cantidad, heredando del padre lo que falte. */
  private async crearReparto(
    reparto: RepartoJson,
    entregableId: string,
    contexto: {
      diaInicio: string;
      diaLimite: string;
      total?: number;
      unidad?: string;
      bandaAceptable?: number;
      procedimientoId?: string;
    }
  ): Promise<ResultadoCreacion> {
    const expandido = expandirReparto(reparto, contexto);
    if (expandido.porDia.length === 0) {
      return {
        creados: 0,
        omitidos: 0,
        errores: [
          `Reparto "${reparto.descripcion}": no hay días ni cantidad para repartir (revisá fechas, días de la semana y el total).`,
        ],
      };
    }
    const r = await this.distribuir.crearActividadesDeReparto(
      entregableId,
      expandido,
      contexto.procedimientoId
    );
    return {
      creados: r.creadas,
      omitidos: r.omitidas,
      errores: r.errores.map((e) => `Reparto "${reparto.descripcion}" ${e}`),
    };
  }

  private async resolverOCrearArea(
    areaTitulo: string
  ): Promise<Resultado<string>> {
    const existente = await db.area_personal
      .filter(
        (a) => a.nombre.toLowerCase().trim() === areaTitulo.toLowerCase().trim()
      )
      .first();
    if (existente) return Resultado.exito(existente.id);
    return this.areas.crearArea({ nombre: areaTitulo });
  }

  private async crearActividad(
    item: ItemActividadJson,
    entregableId: string
  ): Promise<ResultadoCreacion> {
    const yaExiste = await db.actividad
      .where("entregableId")
      .equals(entregableId)
      .filter(
        (a) =>
          a.estado !== "cancelada" &&
          a.estado !== "descartada" &&
          igual(a.descripcion, item.descripcion) &&
          a.diaTarea === item.diaTarea
      )
      .first();
    if (yaExiste) return { creados: 0, omitidos: 1, errores: [] };
    const res = await this.actividades.crearActividad({
      entregableId,
      tipo: item.tipo,
      descripcion: item.descripcion,
      diaTarea: item.diaTarea,
      cantidadObjetivo: item.cantidadObjetivo,
      unidad: item.unidad,
      procedimientoId: item.procedimientoId,
    });
    if (!res.ok) {
      return {
        creados: 0,
        omitidos: 0,
        errores: [`Actividad "${item.descripcion}": ${res.error!.mensaje}`],
      };
    }
    return { creados: 1, omitidos: 0, errores: [] };
  }

  private async crearEntregableConHijos(
    item: ItemEntregableJson,
    proyectoId: string,
    objetivoId: string
  ): Promise<ResultadoCreacion> {
    // Idempotente: mismo título bajo el mismo proyecto = mismo entregable.
    // Se reusa y se siguen completando sus hijos (los que ya existen se omiten).
    const existente = await db.entregable
      .where("proyectoId")
      .equals(proyectoId)
      .filter((e) => e.estado !== "archivado" && igual(e.titulo, item.titulo))
      .first();
    let entregableId: string;
    let diaInicioEfectivo: string;
    let diaLimiteEfectivo: string;
    let propio: ResultadoCreacion;
    if (existente) {
      entregableId = existente.id;
      diaInicioEfectivo = existente.diaInicio;
      diaLimiteEfectivo = existente.diaLimite;
      propio = { creados: 0, omitidos: 1, errores: [] };
    } else {
      const proy = await db.proyecto_personal.get(proyectoId);
      diaInicioEfectivo =
        item.diaInicio ?? proy?.diaInicio ?? obtenerDiaTareaHoy();
      diaLimiteEfectivo =
        item.diaLimite ?? proy?.diaLimite ?? sumarDias(diaInicioEfectivo, 7);
      const res = await this.entregables.crearEntregable({
        proyectoId,
        objetivoId,
        titulo: item.titulo,
        diaInicio: diaInicioEfectivo,
        diaLimite: diaLimiteEfectivo,
        cantidadObjetivo: item.cantidadObjetivo,
        unidad: item.unidad,
        bandaAceptable: item.bandaAceptable,
        bandaMejorable: item.bandaMejorable,
        recurrencia: item.recurrencia,
      });
      if (!res.ok) {
        return {
          creados: 0,
          omitidos: 0,
          errores: [`Entregable "${item.titulo}": ${res.error!.mensaje}`],
        };
      }
      entregableId = res.valor!;
      propio = { creados: 1, omitidos: 0, errores: [] };
    }

    // Soporte para Procedimiento/SOP opcional en el entregable
    let procedimientoId: string | undefined = item.procedimientoId;
    let procRes: ResultadoCreacion = { creados: 0, omitidos: 0, errores: [] };

    if (item.procedimiento) {
      const existenteProc = await db.procedimiento
        .filter(
          (p) => !p.eliminadoEn && igual(p.titulo, item.procedimiento!.titulo)
        )
        .first();
      if (existenteProc) {
        procedimientoId = existenteProc.id;
        procRes = { creados: 0, omitidos: 1, errores: [] };
      } else {
        const resProc = await this.procedimientos.crearProcedimiento({
          titulo: item.procedimiento.titulo,
          descripcion: item.procedimiento.descripcion,
          categoria: item.procedimiento.categoria,
          clienteId: item.procedimiento.clienteId,
          areaId: item.procedimiento.areaId,
          proyectoPersonalId: proyectoId,
          entregableId,
          pasos: item.procedimiento.pasos.map((p, idx) => ({
            orden: p.orden ?? idx + 1,
            titulo: p.titulo,
            descripcion: p.descripcion,
            duracionEstimadaMin: p.duracionEstimadaMin,
            esObligatorio: p.esObligatorio ?? true,
          })),
        });
        if (resProc.ok) {
          procedimientoId = resProc.valor;
          procRes = { creados: 1, omitidos: 0, errores: [] };
        } else {
          procRes = {
            creados: 0,
            omitidos: 0,
            errores: [
              `Procedimiento "${item.procedimiento.titulo}": ${resProc.error!.mensaje}`,
            ],
          };
        }
      }
    }

    const hijosActividades = await Promise.all(
      item.actividades.map((a) =>
        this.crearActividad(
          {
            ...a,
            procedimientoId: a.procedimientoId ?? procedimientoId,
          },
          entregableId
        )
      )
    );
    const hijosFases = await Promise.all(
      item.fases.map((f) => this.crearFase(f, entregableId))
    );
    const hijosReparto = item.reparto
      ? [
          await this.crearReparto(item.reparto, entregableId, {
            diaInicio: diaInicioEfectivo,
            diaLimite: diaLimiteEfectivo,
            total: item.cantidadObjetivo,
            unidad: item.unidad,
            bandaAceptable: item.bandaAceptable,
            procedimientoId,
          }),
        ]
      : [];

    const resEscalera: ResultadoCreacion[] = [];
    if (item.escaleraNiveles) {
      const rEsc = await this.progresionNiveles.guardarEscalera({
        entidadTipo: "entregable",
        entidadId: entregableId,
        nombre: item.titulo,
        nivelActual: item.escaleraNiveles.nivelActual,
        niveles: item.escaleraNiveles.niveles,
        reglas: item.escaleraNiveles.reglas,
      });
      resEscalera.push(
        rEsc.ok
          ? { creados: 1, omitidos: 0, errores: [] }
          : {
              creados: 0,
              omitidos: 0,
              errores: [`Niveles de "${item.titulo}": ${rEsc.error!.mensaje}`],
            }
      );
    }

    return combinar(
      propio,
      procRes,
      ...hijosActividades,
      ...hijosFases,
      ...hijosReparto,
      ...resEscalera
    );
  }

  private async crearProyectoConHijos(
    item: ItemProyectoJson,
    objetivoId: string
  ): Promise<ResultadoCreacion> {
    const existente = await db.proyecto_personal
      .where("objetivoId")
      .equals(objetivoId)
      .filter((p) => p.estado !== "archivado" && igual(p.titulo, item.titulo))
      .first();
    let proyectoId: string;
    let propio: ResultadoCreacion;
    if (existente) {
      proyectoId = existente.id;
      propio = { creados: 0, omitidos: 1, errores: [] };
    } else {
      const res = await this.proyectos.crearProyecto({
        objetivoId,
        titulo: item.titulo,
        diaInicio: item.diaInicio ?? obtenerDiaTareaHoy(),
        diaLimite: item.diaLimite,
        cantidadObjetivo: item.cantidadObjetivo,
        unidad: item.unidad,
        bandaAceptable: item.bandaAceptable,
        bandaMejorable: item.bandaMejorable,
      });
      if (!res.ok) {
        return {
          creados: 0,
          omitidos: 0,
          errores: [`Proyecto "${item.titulo}": ${res.error!.mensaje}`],
        };
      }
      proyectoId = res.valor!;
      propio = { creados: 1, omitidos: 0, errores: [] };
    }
    const hijos = await Promise.all(
      item.entregables.map((e) =>
        this.crearEntregableConHijos(e, proyectoId, objetivoId)
      )
    );
    return combinar(propio, ...hijos);
  }

  private async crearObjetivoConHijos(
    item: ItemObjetivoJson,
    areaId: string
  ): Promise<ResultadoCreacion> {
    const existente = await db.objetivo_cuantificable
      .where("areaId")
      .equals(areaId)
      .filter(
        (o) =>
          (o.estado === "activo" || o.estado === "vencido") &&
          igual(o.titulo, item.titulo)
      )
      .first();
    let objetivoId: string;
    let propio: ResultadoCreacion;
    if (existente) {
      objetivoId = existente.id;
      propio = { creados: 0, omitidos: 1, errores: [] };
    } else {
      const res = await this.objetivos.crearObjetivo({
        titulo: item.titulo,
        unidad: item.unidad,
        cantidadObjetivo: item.cantidadObjetivo,
        bandaAceptable: item.bandaAceptable,
        bandaMejorable: item.bandaMejorable,
        diaInicio: item.diaInicio ?? obtenerDiaTareaHoy(),
        diaLimite: item.diaLimite,
        areaId,
      });
      if (!res.ok) {
        return {
          creados: 0,
          omitidos: 0,
          errores: [`Objetivo "${item.titulo}": ${res.error!.mensaje}`],
        };
      }
      objetivoId = res.valor!;
      propio = { creados: 1, omitidos: 0, errores: [] };
    }
    const hijos = await Promise.all(
      item.proyectos.map((p) => this.crearProyectoConHijos(p, objetivoId))
    );
    return combinar(propio, ...hijos);
  }

  private resultadoFinal(
    r: ResultadoCreacion,
    etiqueta: string
  ): Resultado<string> {
    if (r.creados === 0 && r.omitidos === 0) {
      return Resultado.falla(
        new ErrorDominio(
          r.errores.length > 0
            ? r.errores.join(" — ")
            : `No se creó ningún ${etiqueta}.`
        )
      );
    }
    const omitidos =
      r.omitidos > 0
        ? ` ${r.omitidos} ya existían (mismo título bajo el mismo padre) y se reusaron o se omitieron, sin duplicar.`
        : "";
    return Resultado.exito(
      (r.creados === 0
        ? "Nada nuevo para crear."
        : `${r.creados} elemento(s) creado(s).`) +
        omitidos +
        (r.errores.length > 0 ? ` Con errores: ${r.errores.join(" — ")}` : "")
    );
  }

  /** Árbol completo (o solo Objetivo, si los items no traen "proyectos") — resuelve/crea el Área por título. */
  public async importarArbol(items: unknown[]): Promise<Resultado<string>> {
    const parsed = importarArbolPersonalSchema.safeParse(items[0] ?? {});
    if (!parsed.success) {
      return Resultado.falla(
        new ErrorDominio(
          `El JSON no tiene la estructura esperada: ${mensajeDeIssues(parsed.error.issues)}`
        )
      );
    }
    const area = await this.resolverOCrearArea(parsed.data.areaTitulo);
    if (!area.ok) return area;

    const resultados = await Promise.all(
      parsed.data.objetivosNuevos.map((o) =>
        this.crearObjetivoConHijos(o, area.valor)
      )
    );
    const final = this.resultadoFinal(combinar(...resultados), "objetivo");
    if (!final.ok) return final;
    const avisos = avisosMinimosDelArbol(parsed.data.objetivosNuevos);
    return Resultado.exito(
      final.valor +
        (avisos.length > 0 ? ` Ojo con los mínimos: ${avisos.join(" | ")}` : "")
    );
  }

  /** Igual que importarArbol — nombre propio para el prompt "solo Objetivo" (misma estructura, sin nivel de Proyecto). */
  public async importarObjetivo(items: unknown[]): Promise<Resultado<string>> {
    return this.importarArbol(items);
  }

  /** Proyecto(s) (con o sin Entregables/Actividades anidados) bajo uno o varios Objetivos YA EXISTENTES, resuelto por título exacto. */
  public async importarProyecto(items: unknown[]): Promise<Resultado<string>> {
    const grupos = normalizarInputProyectos(items);
    if (grupos.length === 0) {
      const parsed = importarProyectoBajoObjetivoSchema.safeParse(
        items[0] ?? {}
      );
      if (!parsed.success) {
        return Resultado.falla(
          new ErrorDominio(
            `El JSON no tiene la estructura esperada: ${mensajeDeIssues(parsed.error.issues)}`
          )
        );
      }
    }

    const todosResultados: ResultadoCreacion[] = [];

    for (const grupo of grupos) {
      const objetivo = await db.objetivo_cuantificable
        .filter(
          (o) =>
            o.titulo.toLowerCase().trim() ===
              grupo.objetivoTitulo.toLowerCase().trim() &&
            (o.estado === "activo" || o.estado === "vencido")
        )
        .first();

      if (!objetivo) {
        return Resultado.falla(
          new ErrorDominio(
            `No se encontró un objetivo activo con el título "${grupo.objetivoTitulo}".`
          )
        );
      }

      const resultadosGrupo = await Promise.all(
        grupo.proyectosNuevos.map((p) =>
          this.crearProyectoConHijos(p, objetivo.id)
        )
      );
      todosResultados.push(...resultadosGrupo);
    }

    return this.resultadoFinal(combinar(...todosResultados), "proyecto");
  }

  /** Entregable(s) (con o sin Actividades anidadas) bajo uno o varios Proyectos YA EXISTENTES, resuelto por título exacto. */
  public async importarEntregable(
    items: unknown[]
  ): Promise<Resultado<string>> {
    const grupos = normalizarInputEntregables(items);
    if (grupos.length === 0) {
      const parsed = importarEntregableBajoProyectoSchema.safeParse(
        items[0] ?? {}
      );
      if (!parsed.success) {
        return Resultado.falla(
          new ErrorDominio(
            `El JSON no tiene la estructura esperada: ${mensajeDeIssues(parsed.error.issues)}`
          )
        );
      }
    }

    const todosResultados: ResultadoCreacion[] = [];

    for (const grupo of grupos) {
      const proyecto = await db.proyecto_personal
        .filter(
          (p) =>
            p.titulo.toLowerCase().trim() ===
              grupo.proyectoTitulo.toLowerCase().trim() &&
            p.estado !== "archivado"
        )
        .first();

      if (!proyecto) {
        return Resultado.falla(
          new ErrorDominio(
            `No se encontró un proyecto activo con el título "${grupo.proyectoTitulo}".`
          )
        );
      }

      const resultados = await Promise.all(
        grupo.entregablesNuevos.map((e) =>
          this.crearEntregableConHijos(e, proyecto.id, proyecto.objetivoId)
        )
      );
      todosResultados.push(...resultados);
    }

    return this.resultadoFinal(combinar(...todosResultados), "entregable");
  }

  /** Actividad(es) bajo Entregable(s) ya existentes, resuelto por título exacto (soporta objeto individual, array o por área). */
  public async importarActividades(
    items: unknown[]
  ): Promise<Resultado<string>> {
    let grupos = normalizarInputActividades(items);
    if (grupos.length === 0 && items.length > 0) {
      grupos = normalizarInputActividades(items[0]);
    }

    if (grupos.length === 0) {
      const parsed = importarActividadesBajoEntregableSchema.safeParse(
        items[0] ?? {}
      );
      if (!parsed.success) {
        return Resultado.falla(
          new ErrorDominio(
            `El JSON no tiene la estructura esperada: ${mensajeDeIssues(parsed.error.issues)}`
          )
        );
      }
    }

    const todosResultados: ResultadoCreacion[] = [];

    for (const grupo of grupos) {
      const entregable = await db.entregable
        .filter(
          (e) =>
            e.titulo.toLowerCase().trim() ===
              grupo.entregableTitulo.toLowerCase().trim() &&
            e.estado !== "archivado"
        )
        .first();

      if (!entregable) {
        return Resultado.falla(
          new ErrorDominio(
            `No se encontró un entregable activo con el título "${grupo.entregableTitulo}".`
          )
        );
      }

      const resultados = await Promise.all(
        grupo.actividadesNuevas.map((a) =>
          this.crearActividad(a, entregable.id)
        )
      );
      const repartos: ResultadoCreacion[] = [];
      for (const r of grupo.repartos) {
        repartos.push(
          await this.crearReparto(r, entregable.id, {
            diaInicio: entregable.diaInicio,
            diaLimite: entregable.diaLimite,
            total: entregable.cantidadObjetivo,
            unidad: entregable.unidad,
          })
        );
      }
      const resEscalera: ResultadoCreacion[] = [];
      if (grupo.escaleraNiveles) {
        const rEsc = await this.progresionNiveles.guardarEscalera({
          entidadTipo: "entregable",
          entidadId: entregable.id,
          nombre: entregable.titulo,
          nivelActual: grupo.escaleraNiveles.nivelActual,
          niveles: grupo.escaleraNiveles.niveles,
          reglas: grupo.escaleraNiveles.reglas,
        });
        resEscalera.push(
          rEsc.ok
            ? { creados: 1, omitidos: 0, errores: [] }
            : {
                creados: 0,
                omitidos: 0,
                errores: [
                  `Niveles de "${entregable.titulo}": ${rEsc.error!.mensaje}`,
                ],
              }
        );
      }
      todosResultados.push(...resultados, ...repartos, ...resEscalera);
    }

    return this.resultadoFinal(combinar(...todosResultados), "actividad");
  }

  private async crearFase(
    item: ItemFaseJson,
    entregableId: string
  ): Promise<ResultadoCreacion> {
    // Idempotente: misma fase (título) bajo el mismo entregable = la misma.
    // Si ya existía igual se omite, pero su reparto se revisa igual (los días
    // que ya tienen actividad se saltean solos).
    const existente = await db.fase_personal
      .where("entregableId")
      .equals(entregableId)
      .filter((f) => igual(f.titulo, item.titulo))
      .first();
    let propio: ResultadoCreacion;
    if (existente) {
      propio = { creados: 0, omitidos: 1, errores: [] };
    } else {
      const res = await this.fases.crearFase({
        entregableId,
        titulo: item.titulo,
        orden: item.orden,
        diaInicio: item.diaInicio,
        diaLimite: item.diaLimite,
        cantidadObjetivo: item.cantidadObjetivo,
        unidad: item.unidad,
        bandaAceptable: item.bandaAceptable,
        bandaMejorable: item.bandaMejorable,
      });
      if (!res.ok) {
        return {
          creados: 0,
          omitidos: 0,
          errores: [`Fase "${item.titulo}": ${res.error!.mensaje}`],
        };
      }
      propio = { creados: 1, omitidos: 0, errores: [] };
    }
    if (item.reparto) {
      const hijos = await this.crearReparto(item.reparto, entregableId, {
        diaInicio: item.diaInicio,
        diaLimite: item.diaLimite,
        total: item.cantidadObjetivo,
        unidad: item.unidad,
        bandaAceptable: item.bandaAceptable,
      });
      return combinar(propio, hijos);
    }
    return propio;
  }

  /** Fase(s) bajo un Entregable YA EXISTENTE, resuelto por título exacto. */
  public async importarFases(items: unknown[]): Promise<Resultado<string>> {
    const parsed = importarFasesBajoEntregableSchema.safeParse(items[0] ?? {});
    if (!parsed.success) {
      return Resultado.falla(
        new ErrorDominio(
          `El JSON no tiene la estructura esperada: ${mensajeDeIssues(parsed.error.issues)}`
        )
      );
    }
    const entregable = await db.entregable
      .filter(
        (e) =>
          e.titulo.toLowerCase().trim() ===
            parsed.data.entregableTitulo.toLowerCase().trim() &&
          e.estado !== "archivado"
      )
      .first();
    if (!entregable) {
      return Resultado.falla(
        new ErrorDominio(
          `No se encontró un entregable activo con el título "${parsed.data.entregableTitulo}".`
        )
      );
    }
    const resultados = await Promise.all(
      parsed.data.fasesNuevas.map((f) => this.crearFase(f, entregable.id))
    );
    return this.resultadoFinal(combinar(...resultados), "fase");
  }
}
