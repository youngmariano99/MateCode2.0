import "fake-indexeddb/auto";
import { describe, test, beforeEach } from "node:test";
import assert from "node:assert";
import { db } from "../../offline/dexie/db";
import {
  EJES_TEMATICOS_RADAR,
  generarUrlHash,
  normalizarEntidadClave,
  normalizarTagsRadar,
  normalizarUrlRadar,
  crearRadarCapsulaSchema,
} from "./radar.entity";
import { RADAR_FUENTES_SEED } from "./radar-fuentes.seed";
import {
  buscarEnBancoLocal,
  inicializarFuentesRadarSiVacia,
  obtenerEntidadesExistentes,
  obtenerUrlsConocidas,
  podarCapsulasObsoletas,
  upsertCapsulaPorEntidad,
  upsertLoteCapsulas,
} from "../../application/servicios/radar-memoria.service";

const MS_DIA = 86_400_000;

describe("Radar Técnico Fase 1: entidades, normalización y seed", () => {
  test("EJES_TEMATICOS_RADAR define exactamente los 8 ejes del plan", () => {
    assert.deepStrictEqual(
      [...EJES_TEMATICOS_RADAR],
      [
        "IA Comercios",
        "Dev, IDEs y Datos",
        "ERP y Benchmarking",
        "Normativa y ARCA",
        "Ciberseguridad",
        "Servicios PyME",
        "Algoritmo Redes",
        "Otros",
      ]
    );
  });

  test("normalizarUrlRadar y generarUrlHash ignoran utm_*, trailing slash y www", () => {
    const u1 =
      "https://www.supabase.com/blog/postgres-ai/?utm_source=hn&ref=top#intro";
    const u2 = "https://supabase.com/blog/postgres-ai";
    assert.strictEqual(normalizarUrlRadar(u1), normalizarUrlRadar(u2));
    assert.strictEqual(generarUrlHash(u1), generarUrlHash(u2));
  });

  test("normalizarEntidadClave genera slug ASCII limpio y normalizarTagsRadar limita a 4 en minúscula", () => {
    assert.strictEqual(
      normalizarEntidadClave("ARCA WSFE v2.1"),
      "arca-wsfe-v2-1"
    );
    assert.deepStrictEqual(
      normalizarTagsRadar([
        "#OpenAI",
        "openai",
        "SDK",
        "Python",
        "API",
        "Extra",
      ]),
      ["openai", "sdk", "python", "api"]
    );
  });

  test("crearRadarCapsulaSchema valida límites de longitud y genera urlHash automáticamente", () => {
    const parsed = crearRadarCapsulaSchema.parse({
      entidadClave: "OpenAI API",
      url: "https://openai.com/api/changelog?utm_medium=rss",
      fuenteNombre: "OpenAI",
      titulo: "A".repeat(140),
      queEs: "B".repeat(300),
      aplicacionComercial: "C".repeat(300),
      eje: "Dev, IDEs y Datos",
      relevancia: 9,
      esHerramienta: true,
    });
    assert.strictEqual(parsed.entidadClave, "openai-api");
    assert.strictEqual(parsed.titulo.length, 110);
    assert.strictEqual(parsed.queEs.length, 240);
    assert.strictEqual(parsed.aplicacionComercial.length, 240);
    assert.strictEqual(
      parsed.urlHash,
      generarUrlHash("https://openai.com/api/changelog")
    );
  });

  test("RADAR_FUENTES_SEED incluye todas las fuentes gratuitas sin emojis", () => {
    assert.strictEqual(RADAR_FUENTES_SEED.length, 16);
    const tipos = new Set(RADAR_FUENTES_SEED.map((f) => f.tipo));
    assert.ok(tipos.has("hn_algolia"));
    assert.ok(tipos.has("rss"));
    assert.ok(tipos.has("google_news_rss"));
  });
});

