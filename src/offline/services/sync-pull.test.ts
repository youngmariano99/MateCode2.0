import "fake-indexeddb/auto";
import { describe, test, beforeEach } from "node:test";
import assert from "node:assert";
import { db } from "../dexie/db";
import {
  normalizarRegistroDesdeRemoto,
  TABLAS_SYNC_CANONICAS,
} from "./sync-normalizer";
import {
  aplicarPullEnDexie,
  SyncService,
  type PullNubeResponse,
} from "./sync.service";

describe("Sincronización bidireccional (Pull + Push 51 tablas)", () => {
  beforeEach(async () => {
    await db.actividad.clear();
    await db.area_personal.clear();
    await db.plantilla_rutina.clear();
    await db.ficha_digital.clear();
    await db.proyecto_contexto.clear();
    await db.radar_capsula.clear();
    await db.radar_fuente.clear();
    await db.proyectos.clear();
    await db.potencial_cliente.clear();
    await db.biblioteca_documento.clear();
    await db.ciclo_semanal.clear();
    await db.postulacion_laboral.clear();
    await db.cola_eventos.clear();
  });

  test("Todas las tablas de TABLAS_SYNC_CANONICAS existen en MateCodeDB e incluyen las 23 antes omitidas", () => {
    const nombresDexie = new Set(db.tables.map((t) => t.name));
    assert.strictEqual(TABLAS_SYNC_CANONICAS.length, 52);

    for (const tabla of TABLAS_SYNC_CANONICAS) {
      assert.ok(
        nombresDexie.has(tabla),
        `La tabla '${tabla}' de TABLAS_SYNC_CANONICAS no existe en MateCodeDB`
      );
    }

    const antesOmitidas = [
      "catalogo_ejercicio",
      "plantilla_rutina",
      "bloque_entrenamiento",
      "registro_actividad",
      "ciclo_semanal",
      "idea_contenido",
      "plantilla_guion",
      "contenido",
      "catalogo_kpi_contenido",
      "potencial_cliente",
      "ficha_digital",
      "ficha_fisica",
      "intento_contacto",
      "catalogo_etiquetas",
      "sesion_trabajo",
      "configuracion_oficina",
      "postulacion_laboral",
    ];
    for (const tabla of antesOmitidas) {
      assert.ok(
        (TABLAS_SYNC_CANONICAS as readonly string[]).includes(tabla),
        `Falta '${tabla}' en TABLAS_SYNC_CANONICAS`
      );
    }
  });

  test("normalizarRegistroDesdeRemoto convierte timestamps a epoch ms, mantiene ISO en Radar y limpia nulls", () => {
    const actNorm = normalizarRegistroDesdeRemoto("actividad", {
      id: "act_1",
      tipo: "enfoque",
      descripcion: "Llamar clientes",
      diaTarea: "2026-12-10",
      estado: "pendiente",
      nota: null,
      eliminadoEn: null,
      creadoEn: "2026-12-10T10:00:00.000Z",
      actualizadoEn: "2026-12-10T12:00:00.000Z",
    });

    assert.strictEqual(actNorm.diaTarea, "2026-12-10");
    assert.strictEqual(
      actNorm.creadoEn,
      Date.parse("2026-12-10T10:00:00.000Z")
    );
    assert.strictEqual(
      actNorm.actualizadoEn,
      Date.parse("2026-12-10T12:00:00.000Z")
    );
    assert.strictEqual("nota" in actNorm, false);
    assert.strictEqual("eliminadoEn" in actNorm, false);

    const radarNorm = normalizarRegistroDesdeRemoto("radar_capsula", {
      id: "rad_1",
      entidadClave: "nextjs-16",
      fechaPublicacion: "2026-12-08T10:00:00.000Z",
      fechaActualizacion: "2026-12-09T10:00:00.000Z",
      cambioRespectoAnterior: null,
    });
    assert.strictEqual(radarNorm.fechaPublicacion, "2026-12-08T10:00:00.000Z");
    assert.strictEqual(
      radarNorm.fechaActualizacion,
      "2026-12-09T10:00:00.000Z"
    );
    assert.strictEqual(radarNorm.cambioRespectoAnterior, null);

    const execNorm = normalizarRegistroDesdeRemoto("task_executions", {
      id: "te_1",
      metadata: JSON.stringify({ handoffs: { a: 1 } }),
      actualizadoEn: "2026-12-10T10:00:00.000Z",
    });
    assert.deepStrictEqual(execNorm.metadata, { handoffs: { a: 1 } });
  });

  test("aplicarPullEnDexie hidrata dispositivo vacío, respeta last-write-wins, protege pendientes y aplica eliminados", async () => {
    // Escenario inicial: 3 actividades locales
    // - act_mas_nueva: editada localmente después que el servidor -> NO debe pisarse
    // - act_pendiente: tiene evento pendiente en cola -> NO debe pisarse ni borrarse
    // - act_borrada_remoto: fue eliminada desde la PC -> DEBE borrarse localmente
    await db.actividad.bulkPut([
      {
        id: "act_mas_nueva",
        tipo: "enfoque",
        descripcion: "Versión local más nueva",
        diaTarea: "2026-12-10",
        estado: "completada",
        creadoEn: 1_700_000_000_000,
        actualizadoEn: Date.parse("2026-12-10T18:00:00.000Z"),
      },
      {
        id: "act_pendiente",
        tipo: "enfoque",
        descripcion: "Cambio offline pendiente",
        diaTarea: "2026-12-10",
        estado: "completada",
        creadoEn: 1_700_000_000_000,
        actualizadoEn: Date.parse("2026-12-10T09:00:00.000Z"),
      },
      {
        id: "act_borrada_remoto",
        tipo: "enfoque",
        descripcion: "Esta se borró en PC",
        diaTarea: "2026-12-10",
        estado: "pendiente",
        creadoEn: 1_700_000_000_000,
        actualizadoEn: Date.parse("2026-12-10T09:00:00.000Z"),
      },
    ]);

    const respuesta: PullNubeResponse = {
      success: true,
      timestamp: "2026-12-10T19:00:00.000Z",
      datos: {
        actividad: [
          {
            id: "act_nueva_desde_pc",
            tipo: "enfoque",
            descripcion: "Creada en PC",
            diaTarea: "2026-12-10",
            estado: "pendiente",
            creadoEn: "2026-12-10T11:00:00.000Z",
            actualizadoEn: "2026-12-10T11:00:00.000Z",
          },
          {
            id: "act_mas_nueva",
            tipo: "enfoque",
            descripcion: "Versión vieja del servidor",
            diaTarea: "2026-12-10",
            estado: "pendiente",
            creadoEn: "2026-12-10T10:00:00.000Z",
            actualizadoEn: "2026-12-10T12:00:00.000Z",
          },
          {
            id: "act_pendiente",
            tipo: "enfoque",
            descripcion: "Versión servidor que no debe pisar cola",
            diaTarea: "2026-12-10",
            estado: "pendiente",
            creadoEn: "2026-12-10T10:00:00.000Z",
            actualizadoEn: "2026-12-10T18:30:00.000Z",
          },
        ],
        ficha_digital: [
          {
            potencialClienteId: "pc_1",
            rubro: "Ferretería",
            actualizadoEn: "2026-12-10T15:00:00.000Z",
          },
        ],
        proyecto_contexto: [
          {
            proyectoId: "proy_1",
            doloresCliente: "Stock manual",
            actualizadoEn: "2026-12-10T15:00:00.000Z",
          },
        ],
      },
      eliminados: {
        actividad: ["act_borrada_remoto", "act_pendiente"],
      },
    };

    const pendientesSet = new Set(["actividad::act_pendiente"]);
    const res = await aplicarPullEnDexie(respuesta, pendientesSet);

    assert.strictEqual(res.nuevos, 3); // act_nueva_desde_pc + ficha_digital + proyecto_contexto
    assert.strictEqual(res.actualizados, 0);
    assert.strictEqual(res.eliminados, 1); // solo act_borrada_remoto (act_pendiente protegida)

    const nueva = await db.actividad.get("act_nueva_desde_pc");
    assert.strictEqual(nueva?.descripcion, "Creada en PC");
    assert.strictEqual(typeof nueva?.creadoEn, "number");

    const masNueva = await db.actividad.get("act_mas_nueva");
    assert.strictEqual(masNueva?.descripcion, "Versión local más nueva");

    const pendiente = await db.actividad.get("act_pendiente");
    assert.strictEqual(pendiente?.descripcion, "Cambio offline pendiente");

    const borrada = await db.actividad.get("act_borrada_remoto");
    assert.strictEqual(borrada, undefined);

    const ficha = await db.ficha_digital.get("pc_1");
    assert.strictEqual(ficha?.potencialClienteId, "pc_1");

    const ctx = await db.proyecto_contexto.get("proy_1");
    assert.strictEqual(ctx?.proyectoId, "proy_1");
  });

  test("esDispositivoSinDatosUsuario detecta correctamente celular vacío vs dispositivo con datos", async () => {
    assert.strictEqual(await SyncService.esDispositivoSinDatosUsuario(), true);

    await db.area_personal.put({
      id: "area_1",
      nombre: "Profesional",
      activa: true,
      creadoEn: Date.now(),
      actualizadoEn: Date.now(),
    });
    assert.strictEqual(await SyncService.esDispositivoSinDatosUsuario(), false);
  });
});
