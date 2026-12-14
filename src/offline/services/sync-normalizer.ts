/**
 * Definición canónica compartida de las tablas sincronizables entre Dexie
 * (IndexedDB) y Supabase (Postgres vía /api/sync/*), junto con la normalización
 * de tipos al bajar registros remotos (ISO timestamps → epoch ms, JSON text →
 * objeto, null → undefined en campos opcionales de Zod).
 */

export const TABLAS_PK_PROYECTO_ID = new Set([
  "proyecto_contexto",
  "proyecto_design_system",
  "proyecto_estado_tecnico",
  "proyecto_config_automatizacion",
]);

export const TABLAS_PK_POTENCIAL_CLIENTE_ID = new Set([
  "ficha_digital",
  "ficha_fisica",
]);

/**
 * Tablas donde los campos de timestamp se guardan en Dexie como ISO string
 * en lugar de epoch ms numérico.
 */
const TABLAS_FECHAS_ISO_STRING = new Set(["radar_capsula", "radar_fuente"]);

/**
 * Campos de timestamp que Drizzle serializa como ISO-8601 y que Dexie guarda
 * como epoch ms (salvo en TABLAS_FECHAS_ISO_STRING).
 */
const DATE_FIELDS_SYNC = new Set([
  "creadoEn",
  "actualizadoEn",
  "eliminadoEn",
  "fechaInicio",
  "fechaFin",
  "finalizadoEn",
  "fechaEntrega",
  "fechaVencimiento",
  "fechaPago",
  "fechaFirma",
  "fechaSeguimiento",
  "fechaVisita",
  "expiracion",
  "tiempoInicio",
  "tiempoFin",
  "iniciadoEn",
  "pausadoEn",
  "fechaUltimoContacto",
  "fecha",
  "volverFecha",
  "proximoSeguimientoFecha",
  "proximoPasoFecha",
  "fechaPublicacion",
  "fechaActualizacion",
  "ultimaSincronizacion",
  "ultimoEjecutadoEn",
]);

/**
 * Columnas `text` en Postgres que almacenan JSON stringificado.
 */
const JSON_TEXT_FIELDS = new Set([
  "metadata",
  "allowedTools",
  "deniedPaths",
  "accionesManualesModeradas",
  "accionesManualesCriticas",
  "guiaPruebasManual",
]);

/**
 * Campos que explícitamente admiten `null` en las entidades de dominio.
 * El resto de `null` provenientes de columnas nullable de Postgres se omiten
 * (quedan `undefined`) para compatibilidad con esquemas Zod `.optional()`.
 */
const CAMPOS_NULL_EXPLICITO = new Set([
  "cambioRespectoAnterior",
  "ultimaSincronizacion",
  "pausadoEn",
]);

/**
 * Lista canónica de todas las tablas presentes tanto en MateCodeDB (Dexie)
 * como en Postgres (Drizzle). El orden respeta dependencias padre → hijo
 * para que las inserciones bulk nunca violen llaves foráneas.
 */
export const TABLAS_SYNC_CANONICAS = [
  // CRM (clientes debe sincronizar antes de proyectos por FK proyectos.cliente_id)
  "clientes",
  "contactos",
  "proyectos",
  "epicas",
  "sprints",
  "historias",
  "tareas",
  "task_executions",
  "proyecto_contexto",
  "proyecto_design_system",
  "proyecto_estado_tecnico",
  "proyecto_config_automatizacion",
  "task_execution_checkpoints",
  "contratos",
  "documentos",
  "pagos",
  // Contacto en frío
  "potencial_cliente",
  "ficha_digital",
  "ficha_fisica",
  "intento_contacto",
  "catalogo_etiquetas",
  // Contenido
  "ciclo_semanal",
  "idea_contenido",
  "plantilla_guion",
  "contenido",
  "catalogo_kpi_contenido",
  // Entrenamiento
  "catalogo_ejercicio",
  "plantilla_rutina",
  "bloque_entrenamiento",
  "registro_actividad",
  // Personal, Hábitos, Planificación, Oficina, Biblioteca y Radar
  "inbox_item",
  "tarea_diaria",
  "tarea_pendiente",
  "habito_definicion",
  "habito_registro",
  "area_personal",
  "objetivo_cuantificable",
  "proyecto_personal",
  "entregable",
  "actividad",
  "fase_personal",
  "personal_historial",
  "sesion_trabajo",
  "configuracion_oficina",
  "procedimiento",
  "ejecucion_procedimiento",
  "recurso_oficina",
  "progresion_niveles",
  "biblioteca_documento",
  "radar_capsula",
  "radar_fuente",
  "postulacion_laboral",
] as const;

export type TablaSyncCanonica = (typeof TABLAS_SYNC_CANONICAS)[number];

/**
 * Devuelve el nombre del campo clave primaria en Dexie/Postgres para una tabla.
 */
export function clavePrimariaDeTabla(tabla: string): string {
  if (TABLAS_PK_PROYECTO_ID.has(tabla)) return "proyectoId";
  if (TABLAS_PK_POTENCIAL_CLIENTE_ID.has(tabla)) return "potencialClienteId";
  return "id";
}

/**
 * Obtiene el timestamp numérico (epoch ms) de última actualización de una fila
 * (soporta `actualizadoEn` epoch/ISO y `fechaActualizacion` en Radar).
 */
export function timestampActualizacionDeFila(
  row: Record<string, unknown> | undefined
): number | null {
  if (!row) return null;
  const raw = row.actualizadoEn ?? row.fechaActualizacion;
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw === "string") {
    const ms = Date.parse(raw);
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

const ISO_TIMESTAMP_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

function parseJsonSafe(val: unknown): unknown {
  if (typeof val !== "string") return val;
  try {
    return JSON.parse(val);
  } catch {
    return val;
  }
}

/**
 * Convierte una fila devuelta por GET /api/sync/pull (serializada desde Drizzle)
 * al formato exacto que espera Dexie en el navegador.
 */
export function normalizarRegistroDesdeRemoto(
  tabla: string,
  row: Record<string, unknown>
): Record<string, unknown> {
  const mantieneIso = TABLAS_FECHAS_ISO_STRING.has(tabla);
  const resultado: Record<string, unknown> = {};

  for (const [key, val] of Object.entries(row)) {
    // No arrastrar columnas de soft-delete en estado null al objeto local
    if (key === "eliminadoEn" && val === null) {
      continue;
    }

    if (val === null) {
      if (CAMPOS_NULL_EXPLICITO.has(key)) {
        resultado[key] = null;
      }
      continue;
    }

    if (val === undefined) continue;

    if (JSON_TEXT_FIELDS.has(key)) {
      resultado[key] = parseJsonSafe(val);
      continue;
    }

    if (DATE_FIELDS_SYNC.has(key)) {
      if (mantieneIso) {
        if (typeof val === "number") {
          resultado[key] = new Date(val).toISOString();
        } else {
          resultado[key] = val;
        }
      } else if (typeof val === "string" && ISO_TIMESTAMP_REGEX.test(val)) {
        const ms = Date.parse(val);
        if (!Number.isNaN(ms)) {
          resultado[key] = ms;
        }
      } else {
        resultado[key] = val;
      }
      continue;
    }

    resultado[key] = val;
  }

  return resultado;
}
