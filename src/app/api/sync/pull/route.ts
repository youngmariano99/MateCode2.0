import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte, isNotNull, isNull, or } from "drizzle-orm";
import { db } from "../../../../infrastructure/persistencia/drizzle-db";
import * as schema from "../../../../infrastructure/persistencia/schema";
import {
  TABLAS_PK_POTENCIAL_CLIENTE_ID,
  TABLAS_PK_PROYECTO_ID,
  TABLAS_SYNC_CANONICAS,
} from "../../../../offline/services/sync-normalizer";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const pullTableMapper: Record<string, any> = {
  proyectos: schema.proyectos,
  epicas: schema.epicas,
  sprints: schema.sprints,
  historias: schema.historias,
  tareas: schema.tareas,
  task_executions: schema.taskExecutions,
  proyecto_contexto: schema.proyectoContexto,
  proyecto_design_system: schema.proyectoDesignSystem,
  proyecto_estado_tecnico: schema.proyectoEstadoTecnico,
  proyecto_config_automatizacion: schema.proyectoConfigAutomatizacion,
  task_execution_checkpoints: schema.taskExecutionCheckpoints,
  clientes: schema.clientes,
  contactos: schema.contactos,
  contratos: schema.contratos,
  documentos: schema.documentos,
  pagos: schema.pagos,
  potencial_cliente: schema.potencialCliente,
  ficha_digital: schema.fichaDigital,
  ficha_fisica: schema.fichaFisica,
  intento_contacto: schema.intentoContacto,
  catalogo_etiquetas: schema.catalogoEtiquetas,
  ciclo_semanal: schema.cicloSemanal,
  idea_contenido: schema.ideaContenido,
  plantilla_guion: schema.plantillaGuion,
  contenido: schema.contenido,
  catalogo_kpi_contenido: schema.catalogoKpiContenido,
  catalogo_ejercicio: schema.catalogoEjercicio,
  plantilla_rutina: schema.plantillaRutina,
  bloque_entrenamiento: schema.bloqueEntrenamiento,
  registro_actividad: schema.registroActividad,
  inbox_item: schema.inboxItem,
  tarea_diaria: schema.tareaDiaria,
  tarea_pendiente: schema.tareaPendiente,
  habito_definicion: schema.habitoDefinicion,
  habito_registro: schema.habitoRegistro,
  area_personal: schema.areaPersonal,
  objetivo_cuantificable: schema.objetivoCuantificable,
  proyecto_personal: schema.proyectoPersonal,
  entregable: schema.entregable,
  actividad: schema.actividadPersonal,
  fase_personal: schema.fasePersonal,
  personal_historial: schema.personalHistorial,
  sesion_trabajo: schema.sesionTrabajo,
  configuracion_oficina: schema.configuracionOficina,
  procedimiento: schema.procedimiento,
  ejecucion_procedimiento: schema.ejecucionProcedimiento,
  recurso_oficina: schema.recursoOficina,
  progresion_niveles: schema.progresionNiveles,
  biblioteca_documento: schema.bibliotecaDocumento,
  radar_capsula: schema.radarCapsula,
  radar_fuente: schema.radarFuente,
  postulacion_laboral: schema.postulacionLaboral,
};

const LIMITE_HISTORIAL_PERSONAL = 300;
const DIAS_ELIMINADOS_RECIENTES = 90;
const LIMITE_ELIMINADOS_POR_TABLA = 500;

/**
 * GET /api/sync/pull
 * Descarga las filas activas (excluyendo soft-deleted) desde Supabase para
 * hidratar un dispositivo nuevo (ej. celular) o traer cambios recientes
 * realizados desde otro dispositivo.
 *
 * Acepta opcionalmente `?tablas=t1,t2` para limitar el alcance.
 */
