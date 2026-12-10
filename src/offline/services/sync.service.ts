import { db } from "../dexie/db";
import { MAX_INTENTOS_SYNC, QueueService } from "./queue.service";
import { HttpClient } from "../../presentation/services/http-client";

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

  respaldarTodoEnSupabase: async (
    onProgress?: (msg: string) => void
  ): Promise<void> => {
    if (onProgress) onProgress("Leyendo datos locales...");

    // Leer tablas principales deIndexedDB
    const proyectos = await db.proyectos.toArray();
    const epicas = await db.epicas.toArray();
    const sprints = await db.sprints.toArray();
    const historias = await db.historias.toArray();
    const tareas = await db.tareas.toArray();
    const taskExecutions = await db.task_executions.toArray();
    const proyectoContexto = await db.proyecto_contexto.toArray();
    const proyectoDesignSystem = await db.proyecto_design_system.toArray();
    const proyectoEstadoTecnico = await db.proyecto_estado_tecnico.toArray();
    const proyectoConfigAutomatizacion =
      await db.proyecto_config_automatizacion.toArray();
    const taskExecutionCheckpoints =
      await db.task_execution_checkpoints.toArray();

    // Tablas CRM
    const clientes = await db.clientes.toArray();
    const contactos = await db.contactos.toArray();
    const contratos = await db.contratos.toArray();
    const pagos = await db.pagos.toArray();

    // Tablas Personal y Hábitos
    const areaPersonal = await db.area_personal.toArray();
    const objetivoCuantificable = await db.objetivo_cuantificable.toArray();
    const proyectoPersonal = await db.proyecto_personal.toArray();
    const entregable = await db.entregable.toArray();
    const actividad = await db.actividad.toArray();
    const fasePersonal = await db.fase_personal.toArray();
    const personalHistorial = await db.personal_historial.toArray();
    const procedimiento = await db.procedimiento.toArray();
    const ejecucionProcedimiento = await db.ejecucion_procedimiento.toArray();
    const inboxItem = await db.inbox_item.toArray();
    const tareaDiaria = await db.tarea_diaria.toArray();
    const tareaPendiente = await db.tarea_pendiente.toArray();
    const habitoDefinicion = await db.habito_definicion.toArray();
    const habitoRegistro = await db.habito_registro.toArray();
    const recursoOficina = await db.recurso_oficina.toArray();
    const progresionNiveles = await db.progresion_niveles.toArray();
    const bibliotecaDocumento = await db.biblioteca_documento.toArray();
    const radarCapsula = await db.radar_capsula.toArray();
    const radarFuente = await db.radar_fuente.toArray();

    if (onProgress) onProgress("Subiendo respaldo a la nube...");

    const datasets = {
      proyectos,
      epicas,
      sprints,
      historias,
      tareas,
      task_executions: taskExecutions,
      proyecto_contexto: proyectoContexto,
      proyecto_design_system: proyectoDesignSystem,
      proyecto_estado_tecnico: proyectoEstadoTecnico,
      proyecto_config_automatizacion: proyectoConfigAutomatizacion,
      task_execution_checkpoints: taskExecutionCheckpoints,
      clientes,
      contactos,
      contratos,
      pagos,
      area_personal: areaPersonal,
      objetivo_cuantificable: objetivoCuantificable,
      proyecto_personal: proyectoPersonal,
      entregable,
      actividad,
      fase_personal: fasePersonal,
      personal_historial: personalHistorial,
      procedimiento,
      ejecucion_procedimiento: ejecucionProcedimiento,
      inbox_item: inboxItem,
      tarea_diaria: tareaDiaria,
      tarea_pendiente: tareaPendiente,
      habito_definicion: habitoDefinicion,
      habito_registro: habitoRegistro,
      recurso_oficina: recursoOficina,
      progresion_niveles: progresionNiveles,
      biblioteca_documento: bibliotecaDocumento,
      radar_capsula: radarCapsula,
      radar_fuente: radarFuente,
    };

    let count = 0;
    const total = Object.keys(datasets).length;
    const BATCH_SIZE = 50;

    for (const [table, records] of Object.entries(datasets)) {
      count++;
      if (!records || records.length === 0) continue;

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
          }>(
            "/sync/bulk",
            {
              [table]: chunk,
            },
            { timeout: 60000 }
          );
          if (!res.success) {
            throw new Error(
              `Tabla ${table} (lote ${batchIndex}): ${res.message}`
            );
          }
        }
      } else {
        if (onProgress)
          onProgress(`Sincronizando tabla ${table} (${count}/${total})...`);

        const res = await HttpClient.post<{
          success: boolean;
          message: string;
        }>(
          "/sync/bulk",
          {
            [table]: records,
          },
          { timeout: 60000 }
        );
        if (!res.success) {
          throw new Error(`Tabla ${table}: ${res.message}`);
        }
      }
    }

    // Si el respaldo completo subió a Supabase sin errores, la cola de eventos
    // locales pendientes queda obsoleta (el servidor ya tiene el estado final).
    await QueueService.vaciar();

    if (onProgress) onProgress("Respaldo completado exitosamente.");
  },
};
