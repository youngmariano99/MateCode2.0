import "fake-indexeddb/auto";
import { describe, test, beforeEach } from "node:test";
import assert from "node:assert";
import { db } from "../../offline/dexie/db";
import type {
  EjeTematico,
  RadarCapsula,
} from "../../domain/entidades/radar.entity";
import {
  enviarCapsulaABacklogContenido,
  formatearReglasAlgoritmoRadar,
  LIMITE_REGLAS_ALGORITMO_RADAR,
  mapearCapsulaAIdeaContenido,
  obtenerReglasAlgoritmoRedes,
  seleccionarReglasAlgoritmo,
} from "./radar-contenido-puente.service";
import { armarContextoContenido } from "./armar-contexto-contenido.service";
import {
  generarPromptGuiones,
  generarPromptIdeas,
  generarPromptPlan,
} from "../../domain/prompts/generar-prompt-contenido";
import {
  parsearGuionesIA,
  parsearIdeasIA,
  parsearPlanSemanaIA,
} from "../../domain/entidades/contenido-ia.entity";

function crearCapsulaMock(
  overrides: Partial<RadarCapsula> & { id: string }
): RadarCapsula {
  return {
    entidadClave: `entidad-${overrides.id}`,
    urlHash: `hash-${overrides.id}`,
    url: `https://example.com/${overrides.id}`,
    fuenteNombre: "Fuente Test",
    titulo: `Título ${overrides.id}`,
    queEs: "Descripción técnica breve.",
    aplicacionComercial: "Aplicación práctica para comercios.",
    problemaQueResuelve: "Dolor operativo concreto.",
    cambioRespectoAnterior: null,
    eje: "Algoritmo Redes",
    tags: ["reels", "retencion"],
    relevancia: 8,
    esHerramienta: false,
    guardadaEnBanco: false,
    vista: false,
    enviadaAContenido: false,
    fechaPublicacion: "2026-12-01T10:00:00.000Z",
    fechaActualizacion: "2026-12-05T10:00:00.000Z",
    version: 1,
    ...overrides,
  };
}