export async function GET(req: NextRequest) {
  try {
    const tablasParam = req.nextUrl.searchParams.get("tablas");
    const tablasSolicitadas: string[] = tablasParam
      ? tablasParam
          .split(",")
          .map((t) => t.trim())
          .filter((t) => Boolean(pullTableMapper[t]))
      : [...TABLAS_SYNC_CANONICAS];

    const datos: Record<string, Record<string, unknown>[]> = {};
    const eliminados: Record<string, string[]> = {};
    const tablasConError: { tabla: string; error: string }[] = [];

    const hace90Dias = new Date(
      Date.now() - DIAS_ELIMINADOS_RECIENTES * 86_400_000
    );

    // Consultamos en bloques pequeños en paralelo para aprovechar el pool sin
    // saturar conexiones de Supabase.
    const CONCURRENCIA = 6;
    for (let i = 0; i < tablasSolicitadas.length; i += CONCURRENCIA) {
      const lote = tablasSolicitadas.slice(i, i + CONCURRENCIA);

      await Promise.all(
        lote.map(async (tabla) => {
          const tableSchema = pullTableMapper[tabla];
          if (!tableSchema) return;

          const pkColumn = TABLAS_PK_PROYECTO_ID.has(tabla)
            ? tableSchema.proyectoId
            : TABLAS_PK_POTENCIAL_CLIENTE_ID.has(tabla)
              ? tableSchema.potencialClienteId
              : tableSchema.id;

          try {
            // 1. Filas activas (excluye borrados lógicos)
            const filtrosActivos = [];
            if (tableSchema.eliminadoEn) {
              filtrosActivos.push(isNull(tableSchema.eliminadoEn));
            }
            if (tableSchema.eliminado) {
              filtrosActivos.push(eq(tableSchema.eliminado, false));
            }

            let rows: Record<string, unknown>[];
            if (tabla === "personal_historial") {
              rows = await db
                .select()
                .from(tableSchema)
                .orderBy(desc(tableSchema.creadoEn))
                .limit(LIMITE_HISTORIAL_PERSONAL);
            } else if (filtrosActivos.length === 2) {
              rows = await db
                .select()
                .from(tableSchema)
                .where(and(filtrosActivos[0], filtrosActivos[1]));
            } else if (filtrosActivos.length === 1) {
              rows = await db
                .select()
                .from(tableSchema)
                .where(filtrosActivos[0]);
            } else {
              rows = await db.select().from(tableSchema);
            }

            datos[tabla] = rows;

            // 2. IDs con soft-delete reciente para propagar eliminaciones
            //    a dispositivos que ya tenían la copia local.
            if (tableSchema.eliminadoEn || tableSchema.eliminado) {
              const condicionEliminado =
                tableSchema.eliminadoEn && tableSchema.eliminado
                  ? or(
                      and(
                        isNotNull(tableSchema.eliminadoEn),
                        gte(tableSchema.eliminadoEn, hace90Dias)
                      ),
                      eq(tableSchema.eliminado, true)
                    )
                  : tableSchema.eliminadoEn
                    ? and(
                        isNotNull(tableSchema.eliminadoEn),
                        gte(tableSchema.eliminadoEn, hace90Dias)
                      )
                    : eq(tableSchema.eliminado, true);

              const filasEliminadas = await db
                .select({ pk: pkColumn })
                .from(tableSchema)
                .where(condicionEliminado)
                .limit(LIMITE_ELIMINADOS_POR_TABLA);

              const ids = filasEliminadas
                .map((r) =>
                  r.pk !== null && r.pk !== undefined ? String(r.pk) : ""
                )
                .filter(Boolean);

              if (ids.length > 0) {
                eliminados[tabla] = ids;
              }
            }
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            console.error(`Error en pull de tabla ${tabla}:`, err);
            tablasConError.push({ tabla, error: msg });
            datos[tabla] = [];
          }
        })
      );
    }

    return NextResponse.json({
      success: tablasConError.length === 0,
      timestamp: new Date().toISOString(),
      datos,
      eliminados,
      tablasConError,
    });
  } catch (error: unknown) {
    console.error("Error general en GET /api/sync/pull:", error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      {
        success: false,
        error: message || "Error al descargar datos de la nube.",
      },
      { status: 500 }
    );
  }
}
