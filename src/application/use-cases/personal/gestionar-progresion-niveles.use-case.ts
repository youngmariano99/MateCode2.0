import { db } from "../../../offline/dexie/db";
import { QueueService } from "../../../offline/services/queue.service";
import { Resultado } from "../../../shared/utilidades/resultado";
import {
  ErrorDominio,
  ErrorNoEncontrado,
  ErrorValidacion,
} from "../../../domain/errores/error-base";
import { registrarHistorialPersonal } from "../../servicios/registrar-historial-personal.service";
import {
  calcularCumplimientoSemanalPonderado,
  calcularSemanaAdaptada,
  crearProgresionNivelesSchema,
  evaluarTransicionNivel,
  generarNivelDescargaAutomatico,
  ordenarNiveles,
  PRESETS_REGLAS_NIVEL,
  type AccionTransicionNivel,
  type CrearProgresionNivelesInput,
  type DefinicionNivel,
  type EntidadProgresionNiveles,
  type ProgresionNiveles,
  type ReglasTransicionNivel,
} from "../../../domain/entidades/progresion-niveles.entity";
import type { Actividad } from "../../../domain/entidades/actividad.entity";
import {
  lunesDeLaSemana,
  sumarDias,
} from "../../../domain/entidades/personal.entity";

export interface ActivarSemanaNivelInput {
  progresionId: string;
  nivelElegido: number;
  /** Día real de inicio de la semana (YYYY-MM-DD). Ej: lunes normal, o miércoles si arrancó tarde. */
  diaInicioReal: string;
  /** Cantidad de días disponibles para esta semana (1..7). Opcional: si falta, calcula hasta el domingo. */
  diasDisponibles?: number;
  /** Porcentaje cumplido en la semana anterior (para guardar en historial y racha). */
  porcentajeSemanaPrevia?: number;
  decision?: AccionTransicionNivel | "manual";
  forzadoSinCumplir?: boolean;
  notas?: string;
}

export interface ResultadoActivacionSemana {
  progresion: ProgresionNiveles;
  actividadesCreadas: number;
  diasActivos: string[];
  metaProporcional: number;
}

export class GestionarProgresionNivelesUseCase {
  public async obtenerPorEntidad(
    entidadTipo: EntidadProgresionNiveles,
    entidadId: string
  ): Promise<ProgresionNiveles | undefined> {
    return db.progresion_niveles
      .where("entidadId")
      .equals(entidadId)
      .and((p) => p.entidadTipo === entidadTipo && p.activo)
      .first();
  }

  public async guardarEscalera(
    input: CrearProgresionNivelesInput & { id?: string }
  ): Promise<Resultado<ProgresionNiveles>> {
    const parsed = crearProgresionNivelesSchema.safeParse(input);
    if (!parsed.success) {
      return Resultado.falla(
        new ErrorValidacion(
          parsed.error.issues.map((i) => i.message).join(" · ")
        )
      );
    }

    try {
      const data = parsed.data;
      const existente = input.id
        ? await db.progresion_niveles.get(input.id)
        : await this.obtenerPorEntidad(data.entidadTipo, data.entidadId);

      const ahora = Date.now();
      const nivelesOrdenados = ordenarNiveles(data.niveles);
      const reglas: ReglasTransicionNivel =
        data.reglas ?? PRESETS_REGLAS_NIVEL.estandar.reglas;

      const id =
        existente?.id ??
        `niv_${ahora}_${Math.random().toString(36).slice(2, 7)}`;
      const registro: ProgresionNiveles = {
        id,
        entidadTipo: data.entidadTipo,
        entidadId: data.entidadId,
        nombre: data.nombre,
        nivelActual: data.nivelActual,
        rachaSemanasNivelActual: existente?.rachaSemanasNivelActual ?? 0,
        niveles: nivelesOrdenados,
        reglas,
        semanaActiva: existente?.semanaActiva,
        historial: existente?.historial ?? [],
        activo: true,
        creadoEn: existente?.creadoEn ?? ahora,
        actualizadoEn: ahora,
      };

      await db.transaction(
        "rw",
        [db.progresion_niveles, db.cola_eventos],
        async () => {
          await db.progresion_niveles.put(registro);
          await QueueService.encolar(
            "progresion_niveles",
            existente ? "editar" : "crear",
            id,
            { ...registro }
          );
        }
      );

      return Resultado.exito(registro);
    } catch (err) {
      return Resultado.falla(
        new ErrorDominio(
          err instanceof Error
            ? err.message
            : "Error al guardar la escalera de niveles."
        )
      );
    }
  }