describe("Radar Fase 5: Puentes entre Radar Técnico y Módulo de Contenido", () => {
  beforeEach(async () => {
    await db.radar_capsula.clear();
    await db.idea_contenido.clear();
    await db.ciclo_semanal.clear();
    await db.contenido.clear();
    await db.cola_eventos.clear();
  });

  test("Puente 1: prioriza guardadaEnBanco, luego más recientes, con tope estricto de 6", async () => {
    const capsulas: RadarCapsula[] = [];
    // 8 cápsulas del eje Algoritmo Redes (2 guardadas, 6 no guardadas) + 2 de otro eje
    for (let i = 1; i <= 8; i++) {
      capsulas.push(
        crearCapsulaMock({
          id: `alg_${i}`,
          titulo: `Regla ${i}`,
          eje: "Algoritmo Redes",
          guardadaEnBanco: i === 2 || i === 5,
          fechaActualizacion: `2026-12-0${i}T12:00:00.000Z`,
        })
      );
    }
    capsulas.push(
      crearCapsulaMock({
        id: "otro_1",
        eje: "IA Comercios",
        guardadaEnBanco: true,
        fechaActualizacion: "2026-12-09T12:00:00.000Z",
      })
    );

    await db.radar_capsula.bulkPut(capsulas);

    // Aunque pidamos 20, el límite estricto es 6
    const seleccionadas = seleccionarReglasAlgoritmo(capsulas, 20);
    assert.strictEqual(seleccionadas.length, LIMITE_REGLAS_ALGORITMO_RADAR);
    assert.strictEqual(seleccionadas.length, 6);

    // Las dos guardadas primero (más reciente primero: alg_5, luego alg_2)
    assert.strictEqual(seleccionadas[0].id, "alg_5");
    assert.strictEqual(seleccionadas[1].id, "alg_2");
    // Luego las más recientes no guardadas: alg_8, alg_7, alg_6, alg_4
    assert.deepStrictEqual(
      seleccionadas.slice(2).map((c) => c.id),
      ["alg_8", "alg_7", "alg_6", "alg_4"]
    );

    const desdeDexie = await obtenerReglasAlgoritmoRedes();
    assert.strictEqual(desdeDexie.length, 6);
    assert.ok(desdeDexie.every((c) => c.eje === "Algoritmo Redes"));
  });

  test("Puente 1: formatea el bloque exacto e inyecta solo en Etapas 2 (Plan) y 3 (Guiones)", async () => {
    await db.radar_capsula.put(
      crearCapsulaMock({
        id: "alg_gancho",
        titulo: "Reels priorizan compartidos por DM",
        aplicacionComercial:
          "Cerrar con gancho que invite a reenviar al socio del negocio",
        eje: "Algoritmo Redes",
        guardadaEnBanco: true,
        fechaActualizacion: "2026-12-08T15:30:00.000Z",
      })
    );

    const bloque = formatearReglasAlgoritmoRadar(
      await obtenerReglasAlgoritmoRedes()
    );
    assert.ok(
      bloque.includes(
        "=== REGLAS VIGENTES DE FORMATO Y ALGORITMO (RADAR ACTUALIZADO) ==="
      )
    );
    assert.ok(bloque.includes('SIEMPRE subordinadas a las 4 Leyes "Cero"'));
    assert.ok(
      bloque.includes(
        "- Reels priorizan compartidos por DM: Cerrar con gancho que invite a reenviar al socio del negocio (Act: 2026-12-08)"
      )
    );

    // Con switch activado (default)
    const ctxConReglas = await armarContextoContenido(undefined);
    assert.ok(ctxConReglas.reglasAlgoritmoRadar);

    const promptIdeas = generarPromptIdeas(ctxConReglas);
    const promptPlan = generarPromptPlan(ctxConReglas);
    const promptGuiones = generarPromptGuiones(ctxConReglas);

    // Etapa 1 (Ideas) NO debe recibir el bloque
    assert.strictEqual(
      promptIdeas.includes(
        "=== REGLAS VIGENTES DE FORMATO Y ALGORITMO (RADAR ACTUALIZADO) ==="
      ),
      false
    );
    // Etapas 2 y 3 SÍ reciben el bloque
    assert.ok(
      promptPlan.includes(
        "=== REGLAS VIGENTES DE FORMATO Y ALGORITMO (RADAR ACTUALIZADO) ==="
      )
    );
    assert.ok(
      promptGuiones.includes(
        "=== REGLAS VIGENTES DE FORMATO Y ALGORITMO (RADAR ACTUALIZADO) ==="
      )
    );

    // Con switch desactivado (excluir reglas)
    const ctxSinReglas = await armarContextoContenido(undefined, {
      incluirReglasAlgoritmo: false,
    });
    assert.strictEqual(ctxSinReglas.reglasAlgoritmoRadar, undefined);
    assert.strictEqual(
      generarPromptPlan(ctxSinReglas).includes("RADAR ACTUALIZADO"),
      false
    );
    assert.strictEqual(
      generarPromptGuiones(ctxSinReglas).includes("RADAR ACTUALIZADO"),
      false
    );
  });

  test("Puente 2: mapea correctamente todos los ejes a pilar y buyer persona", () => {
    const casos: [EjeTematico, "Tips" | "Clips" | "Quips"][] = [
      ["Normativa y ARCA", "Tips"],
      ["IA Comercios", "Tips"],
      ["Ciberseguridad", "Tips"],
      ["ERP y Benchmarking", "Clips"],
      ["Servicios PyME", "Clips"],
      ["Dev, IDEs y Datos", "Quips"],
      ["Algoritmo Redes", "Quips"],
      ["Otros", "Quips"],
    ];

    for (const [eje, pilarEsperado] of casos) {
      const cap = crearCapsulaMock({ id: `eje_${eje}`, eje });
      const res = mapearCapsulaAIdeaContenido(cap);
      assert.strictEqual(res.pilar, pilarEsperado);
      assert.ok(res.texto.startsWith(`[${pilarEsperado} · ${res.persona}]`));
      assert.ok(res.dolorSemana.length > 0);
    }
  });

  test("Puente 2: enviarCapsulaABacklogContenido inserta en Backlog sin tocar ciclo activo y evita duplicados", async () => {
    await db.ciclo_semanal.put({
      id: "ciclo_activo_1",
      fechaInicio: Date.now(),
      objetivoVideos: 3,
      semanaInicio: "2026-12-07",
      estado: "activo",
      creadoEn: Date.now(),
    });

    await db.radar_capsula.put(
      crearCapsulaMock({
        id: "cap_arca_1",
        titulo: "Nuevo esquema de facturación ARCA",
        aplicacionComercial: "Explicar cómo evitar multas en el punto de venta",
        problemaQueResuelve: "Comerciantes con rechazo de comprobantes",
        eje: "Normativa y ARCA",
        enviadaAContenido: false,
      })
    );

    const res1 = await enviarCapsulaABacklogContenido("cap_arca_1");
    assert.strictEqual(res1.ok, true);
    assert.strictEqual(res1.yaEnviada, false);
    assert.strictEqual(res1.pilar, "Tips");
    assert.strictEqual(res1.persona, "Dueño Consolidado");
    assert.ok(res1.ideaId);

    const ideas = await db.idea_contenido.toArray();
    assert.strictEqual(ideas.length, 1);
    assert.strictEqual(ideas[0].estado, "Backlog");
    assert.strictEqual(ideas[0].cicloId, undefined);
    assert.ok(ideas[0].texto.includes("[Tips · Dueño Consolidado]"));
    assert.ok(ideas[0].texto.includes("Nuevo esquema de facturación ARCA"));

    const capActualizada = await db.radar_capsula.get("cap_arca_1");
    assert.strictEqual(capActualizada?.enviadaAContenido, true);

    // El ciclo activo permanece intacto
    const ciclo = await db.ciclo_semanal.get("ciclo_activo_1");
    assert.strictEqual(ciclo?.estado, "activo");
    assert.strictEqual(ciclo?.objetivoVideos, 3);

    // Ambas escrituras fueron encoladas en QueueService
    const cola = await db.cola_eventos.toArray();
    assert.ok(
      cola.some((q) => q.tabla === "idea_contenido" && q.accion === "crear")
    );
    assert.ok(
      cola.some((q) => q.tabla === "radar_capsula" && q.accion === "editar")
    );

    // Reenviar la misma cápsula no duplica la idea
    const res2 = await enviarCapsulaABacklogContenido("cap_arca_1");
    assert.strictEqual(res2.ok, true);
    assert.strictEqual(res2.yaEnviada, true);
    assert.strictEqual((await db.idea_contenido.toArray()).length, 1);
  });

  test("Regresión Zod: parsearIdeasIA, parsearPlanSemanaIA y parsearGuionesIA siguen validando sin errores", () => {
    const rIdeas = parsearIdeasIA(
      JSON.stringify({
        ideas: [
          {
            texto: "Control de stock sin cuaderno",
            dolorSemana: "Faltantes en mostrador",
            pilar: "Tips",
            persona: "Comerciante Desbordado",
            seleccionar: false,
          },
        ],
      })
    );
    assert.strictEqual(rIdeas.ok, true);

    const rPlan = parsearPlanSemanaIA(
      JSON.stringify({
        mezcla: { Video: 1 },
        piezas: [
          {
            titulo: "Stock real en 3 minutos",
            tipoContenido: "Video",
            pilar: "Tips",
            persona: "Comerciante Desbordado",
            keyword: "PACK",
            canales: ["Instagram", "TikTok"],
            dias: {
              guion: "2026-12-07",
              grabacion: "2026-12-08",
              edicion: "2026-12-09",
              publicacion: "2026-12-10",
            },
          },
        ],
      })
    );
    assert.strictEqual(rPlan.ok, true);

    const rGuiones = parsearGuionesIA(
      JSON.stringify({
        guiones: [
          {
            titulo: "Stock real en 3 minutos",
            guion: {
              gancho:
                "¿Cuántas veces perdiste una venta por no saber si quedaba talle?",
              desarrollo: "Cuando el stock vive en un cuaderno...",
              cierre_cta: "Comentá PACK y te paso la planilla.",
            },
          },
        ],
      })
    );
    assert.strictEqual(rGuiones.ok, true);
  });
});