describe("Radar Técnico Fase 1: Memoria Viva, poda automática y búsqueda local", () => {
  beforeEach(async () => {
    await db.radar_capsula.clear();
    await db.radar_fuente.clear();
    await db.cola_eventos.clear();
  });

  test("inicializarFuentesRadarSiVacia es idempotente y encola en QueueService", async () => {
    const primera = await inicializarFuentesRadarSiVacia();
    assert.strictEqual(primera, RADAR_FUENTES_SEED.length);

    const segunda = await inicializarFuentesRadarSiVacia();
    assert.strictEqual(segunda, 0);

    const totalDb = await db.radar_fuente.count();
    assert.strictEqual(totalDb, RADAR_FUENTES_SEED.length);

    const eventos = await db.cola_eventos
      .where("tabla")
      .equals("radar_fuente")
      .count();
    assert.strictEqual(eventos, RADAR_FUENTES_SEED.length);
  });

  test("upsertCapsulaPorEntidad comprime por entidadClave, incrementa version, resetea vista y preserva guardadaEnBanco", async () => {
    const r1 = await upsertCapsulaPorEntidad({
      entidadClave: "arca-wsfe",
      url: "https://arca.gob.ar/wsfe-v1",
      fuenteNombre: "Google News: ARCA",
      titulo: "Actualización WSFE v1",
      queEs: "Cambio menor en validación de comprobantes.",
      aplicacionComercial: "Revisar módulo de facturación electrónica.",
      problemaQueResuelve: "facturacion electronica arca afip wsfe comprobante",
      eje: "Normativa y ARCA",
      tags: ["arca", "wsfe"],
      relevancia: 9,
      guardadaEnBanco: true,
      vista: true,
    });
    assert.strictEqual(r1.accion, "creada");
    assert.strictEqual(r1.capsula.version, 1);
    assert.strictEqual(r1.capsula.guardadaEnBanco, true);
    assert.strictEqual(r1.capsula.vista, true);

    const r2 = await upsertCapsulaPorEntidad({
      entidadClave: "ARCA WSFE",
      url: "https://arca.gob.ar/wsfe-v2",
      fuenteNombre: "Google News: ARCA",
      titulo: "Nueva resolución WSFE v2 obligatoria",
      queEs: "Se agrega campo obligatorio de condición IVA receptor.",
      aplicacionComercial: "Actualizar payload XML de facturación en Nodexa.",
      problemaQueResuelve:
        "facturacion electronica arca condicion iva receptor wsfe",
      cambioRespectoAnterior:
        "Ahora exige campo condicionIvaReceptor desde junio.",
      eje: "Normativa y ARCA",
      tags: ["arca", "wsfe", "iva"],
      relevancia: 10,
      guardadaEnBanco: false,
      vista: false,
    });

    assert.strictEqual(r2.accion, "actualizada");
    assert.strictEqual(r2.capsula.id, r1.capsula.id);
    assert.strictEqual(r2.capsula.version, 2);
    assert.strictEqual(r2.capsula.vista, false);
    assert.strictEqual(
      r2.capsula.guardadaEnBanco,
      true,
      "debe preservar guardadaEnBanco === true"
    );
    assert.strictEqual(
      r2.capsula.cambioRespectoAnterior,
      "Ahora exige campo condicionIvaReceptor desde junio."
    );

    const total = await db.radar_capsula.count();
    assert.strictEqual(total, 1, "no debe duplicar la entidad");
  });

  test("podarCapsulasObsoletas elimina vistas >30d y relevancia <7 >7d, pero protege guardadaEnBanco", async () => {
    const ahora = Date.parse("2026-12-09T12:00:00.000Z");
    const hace40d = new Date(ahora - 40 * MS_DIA).toISOString();
    const hace10d = new Date(ahora - 10 * MS_DIA).toISOString();
    const hace2d = new Date(ahora - 2 * MS_DIA).toISOString();

    await upsertLoteCapsulas([
      {
        entidadClave: "vista-vieja",
        url: "https://ejemplo.com/1",
        fuenteNombre: "HN",
        titulo: "Vista hace 40 días",
        queEs: "Dato viejo.",
        aplicacionComercial: "Ninguna actual.",
        eje: "Otros",
        relevancia: 8,
        guardadaEnBanco: false,
        vista: true,
        fechaActualizacion: hace40d,
      },
      {
        entidadClave: "baja-rel-vieja",
        url: "https://ejemplo.com/2",
        fuenteNombre: "HN",
        titulo: "Relevancia baja hace 10 días",
        queEs: "Ruido.",
        aplicacionComercial: "Nula.",
        eje: "Otros",
        relevancia: 5,
        guardadaEnBanco: false,
        vista: false,
        fechaActualizacion: hace10d,
      },
      {
        entidadClave: "guardada-protegida",
        url: "https://ejemplo.com/3",
        fuenteNombre: "HN",
        titulo: "Guardada vieja protegida",
        queEs: "Herramienta clave.",
        aplicacionComercial: "Uso continuo.",
        eje: "Dev, IDEs y Datos",
        relevancia: 5,
        guardadaEnBanco: true,
        vista: true,
        fechaActualizacion: hace40d,
      },
      {
        entidadClave: "reciente-activa",
        url: "https://ejemplo.com/4",
        fuenteNombre: "HN",
        titulo: "Reciente relevante",
        queEs: "Nuevo SDK.",
        aplicacionComercial: "Mejora velocidad.",
        eje: "Dev, IDEs y Datos",
        relevancia: 9,
        guardadaEnBanco: false,
        vista: false,
        fechaActualizacion: hace2d,
      },
    ]);

    const poda = await podarCapsulasObsoletas(ahora);
    assert.strictEqual(poda.eliminadas, 2);

    const restantes = await db.radar_capsula.toArray();
    const clavesRestantes = restantes.map((c) => c.entidadClave).sort();
    assert.deepStrictEqual(clavesRestantes, [
      "guardada-protegida",
      "reciente-activa",
    ]);

    const eventosElim = await db.cola_eventos
      .filter((e) => e.tabla === "radar_capsula" && e.accion === "eliminar")
      .count();
    assert.strictEqual(eventosElim, 2);
  });

  test("obtenerUrlsConocidas, obtenerEntidadesExistentes y buscarEnBancoLocal funcionan offline", async () => {
    const ahora = Date.parse("2026-12-09T12:00:00.000Z");
    const hace5d = new Date(ahora - 5 * MS_DIA).toISOString();
    const hace60d = new Date(ahora - 60 * MS_DIA).toISOString();

    await upsertLoteCapsulas([
      {
        entidadClave: "imgly-bg-removal",
        url: "https://github.com/imgly/background-removal-js",
        fuenteNombre: "Hacker News (Algolia)",
        titulo: "imgly background-removal en navegador",
        queEs: "Librería JS para quitar fondo de fotos 100% client-side.",
        aplicacionComercial:
          "Ideal para catálogos de comercios sin pagar servidor GPU.",
        problemaQueResuelve:
          "quitar fondo imagen browser cliente sin servidor catalogo productos",
        eje: "Dev, IDEs y Datos",
        tags: ["imagen", "wasm", "catalogo"],
        relevancia: 9,
        esHerramienta: true,
        guardadaEnBanco: true,
        fechaActualizacion: hace5d,
      },
      {
        entidadClave: "noticia-antigua",
        url: "https://ejemplo.com/antigua",
        fuenteNombre: "RSS",
        titulo: "Noticia vieja",
        queEs: "Contenido de hace 60 días.",
        aplicacionComercial: "Histórico.",
        problemaQueResuelve: "archivo historico",
        eje: "Otros",
        tags: ["archivo"],
        relevancia: 8,
        esHerramienta: false,
        guardadaEnBanco: true,
        fechaActualizacion: hace60d,
      },
    ]);

    const urls45 = await obtenerUrlsConocidas(45, ahora);
    assert.strictEqual(urls45.length, 1);
    assert.strictEqual(
      urls45[0],
      generarUrlHash("https://github.com/imgly/background-removal-js")
    );

    const entidades = await obtenerEntidadesExistentes(80);
    assert.deepStrictEqual(entidades, ["imgly-bg-removal", "noticia-antigua"]);

    const encontrados = await buscarEnBancoLocal("quitar fondo catalogo", {
      soloHerramientas: true,
      soloGuardadas: true,
      ahoraMs: ahora,
    });
    assert.strictEqual(encontrados.length, 1);
    assert.strictEqual(encontrados[0].entidadClave, "imgly-bg-removal");
  });
});