  public async eliminarEscalera(id: string): Promise<Resultado<void>> {
    try {
      const existente = await db.progresion_niveles.get(id);
      if (!existente) {
        return Resultado.falla(
          new ErrorNoEncontrado("Escalera de niveles no encontrada.")
        );
      }
      await db.transaction(
        "rw",
        [db.progresion_niveles, db.cola_eventos],
        async () => {
          await db.progresion_niveles.delete(id);
          await QueueService.encolar("progresion_niveles", "eliminar", id, {});
        }
      );
      return Resultado.exito(undefined);
    } catch (err) {
      return Resultado.falla(
        new ErrorDominio(
          err instanceof Error
            ? err.message
            : "Error al eliminar la escalera de niveles."
        )
      );
    }
  }

  /**
   * Activa un nivel específico para una semana (con día de inicio flexible y
   * cantidad de días disponibles). Registra la transición en el historial y,
   * si es un entregable personal, genera automáticamente las Actividades de esa
   * ventana; si es un bloque de entrenamiento, sincroniza sus rutinas programadas.
   */
  public async activarSemana(
    input: ActivarSemanaNivelInput
  ): Promise<Resultado<ResultadoActivacionSemana>> {
    try {
      const prog = await db.progresion_niveles.get(input.progresionId);
      if (!prog) {
        return Resultado.falla(
          new ErrorNoEncontrado("No se encontró la progresión de niveles.")
        );
      }

      let defNivel: DefinicionNivel | undefined = prog.niveles.find(
        (n) => n.nivel === input.nivelElegido
      );

      // Si eligió Nivel 0 (Descarga) y aún no existe explícito, lo generamos al vuelo
      if (!defNivel && input.nivelElegido === 0) {
        const nivelBase =
          prog.niveles.find((n) => n.nivel === prog.nivelActual) ??
          prog.niveles[0];
        if (nivelBase) {
          defNivel = generarNivelDescargaAutomatico(
            nivelBase,
            prog.entidadTipo
          );
        }
      }

      if (!defNivel) {
        return Resultado.falla(
          new ErrorValidacion(
            `El Nivel ${input.nivelElegido} no está definido en "${prog.nombre}".`
          )
        );
      }

      const ahora = Date.now();
      const diasPatron =
        defNivel.diasSemana ??
        (defNivel.rutinas
          ? Array.from(new Set(defNivel.rutinas.flatMap((r) => r.diasSemana)))
          : [1, 2, 3, 4, 5]);

      const adaptada = calcularSemanaAdaptada({
        diasSemanaNivel: diasPatron,
        diaInicioReal: input.diaInicioReal,
        diasDisponibles: input.diasDisponibles,
        cantidadPorDia: defNivel.cantidadPorDia ?? 1,
      });

      // Determinar decisión y nueva racha
      const decision: AccionTransicionNivel | "manual" =
        input.decision ??
        (defNivel.esDescarga || defNivel.nivel === 0
          ? "descarga"
          : defNivel.nivel > prog.nivelActual
            ? "subir"
            : defNivel.nivel < prog.nivelActual
              ? "bajar"
              : "mantener");

      const pctPrev = input.porcentajeSemanaPrevia;
      const cumplioSubirPrev =
        pctPrev !== undefined && pctPrev >= prog.reglas.umbralSubir;

      let nuevaRacha = prog.rachaSemanasNivelActual;
      if (defNivel.nivel !== prog.nivelActual) {
        nuevaRacha = 0;
      } else if (cumplioSubirPrev) {
        nuevaRacha = prog.rachaSemanasNivelActual + 1;
      } else if (pctPrev !== undefined) {
        nuevaRacha = 0;
      }

      const registroHistorial =
        pctPrev !== undefined || prog.semanaActiva
          ? {
              semanaInicio:
                prog.semanaActiva?.lunesSemana ??
                lunesDeLaSemana(input.diaInicioReal),
              diaInicioReal:
                prog.semanaActiva?.diaInicioReal ?? input.diaInicioReal,
              diasDisponibles:
                prog.semanaActiva?.diasDisponibles ?? adaptada.diasDisponibles,
              nivelEjecutado: prog.nivelActual,
              porcentajeLogrado: pctPrev ?? 0,
              decision,
              nivelSiguiente: defNivel.nivel,
              forzadoSinCumplir: input.forzadoSinCumplir,
              notas: input.notas,
              registradoEn: ahora,
            }
          : null;

      const actualizado: ProgresionNiveles = {
        ...prog,
        nivelActual: defNivel.nivel,
        rachaSemanasNivelActual: nuevaRacha,
        semanaActiva: {
          lunesSemana: adaptada.lunesSemana,
          diaInicioReal: adaptada.diaInicioReal,
          diaFinReal: adaptada.diaFinReal,
          diasDisponibles: adaptada.diasDisponibles,
          nivelElegido: defNivel.nivel,
          esDescarga: Boolean(defNivel.esDescarga || defNivel.nivel === 0),
          diasActivos: adaptada.diasActivos,
          metaProporcional: adaptada.metaProporcional,
        },
        historial: registroHistorial
          ? [...prog.historial, registroHistorial]
          : prog.historial,
        actualizadoEn: ahora,
      };

      let actividadesCreadas = 0;

      if (prog.entidadTipo === "entregable") {
        const entregable = await db.entregable.get(prog.entidadId);
        await db.transaction(
          "rw",
          [db.progresion_niveles, db.actividad, db.entregable, db.cola_eventos],
          async () => {
            await db.progresion_niveles.put(actualizado);
            await QueueService.encolar(
              "progresion_niveles",
              "editar",
              actualizado.id,
              { ...actualizado }
            );

            // Limpiar actividades PENDIENTES futuras de este entregable en la ventana para no duplicar si replanifica
            const existentes = await db.actividad
              .where("entregableId")
              .equals(prog.entidadId)
              .and(
                (a) =>
                  a.estado === "pendiente" &&
                  Boolean(a.diaTarea) &&
                  a.diaTarea! >= adaptada.diaInicioReal &&
                  a.diaTarea! <= adaptada.diaFinReal
              )
              .toArray();

            for (const ex of existentes) {
              await db.actividad.delete(ex.id);
              await QueueService.encolar("actividad", "eliminar", ex.id, {});
            }

            // Generar nuevas actividades para los días activos de la ventana adaptada
            for (let i = 0; i < adaptada.diasActivos.length; i++) {
              const dia = adaptada.diasActivos[i];
              const actId = `act_${ahora}_${i}_${Math.random().toString(36).slice(2, 6)}`;
              const nuevaAct: Actividad = {
                id: actId,
                entregableId: prog.entidadId,
                proyectoId: entregable?.proyectoId,
                objetivoId: entregable?.objetivoId,
                tipo: defNivel.tipoActividad ?? "mantenimiento",
                descripcion: `${prog.nombre} (Nv. ${defNivel.nivel}${defNivel.esDescarga ? " · Descarga" : ""})`,
                diaTarea: dia,
                estado: "pendiente",
                cantidadObjetivo: defNivel.cantidadPorDia,
                cantidadMinima: defNivel.cantidadMinimaDia,
                unidad: defNivel.unidad ?? entregable?.unidad,
                progresoActual: 0,
                semanaId: adaptada.lunesSemana,
                nivelOrigen: defNivel.nivel,
                progresionNivelId: prog.id,
                creadoEn: ahora,
                actualizadoEn: ahora,
              };
              await db.actividad.add(nuevaAct);
              await QueueService.encolar("actividad", "crear", actId, {
                ...nuevaAct,
              });
              actividadesCreadas++;
            }
          }
        );
      } else if (prog.entidadTipo === "bloque_entrenamiento") {
        const bloque = await db.bloque_entrenamiento.get(prog.entidadId);
        await db.transaction(
          "rw",
          [db.progresion_niveles, db.bloque_entrenamiento, db.cola_eventos],
          async () => {
            await db.progresion_niveles.put(actualizado);
            await QueueService.encolar(
              "progresion_niveles",
              "editar",
              actualizado.id,
              { ...actualizado }
            );

            // Si el nivel de bloque define rutinas/días, actualizar el bloque para reflejarlo
            if (bloque && defNivel.rutinas && defNivel.rutinas.length > 0) {
              const nuevasRutinas = defNivel.rutinas
                .filter((r) => Boolean(r.plantillaId))
                .map((r) => {
                  const existente = bloque.rutinasProgramadas.find(
                    (rp) => rp.plantillaId === r.plantillaId
                  );
                  return {
                    ...(existente ?? { plantillaId: r.plantillaId! }),
                    plantillaId: r.plantillaId!,
                    diasSemana: r.diasSemana,
                  };
                });

              if (nuevasRutinas.length > 0) {
                const patch = {
                  rutinasProgramadas: nuevasRutinas,
                  actualizadoEn: ahora,
                };
                await db.bloque_entrenamiento.update(bloque.id, patch);
                await QueueService.encolar(
                  "bloque_entrenamiento",
                  "editar",
                  bloque.id,
                  patch
                );
              }
            }
          }
        );
      } else {
        // entidadTipo === "rutina"
        await db.transaction(
          "rw",
          [db.progresion_niveles, db.cola_eventos],
          async () => {
            await db.progresion_niveles.put(actualizado);
            await QueueService.encolar(
              "progresion_niveles",
              "editar",
              actualizado.id,
              { ...actualizado }
            );
          }
        );
      }

      const accionHistorial =
        decision === "subir"
          ? "subir_nivel"
          : decision === "bajar"
            ? "bajar_nivel"
            : decision === "descarga"
              ? "activar_descarga"
              : decision === "mantener"
                ? "mantener_nivel"
                : "cambiar_nivel";

      await registrarHistorialPersonal({
        entidadTipo: "progresion_niveles",
        entidadId: prog.id,
        accion: accionHistorial,
        descripcion: `${prog.nombre}: Nivel ${prog.nivelActual} → Nivel ${defNivel.nivel} (${adaptada.diasActivos.length} días desde ${adaptada.diaInicioReal})`,
        campoNuevo: {
          nivelAnterior: prog.nivelActual,
          nivelNuevo: defNivel.nivel,
          diasActivos: adaptada.diasActivos,
        },
      });

      return Resultado.exito({
        progresion: actualizado,
        actividadesCreadas,
        diasActivos: adaptada.diasActivos,
        metaProporcional: adaptada.metaProporcional,
      });
    } catch (err) {
      return Resultado.falla(
        new ErrorDominio(
          err instanceof Error
            ? err.message
            : "Error al activar el nivel de la semana."
        )
      );
    }
  }

