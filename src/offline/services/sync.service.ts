import { db } from "../dexie/db";
import { MAX_INTENTOS_SYNC, QueueService } from "./queue.service";
import { HttpClient } from "../../presentation/services/http-client";
import {
  clavePrimariaDeTabla,
  normalizarRegistroDesdeRemoto,
  TABLAS_SYNC_CANONICAS,
  timestampActualizacionDeFila,
} from "./sync-normalizer";

export interface PullNubeResponse {
  success: boolean;
  timestamp: string;
  datos: Record<string, Record<string, unknown>[]>;
  eliminados?: Record<string, string[]>;
  tablasConError?: { tabla: string; error: string }[];
}

export interface ResultadoPullNube {
  nuevos: number;
  actualizados: number;
  eliminados: number;
  tablasConError: { tabla: string; error: string }[];
  timestamp: string;
}

const STORAGE_ULTIMO_PULL_KEY = "matecode_ultimo_pull_nube";

const TABLAS_TESTIGO_DATOS_USUARIO = [
  "area_personal",
  "proyectos",
  "actividad",
  "plantilla_rutina",
  "potencial_cliente",
  "radar_capsula",
  "biblioteca_documento",
  "ciclo_semanal",
  "postulacion_laboral",
] as const;

export function obtenerUltimoPullNube(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(STORAGE_ULTIMO_PULL_KEY);
}

export function registrarUltimoPullNube(timestampIso: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_ULTIMO_PULL_KEY, timestampIso);
}

/**
 * Aplica en Dexie el payload recibido desde GET /api/sync/pull respetando:
 * 1. Registros con cambios pendientes en `cola_eventos` nunca se pisan ni borran.
 * 2. Resolución last-write-wins por `actualizadoEn` / `fechaActualizacion`: si la
 *    copia local es estrictamente más nueva que la remota, se conserva la local.
 * 3. Eliminaciones lógicas recientes (`eliminados`) se reflejan en Dexie si el
 *    registro existía localmente y no tiene eventos pendientes.
 */
export async function aplicarPullEnDexie(
  respuesta: PullNubeResponse,
  pendientesSet: Set<string>
): Promise<ResultadoPullNube> {
  let nuevos = 0;
  let actualizados = 0;
  let eliminados = 0;

  const tablasDisponibles = new Set(db.tables.map((t) => t.name));

  for (const tabla of TABLAS_SYNC_CANONICAS) {
    if (!tablasDisponibles.has(tabla)) continue;

    const dexieTable = db.table(tabla);
    const pkField = clavePrimariaDeTabla(tabla);
    const filasRemotas = respuesta.datos?.[tabla] ?? [];
    const idsEliminadosRemotos = respuesta.eliminados?.[tabla] ?? [];

    if (filasRemotas.length === 0 && idsEliminadosRemotos.length === 0) {
      continue;
    }

    const localesArr = (await dexieTable.toArray()) as Record<
      string,
      unknown
    >[];
    const localesMap = new Map<string, Record<string, unknown>>();
    for (const loc of localesArr) {
      const pk = loc[pkField];
      if (pk !== undefined && pk !== null) {
        localesMap.set(String(pk), loc);
      }
    }

    const aGuardar: Record<string, unknown>[] = [];
    for (const rawRow of filasRemotas) {
      const normalizada = normalizarRegistroDesdeRemoto(tabla, rawRow);
      const pkVal = normalizada[pkField];
      if (pkVal === undefined || pkVal === null || pkVal === "") continue;
      const pkStr = String(pkVal);

      if (pendientesSet.has(`${tabla}::${pkStr}`)) {
        continue;
      }

      const local = localesMap.get(pkStr);
      if (!local) {
        aGuardar.push(normalizada);
        nuevos++;
        continue;
      }

      const tsLocal = timestampActualizacionDeFila(local);
      const tsRemoto = timestampActualizacionDeFila(normalizada);
      if (tsLocal !== null && tsRemoto !== null && tsLocal > tsRemoto) {
        continue;
      }

      aGuardar.push(normalizada);
      actualizados++;
    }

    if (aGuardar.length > 0) {
      await dexieTable.bulkPut(aGuardar);
    }

    if (idsEliminadosRemotos.length > 0) {
      const aBorrar: string[] = [];
      for (const idElim of idsEliminadosRemotos) {
        if (!localesMap.has(idElim)) continue;
        if (pendientesSet.has(`${tabla}::${idElim}`)) continue;
        aBorrar.push(idElim);
      }
      if (aBorrar.length > 0) {
        await dexieTable.bulkDelete(aBorrar);
        eliminados += aBorrar.length;
      }
    }
  }

  return {
    nuevos,
    actualizados,
    eliminados,
    tablasConError: respuesta.tablasConError ?? [],
    timestamp: respuesta.timestamp || new Date().toISOString(),
  };
}

