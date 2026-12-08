import { db } from "../../../offline/dexie/db";
import { QueueService } from "../../../offline/services/queue.service";
import { Resultado } from "../../../shared/utilidades/resultado";
import { ErrorDominio } from "../../../domain/errores/error-base";
import {
  categoriaEfectivaRutina,
  type BloqueEntrenamiento,
  type CategoriaRutina,
  type PlantillaRutina,
} from "../../../domain/entidades/rutina.entity";
import type { ProgresionNiveles } from "../../../domain/entidades/progresion-niveles.entity";
import type { RegistroActividad } from "../../../domain/entidades/registro-actividad.entity";

export type ModoResetEntrenamiento =
  "todo" | "solo_bloques" | "solo_rutinas" | "solo_niveles";

export interface OpcionesResetEntrenamiento {
  modo: ModoResetEntrenamiento;
  /** Solo aplica cuando se borran rutinas: limitar a una categoría puntual (ej. solo fuerza). */
  categoriaRutina?: CategoriaRutina;
  /** Por defecto true: conserva el historial de sesiones ya entrenadas (registro_actividad). */
  preservarRegistros?: boolean;
}

export interface ConteoResetEntrenamiento {
  bloques: number;
  rutinas: number;
  niveles: number;
  registros: number;
}

interface ElementosEntrenamientoAfectados {
  bloques: BloqueEntrenamiento[];
  rutinas: PlantillaRutina[];
  niveles: ProgresionNiveles[];
  registros: RegistroActividad[];
}

export class ResetearEntrenamientoUseCase {
  private async recolectar(
    opciones: OpcionesResetEntrenamiento
  ): Promise<ElementosEntrenamientoAfectados> {
    const preservarRegistros = opciones.preservarRegistros !== false;

    const [todosBloques, todasRutinas, todosNiveles, todosRegistros] =
      await Promise.all([
        db.bloque_entrenamiento.filter((b) => !b.eliminado).toArray(),
        db.plantilla_rutina.filter((r) => !r.eliminado).toArray(),
        db.progresion_niveles
          .filter(
            (p) =>
              p.activo &&
              (p.entidadTipo === "rutina" ||
                p.entidadTipo === "bloque_entrenamiento")
          )
          .toArray(),
        db.registro_actividad.toArray(),
      ]);

    const rutinasFiltradas = opciones.categoriaRutina
      ? todasRutinas.filter(
          (r) => categoriaEfectivaRutina(r) === opciones.categoriaRutina
        )
      : todasRutinas;
    const rutinaIdsSet = new Set(rutinasFiltradas.map((r) => r.id));

    let bloques: BloqueEntrenamiento[] = [];
    let rutinas: PlantillaRutina[] = [];
    let niveles: ProgresionNiveles[] = [];
    let registros: RegistroActividad[] = [];

    switch (opciones.modo) {
      case "todo":
        bloques = todosBloques;
        rutinas = rutinasFiltradas;
        niveles = todosNiveles;
        registros = preservarRegistros ? [] : todosRegistros;
        break;
      case "solo_bloques":
        bloques = todosBloques;
        niveles = todosNiveles.filter(
          (n) => n.entidadTipo === "bloque_entrenamiento"
        );
        registros = [];
        break;
      case "solo_rutinas":
        rutinas = rutinasFiltradas;
        niveles = todosNiveles.filter(
          (n) => n.entidadTipo === "rutina" && rutinaIdsSet.has(n.entidadId)
        );
        registros = preservarRegistros
          ? []
          : todosRegistros.filter((reg) => rutinaIdsSet.has(reg.plantillaId));
        break;
      case "solo_niveles":
        niveles = todosNiveles;
        break;
    }

    return { bloques, rutinas, niveles, registros };
  }

  public async contar(
    opciones: OpcionesResetEntrenamiento
  ): Promise<ConteoResetEntrenamiento> {
    const el = await this.recolectar(opciones);
    return {
      bloques: el.bloques.length,
      rutinas: el.rutinas.length,
      niveles: el.niveles.length,
      registros: el.registros.length,
    };
  }

  public async ejecutar(
    opciones: OpcionesResetEntrenamiento
  ): Promise<Resultado<ConteoResetEntrenamiento>> {
    try {
      const el = await this.recolectar(opciones);
      const ahora = Date.now();

      await db.transaction(
        "rw",
        [
          db.bloque_entrenamiento,
          db.plantilla_rutina,
          db.progresion_niveles,
          db.registro_actividad,
          db.cola_eventos,
        ],
        async () => {
          // 1. Soft-delete de bloques (preserva integridad referencial con registros)
          for (const b of el.bloques) {
            const patch = {
              eliminado: true,
              estado: "cerrado" as const,
              actualizadoEn: ahora,
            };
            await db.bloque_entrenamiento.update(b.id, patch);
            await QueueService.encolar("bloque_entrenamiento", "editar", b.id, {
              id: b.id,
              ...patch,
            });
          }

          // 2. Soft-delete de rutinas y desvincularlas de bloques supervivientes
          const rutinaIdsBorradas = new Set(el.rutinas.map((r) => r.id));
          for (const r of el.rutinas) {
            const patch = { eliminado: true, actualizadoEn: ahora };
            await db.plantilla_rutina.update(r.id, patch);
            await QueueService.encolar("plantilla_rutina", "editar", r.id, {
              id: r.id,
              ...patch,
            });
          }

          if (rutinaIdsBorradas.size > 0 && el.bloques.length === 0) {
            const bloquesActivos = await db.bloque_entrenamiento
              .filter((b) => !b.eliminado)
              .toArray();
            for (const b of bloquesActivos) {
              const filtradas = b.rutinasProgramadas.filter(
                (rp) => !rutinaIdsBorradas.has(rp.plantillaId)
              );
              if (filtradas.length !== b.rutinasProgramadas.length) {
                const patch = {
                  rutinasProgramadas: filtradas,
                  actualizadoEn: ahora,
                };
                await db.bloque_entrenamiento.update(b.id, patch);
                await QueueService.encolar(
                  "bloque_entrenamiento",
                  "editar",
                  b.id,
                  { id: b.id, ...patch }
                );
              }
            }
          }

          // 3. Eliminar escaleras de niveles
          for (const n of el.niveles) {
            await db.progresion_niveles.delete(n.id);
            await QueueService.encolar(
              "progresion_niveles",
              "eliminar",
              n.id,
              {}
            );
          }

          // 4. Eliminar registros solo si el usuario desmarcó preservarRegistros
          for (const reg of el.registros) {
            await db.registro_actividad.delete(reg.id);
            await QueueService.encolar(
              "registro_actividad",
              "eliminar",
              reg.id,
              {}
            );
          }
        }
      );

      return Resultado.exito({
        bloques: el.bloques.length,
        rutinas: el.rutinas.length,
        niveles: el.niveles.length,
        registros: el.registros.length,
      });
    } catch (err) {
      return Resultado.falla(
        new ErrorDominio(
          err instanceof Error
            ? err.message
            : "Error al resetear entrenamiento."
        )
      );
    }
  }
}