  /**
   * Decisión A3 (Interruptor Global de Semana de Descarga):
   * Baja todos los frentes personales activos a su Nivel 0 (Descarga) para la semana elegida.
   */
  public async activarDescargaGlobal(params: {
    diaInicioReal: string;
    diasDisponibles?: number;
    notas?: string;
  }): Promise<Resultado<{ totalFrentes: number; totalActividades: number }>> {
    try {
      const progresiones = await db.progresion_niveles
        .where("entidadTipo")
        .equals("entregable")
        .and((p) => p.activo)
        .toArray();

      let totalActividades = 0;
      for (const prog of progresiones) {
        const res = await this.activarSemana({
          progresionId: prog.id,
          nivelElegido: 0,
          diaInicioReal: params.diaInicioReal,
          diasDisponibles: params.diasDisponibles,
          decision: "descarga",
          notas: params.notas ?? "Semana de Descarga Global activada",
        });
        if (res.ok && res.valor) {
          totalActividades += res.valor.actividadesCreadas;
        }
      }

      return Resultado.exito({
        totalFrentes: progresiones.length,
        totalActividades,
      });
    } catch (err) {
      return Resultado.falla(
        new ErrorDominio(
          err instanceof Error
            ? err.message
            : "Error al activar la semana de descarga global."
        )
      );
    }
  }

