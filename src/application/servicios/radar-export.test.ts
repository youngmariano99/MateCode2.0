import { describe, test } from "node:test";
import assert from "node:assert";
import type { RadarCapsula } from "../../domain/entidades/radar.entity";
import {
  construirPromptInformeRadar,
  estimarTokensContextoRadar,
  filtrarCapsulasDigestSemanal,
  generarDigestSemanalJson,
  generarDigestSemanalMarkdown,
} from "./radar-export.service";

const MS_DIA = 86_400_000;

describe("Radar Técnico Fase 4: Digest Semanal, estimador de tokens y Consultor Híbrido", () => {
  const ahora = Date.parse("2026-12-10T12:00:00.000Z");
  const hace2d = new Date(ahora - 2 * MS_DIA).toISOString();
  const hace15d = new Date(ahora - 15 * MS_DIA).toISOString();

  const capsulas: RadarCapsula[] = [
    {
      id: "cap_1",
      entidadClave: "arca-wsfe",
      urlHash: "hash1",
      url: "https://arca.gob.ar/wsfe-v2",
      fuenteNombre: "Google News: ARCA",
      titulo: "Nuevo campo obligatorio en WSFE",
      queEs:
        "Se exige condición IVA del receptor en comprobantes electrónicos.",
      aplicacionComercial: "Actualizar el módulo de facturación de Nodexa.",
      problemaQueResuelve: "facturacion electronica arca wsfe iva",
      cambioRespectoAnterior: "Ahora rige validación estricta desde julio.",
      eje: "Normativa y ARCA",
      tags: ["arca", "wsfe"],
      relevancia: 10,
      esHerramienta: false,
      guardadaEnBanco: true,
      vista: false,
      enviadaAContenido: false,
      fechaPublicacion: hace2d,
      fechaActualizacion: hace2d,
      version: 2,
    },
    {
      id: "cap_2",
      entidadClave: "ruido-reciente",
      urlHash: "hash2",
      url: "https://ejemplo.com/ruido",
      fuenteNombre: "HN",
      titulo: "Opinión sin impacto",
      queEs: "Debate genérico.",
      aplicacionComercial: "Ninguna.",
      problemaQueResuelve: "opinion",
      cambioRespectoAnterior: null,
      eje: "Otros",
      tags: ["opinion"],
      relevancia: 4,
      esHerramienta: false,
      guardadaEnBanco: false,
      vista: false,
      enviadaAContenido: false,
      fechaPublicacion: hace2d,
      fechaActualizacion: hace2d,
      version: 1,
    },
    {
      id: "cap_3",
      entidadClave: "guardada-reciente-baja",
      urlHash: "hash3",
      url: "https://github.com/ejemplo/tool",
      fuenteNombre: "HN Algolia",
      titulo: "Herramienta OCR liviana",
      queEs: "Librería open-source para leer remitos.",
      aplicacionComercial:
        "Sirve para cargar facturas de proveedores en PyMEs.",
      problemaQueResuelve: "ocr facturas remitos pdf",
      cambioRespectoAnterior: null,
      eje: "Dev, IDEs y Datos",
      tags: ["ocr", "pdf"],
      relevancia: 6,
      esHerramienta: true,
      guardadaEnBanco: true,
      vista: true,
      enviadaAContenido: false,
      fechaPublicacion: hace2d,
      fechaActualizacion: hace2d,
      version: 1,
    },
    {
      id: "cap_4",
      entidadClave: "vieja-15d",
      urlHash: "hash4",
      url: "https://ejemplo.com/vieja",
      fuenteNombre: "RSS",
      titulo: "Novedad vieja",
      queEs: "De hace 15 días.",
      aplicacionComercial: "Histórico.",
      problemaQueResuelve: "vieja",
      cambioRespectoAnterior: null,
      eje: "Dev, IDEs y Datos",
      tags: ["old"],
      relevancia: 9,
      esHerramienta: false,
      guardadaEnBanco: true,
      vista: true,
      enviadaAContenido: false,
      fechaPublicacion: hace15d,
      fechaActualizacion: hace15d,
      version: 1,
    },
  ];

  test("filtrarCapsulasDigestSemanal incluye últimos 7 días con relevancia >= 7 o guardadaEnBanco", () => {
    const res = filtrarCapsulasDigestSemanal(capsulas, ahora);
    assert.deepStrictEqual(
      res.map((c) => c.id),
      ["cap_1", "cap_3"]
    );
  });

  test("generarDigestSemanalMarkdown agrupa por eje, incluye cambio v2 y enlace de fuente", () => {
    const md = generarDigestSemanalMarkdown(capsulas, ahora);
    assert.ok(md.includes("# Digest Semanal del Radar Técnico"));
    assert.ok(md.includes("## Normativa y ARCA (1)"));
    assert.ok(md.includes("## Dev, IDEs y Datos (1)"));
    assert.ok(md.includes("Cambio (v2):"));
    assert.ok(md.includes("[Google News: ARCA](https://arca.gob.ar/wsfe-v2)"));
    assert.ok(!md.includes("Opinión sin impacto"));
  });

  test("generarDigestSemanalJson devuelve JSON válido compacto agrupado por eje", () => {
    const raw = generarDigestSemanalJson(capsulas, ahora);
    const parsed = JSON.parse(raw) as {
      total: number;
      ventanaDias: number;
      porEje: Record<string, unknown[]>;
    };
    assert.strictEqual(parsed.total, 2);
    assert.strictEqual(parsed.ventanaDias, 7);
    assert.strictEqual(parsed.porEje["Normativa y ARCA"].length, 1);
    assert.strictEqual(parsed.porEje["Dev, IDEs y Datos"].length, 1);
  });

  test("estimarTokensContextoRadar y construirPromptInformeRadar arman contexto citable", () => {
    const seleccion = [capsulas[0], capsulas[2]];
    const tokens = estimarTokensContextoRadar(
      seleccion,
      "Armar propuesta para comercio"
    );
    assert.ok(tokens > 100);

    const { promptCompletoCopiar } = construirPromptInformeRadar(
      seleccion,
      "Armar propuesta para comercio"
    );
    assert.ok(promptCompletoCopiar.includes("Armar propuesta para comercio"));
    assert.ok(promptCompletoCopiar.includes("arca-wsfe"));
    assert.ok(promptCompletoCopiar.includes("https://arca.gob.ar/wsfe-v2"));
    assert.ok(promptCompletoCopiar.includes("Cero emojis"));
  });
});