export const SyncService = {
  /**
   * Procesa la cola de eventos pendientes. Un evento que falla NO corta el resto
   * de la cola: se registra el fallo (intentos/ultimoError) y se continúa con los
   * siguientes, para que la sincronización sea resiliente ante un evento puntual
   * roto (crítico una vez que el volumen de eventos aumente con la automatización IA).
   * Un evento que agota MAX_INTENTOS_SYNC queda en la cola marcado como "conflicto"
   * para revisión manual, en vez de reintentarse indefinidamente.
   */
  sincronizar: async (
    onProgress?: (msg: string) => void,
    opciones?: { forzarReintentos?: boolean }
  ): Promise<{ exitosos: number; fallidos: number }> => {
    if (opciones?.forzarReintentos) {
      await QueueService.resetearIntentos();
    }
    const pendientes = await QueueService.obtenerPendientes();
    if (pendientes.length === 0) return { exitosos: 0, fallidos: 0 };

    if (onProgress) onProgress("Iniciando sincronización...");
    await db.logs_sincronizacion.add({
      tipo: "inicio",
      mensaje: `Sincronizando ${pendientes.length} eventos pendientes...`,
      fecha: Date.now(),
    });

    let exitosos = 0;
    let fallidos = 0;

    for (const evento of pendientes) {
      if (evento.id === undefined) continue;

      if ((evento.intentos ?? 0) >= MAX_INTENTOS_SYNC) {
        fallidos++;
        continue;
      }

      try {
        if (onProgress)
          onProgress(`Sincronizando ${evento.accion} en ${evento.tabla}...`);

        const url = `/sync/${evento.tabla}`;
        await HttpClient.post(url, {
          accion: evento.accion,
          registroId: evento.registroId,
          payload: evento.payload,
        });

        await QueueService.eliminar(evento.id);
        exitosos++;
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        const actualizado = await QueueService.registrarFallo(
          evento.id,
          errorMsg
        );
        fallidos++;

        const agotoIntentos = (actualizado?.intentos ?? 0) >= MAX_INTENTOS_SYNC;
        await db.logs_sincronizacion.add({
          tipo: agotoIntentos ? "conflicto" : "error",
          mensaje: agotoIntentos
            ? `Evento ${evento.id} (${evento.tabla}/${evento.accion}) agotó ${MAX_INTENTOS_SYNC} intentos: ${errorMsg}. Requiere revisión manual.`
            : `Error al sincronizar evento ${evento.id} (intento ${actualizado?.intentos ?? "?"}): ${errorMsg}`,
          fecha: Date.now(),
        });
        // No relanzamos: seguimos con el resto de la cola.
      }
    }

    await db.logs_sincronizacion.add({
      tipo: fallidos === 0 ? "exito" : "error",
      mensaje: `Sincronización finalizada: ${exitosos} ok, ${fallidos} con error.`,
      fecha: Date.now(),
    });
    if (onProgress) onProgress("Sincronización finalizada.");
    return { exitosos, fallidos };
  },

  /**
   * Detecta si el dispositivo actual no tiene datos creados por el usuario
   * (ej. celular recién abierto donde solo corrió el seed inicial de catálogos).
   */
  esDispositivoSinDatosUsuario: async (): Promise<boolean> => {
    const conteos = await Promise.all(
      TABLAS_TESTIGO_DATOS_USUARIO.map((tabla) => db.table(tabla).count())
    );
    return conteos.every((c) => c === 0);
  },

  /**
   * Descarga todas las tablas activas desde Supabase (GET /api/sync/pull) y las
   * fusiona en IndexedDB sin pisar cambios locales pendientes ni versiones más
   * nuevas. Ideal para hidratar el celular o traer cambios hechos en la PC.
   */
  bajarDesdeSupabase: async (
    onProgress?: (msg: string) => void,
    opciones?: { subirAntes?: boolean }
  ): Promise<ResultadoPullNube> => {
    if (opciones?.subirAntes !== false) {
      const pendientesPrevios = await QueueService.obtenerPendientes();
      if (pendientesPrevios.length > 0) {
        if (onProgress) onProgress("Subiendo cambios locales pendientes...");
        await SyncService.sincronizar();
      }
    }

    const pendientesRestantes = await QueueService.obtenerPendientes();
    const pendientesSet = new Set(
      pendientesRestantes.map((e) => `${e.tabla}::${e.registroId}`)
    );

    if (onProgress) onProgress("Descargando datos desde Supabase...");
    const respuesta = await HttpClient.get<PullNubeResponse>("/sync/pull", {
      timeout: 60000,
    });

    if (!respuesta || !respuesta.datos) {
      throw new Error("Respuesta inválida del servidor al descargar datos.");
    }

    if (onProgress) onProgress("Aplicando cambios en base local...");
    const resultado = await aplicarPullEnDexie(respuesta, pendientesSet);

    registrarUltimoPullNube(resultado.timestamp);

    await db.logs_sincronizacion.add({
      tipo: resultado.tablasConError.length === 0 ? "exito" : "error",
      mensaje: `Descarga desde nube: ${resultado.nuevos} nuevos, ${resultado.actualizados} actualizados, ${resultado.eliminados} eliminados${
        resultado.tablasConError.length > 0
          ? ` (${resultado.tablasConError.length} tabla(s) con error)`
          : ""
      }.`,
      fecha: Date.now(),
    });

    if (onProgress) onProgress("Descarga completada.");
    return resultado;
  },

  /**
   * Sube el 100% de las tablas sincronizables locales (51 tablas canónicas)
   * hacia Supabase en lotes de 50 registros vía POST /api/sync/bulk.
   */
  respaldarTodoEnSupabase: async (
    onProgress?: (msg: string) => void
  ): Promise<void> => {
    if (onProgress) onProgress("Leyendo datos locales...");

    const tablasDisponibles = new Set(db.tables.map((t) => t.name));
    const datasets: [string, Record<string, unknown>[]][] = [];

    for (const tabla of TABLAS_SYNC_CANONICAS) {
      if (!tablasDisponibles.has(tabla)) continue;
      const rows = (await db.table(tabla).toArray()) as Record<
        string,
        unknown
      >[];
      if (rows.length > 0) {
        datasets.push([tabla, rows]);
      }
    }

    if (onProgress) onProgress("Subiendo respaldo completo a la nube...");

    let count = 0;
    const total = datasets.length;
    const BATCH_SIZE = 50;
    const erroresTablas: string[] = [];

    for (const [table, records] of datasets) {
      count++;

      try {
        if (records.length > BATCH_SIZE) {
          const totalBatches = Math.ceil(records.length / BATCH_SIZE);
          for (let i = 0; i < records.length; i += BATCH_SIZE) {
            const batchIndex = Math.floor(i / BATCH_SIZE) + 1;
            const chunk = records.slice(i, i + BATCH_SIZE);
            if (onProgress) {
              onProgress(
                `Sincronizando ${table} (lote ${batchIndex}/${totalBatches})...`
              );
            }
            const res = await HttpClient.post<{
              success: boolean;
              message: string;
              tablasConError?: { tabla: string; error: string }[];
            }>(
              "/sync/bulk",
              {
                [table]: chunk,
              },
              { timeout: 60000 }
            );
            if (!res.success) {
              const detalle = res.tablasConError?.[0]?.error || res.message;
              throw new Error(
                `Tabla ${table} (lote ${batchIndex}): ${detalle}`
              );
            }
          }
        } else {
          if (onProgress)
            onProgress(`Sincronizando tabla ${table} (${count}/${total})...`);

          const res = await HttpClient.post<{
            success: boolean;
            message: string;
            tablasConError?: { tabla: string; error: string }[];
          }>(
            "/sync/bulk",
            {
              [table]: records,
            },
            { timeout: 60000 }
          );
          if (!res.success) {
            const detalle = res.tablasConError?.[0]?.error || res.message;
            throw new Error(`Tabla ${table}: ${detalle}`);
          }
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        erroresTablas.push(msg);
      }
    }

    if (erroresTablas.length > 0) {
      throw new Error(
        `${erroresTablas.length} tabla(s) con error: ${erroresTablas.slice(0, 3).join(" | ")}`
      );
    }

    // Si el respaldo completo de TODAS las tablas subió a Supabase sin errores,
    // la cola de eventos locales pendientes queda obsoleta.
    await QueueService.vaciar();

    if (onProgress) onProgress("Respaldo completado exitosamente.");
  },
};