  /** Evalúa el desempeño real de una progresión de tipo entregable en una semana dada. */
  public async evaluarSemanaEntregable(
    progresionId: string,
    lunesSemana: string
  ) {
    const prog = await db.progresion_niveles.get(progresionId);
    if (!prog) return undefined;

    const inicio =
      prog.semanaActiva?.lunesSemana === lunesSemana
        ? prog.semanaActiva.diaInicioReal
        : lunesSemana;
    const fin =
      prog.semanaActiva?.lunesSemana === lunesSemana
        ? prog.semanaActiva.diaFinReal
        : sumarDias(lunesSemana, 6);

    const actividades = await db.actividad
      .where("entregableId")
      .equals(prog.entidadId)
      .and(
        (a) =>
          Boolean(a.diaTarea) &&
          a.diaTarea! >= inicio &&
          a.diaTarea! <= fin &&
          a.tipo !== "backlog"
      )
      .toArray();

    const resumen = calcularCumplimientoSemanalPonderado(actividades);
    const paramPrincipal = prog.reglas.parametrosEvaluacion[0];
    const porcentajeEval =
      paramPrincipal === "actividades_completadas"
        ? resumen.porcentajeCompletadas
        : paramPrincipal === "cumplimiento_minimos"
          ? resumen.porcentajeMinimos
          : resumen.porcentajePonderado;

    const evaluacion = evaluarTransicionNivel(prog, porcentajeEval);

    return {
      progresion: prog,
      resumen,
      evaluacion,
      inicio,
      fin,
    };
  }
}
