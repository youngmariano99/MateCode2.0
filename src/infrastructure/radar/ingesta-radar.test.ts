import { describe, test } from "node:test";
import assert from "node:assert";
import {
  clasificarCandidatosLocal,
  construirPromptIngestaRadar,
  construirUrlGoogleNewsRss,
  construirUrlHnAlgolia,
  deduplicarYBalancearCandidatos,
  ensamblarCapsulasDesdeRespuestaGemini,
  ingestaRadarRequestSchema,
  limpiarSnippet,
  type CandidatoRadar,
} from "./ingesta-radar.service";
import { generarUrlHash } from "../../domain/entidades/radar.entity";

describe("Radar Técnico Fase 2: URLs de fuentes, deduplicación y balanceo", () => {
  test("construirUrlHnAlgolia inyecta created_at_i de 72h y hitsPerPage=15", () => {
    const ahora = Date.parse("2026-12-10T12:00:00.000Z");
    const esperadoTs = Math.floor((ahora - 72 * 3600 * 1000) / 1000);
    const url = construirUrlHnAlgolia(
      "tags=(story,show_hn)&numericFilters=points>=100",
      ahora
    );
    assert.ok(url.startsWith("https://hn.algolia.com/api/v1/search_by_date?"));
    assert.ok(
      url.includes(`created_at_i%3E${esperadoTs}`) ||
        url.includes(`created_at_i>${esperadoTs}`)
    );
    assert.ok(url.includes("hitsPerPage=15"));
  });

  test("construirUrlGoogleNewsRss apunta a es-419 / AR con query codificada", () => {
    const url = construirUrlGoogleNewsRss('("ARCA" OR "AFIP") "wsfe"');
    assert.ok(url.startsWith("https://news.google.com/rss/search?q="));
    assert.ok(url.includes("hl=es-419&gl=AR&ceid=AR:es-419"));
  });

  test("limpiarSnippet quita HTML y recorta a 450 caracteres", () => {
    const html = `<p>Hola &amp; <b>mundo</b></p>${"a".repeat(600)}`;
    const limpio = limpiarSnippet(html);
    assert.ok(limpio.startsWith("Hola & mundo"));
    assert.strictEqual(limpio.length, 450);
  });

  test("deduplicarYBalancearCandidatos descarta urlsConocidas, duplicados y balancea entre ejes hasta 15", () => {
    const urlConocida = "https://supabase.com/blog/ya-vista";
    const hashConocido = generarUrlHash(urlConocida);

    const brutos = [
      // Duplicada contra Dexie (con utm_source distinto)
      {
        url: "https://supabase.com/blog/ya-vista/?utm_source=rss",
        fuenteNombre: "Supabase",
        ejeSugerido: "Dev, IDEs y Datos" as const,
        tituloRaw: "Ya vista",
        snippet: "vieja",
        fechaPublicacion: "2026-12-10T10:00:00.000Z",
      },
      // 10 items del mismo eje Dev
      ...Array.from({ length: 10 }, (_, i) => ({
        url: `https://dev.example.com/post-${i}`,
        fuenteNombre: "DevBlog",
        ejeSugerido: "Dev, IDEs y Datos" as const,
        tituloRaw: `Dev Post ${i}`,
        snippet: `Snippet ${i}`,
        fechaPublicacion: `2026-12-10T0${i}:00:00.000Z`,
      })),
      // Duplicado dentro del mismo lote
      {
        url: "https://dev.example.com/post-0/?ref=hn",
        fuenteNombre: "HN",
        ejeSugerido: "Dev, IDEs y Datos" as const,
        tituloRaw: "Dev Post 0 duplicado",
        snippet: "dup",
        fechaPublicacion: "2026-12-10T11:00:00.000Z",
      },
      // 6 items de ARCA
      ...Array.from({ length: 6 }, (_, i) => ({
        url: `https://arca.example.com/norma-${i}`,
        fuenteNombre: "ARCA",
        ejeSugerido: "Normativa y ARCA" as const,
        tituloRaw: `Norma ARCA ${i}`,
        snippet: `Resolución ${i}`,
        fechaPublicacion: `2026-12-10T0${i}:00:00.000Z`,
      })),
      // 6 items de Ciberseguridad
      ...Array.from({ length: 6 }, (_, i) => ({
        url: `https://sec.example.com/cve-${i}`,
        fuenteNombre: "THN",
        ejeSugerido: "Ciberseguridad" as const,
        tituloRaw: `CVE ${i}`,
        snippet: `Vuln ${i}`,
        fechaPublicacion: `2026-12-10T0${i}:00:00.000Z`,
      })),
    ];

    const { seleccionados, descartadosDuplicados } =
      deduplicarYBalancearCandidatos(brutos, [hashConocido], 15);

    assert.strictEqual(descartadosDuplicados, 2);
    assert.strictEqual(seleccionados.length, 15);

    // Con 3 ejes disponibles y tope 15, round-robin debe elegir exactamente 5 por eje
    const porEje = seleccionados.reduce<Record<string, number>>((acc, c) => {
      acc[c.ejeSugerido] = (acc[c.ejeSugerido] ?? 0) + 1;
      return acc;
    }, {});
    assert.strictEqual(porEje["Dev, IDEs y Datos"], 5);
    assert.strictEqual(porEje["Normativa y ARCA"], 5);
    assert.strictEqual(porEje["Ciberseguridad"], 5);
  });
});

describe("Radar Técnico Fase 2: Prompt IA, validación Zod y fallback local", () => {
  const candidatos: CandidatoRadar[] = [
    {
      tempId: "c1",
      url: "https://github.com/imgly/background-removal-js",
      urlNormalizada: "https://github.com/imgly/background-removal-js",
      urlHash: generarUrlHash("https://github.com/imgly/background-removal-js"),
      fuenteNombre: "Hacker News (Algolia)",
      ejeSugerido: "Dev, IDEs y Datos",
      tituloRaw: "Show HN: Imgly background removal JS SDK",
      snippet: "Remove image backgrounds directly in the browser using WASM.",
      fechaPublicacion: "2026-12-10T09:00:00.000Z",
      puntos: 320,
    },
  ];

  test("ingestaRadarRequestSchema acepta payload de Fase 2 y defaults limpios", () => {
    const parsed = ingestaRadarRequestSchema.parse({
      urlsConocidas: ["abc123"],
      entidadesExistentes: ["arca-wsfe"],
      soloModoAhorro: false,
    });
    assert.deepStrictEqual(parsed.urlsConocidas, ["abc123"]);
    assert.deepStrictEqual(parsed.entidadesExistentes, ["arca-wsfe"]);
    assert.strictEqual(parsed.forzarRefresh, false);
  });

  test("construirPromptIngestaRadar incluye entidadesExistentes y reglas estrictas", () => {
    const { systemInstruction, prompt } = construirPromptIngestaRadar(
      candidatos,
      ["arca-wsfe", "openai-api"]
    );
    assert.ok(systemInstruction.includes("entidadesExistentes"));
    assert.ok(systemInstruction.includes("relevancia < 7"));
    assert.ok(prompt.includes("arca-wsfe"));
    assert.ok(prompt.includes("c1"));
  });

  test("ensamblarCapsulasDesdeRespuestaGemini valida JSON con Zod y conserva URL/hash originales", () => {
    const respuestaSimulada = JSON.stringify({
      capsulas: [
        {
          tempId: "c1",
          entidadClave: "imgly-bg-removal",
          titulo: "Imgly SDK quita fondos de imágenes en el navegador",
          queEs:
            "Librería JS/WASM para remover fondos 100% client-side sin servidor.",
          aplicacionComercial:
            "Permite limpiar fotos de productos en catálogos PyME sin costo de GPU.",
          problemaQueResuelve:
            "quitar fondo imagen browser cliente sin servidor catalogo productos",
          cambioRespectoAnterior: "Ahora soporta WebGPU con 2x velocidad.",
          eje: "Dev, IDEs y Datos",
          tags: ["#WASM", "Imagen", "SDK"],
          relevancia: 9,
          esHerramienta: true,
        },
      ],
    });

    const capsulas = ensamblarCapsulasDesdeRespuestaGemini(
      respuestaSimulada,
      candidatos,
      "2026-12-10T12:00:00.000Z"
    );

    assert.strictEqual(capsulas.length, 1);
    assert.strictEqual(capsulas[0].entidadClave, "imgly-bg-removal");
    assert.strictEqual(capsulas[0].urlHash, candidatos[0].urlHash);
    assert.strictEqual(capsulas[0].esHerramienta, true);
    assert.deepStrictEqual(capsulas[0].tags, ["wasm", "imagen", "sdk"]);
    assert.strictEqual(
      capsulas[0].cambioRespectoAnterior,
      "Ahora soporta WebGPU con 2x velocidad."
    );
  });

  test("clasificarCandidatosLocal degrada limpio sin API devolviendo cápsulas válidas", () => {
    const capsulas = clasificarCandidatosLocal(
      candidatos,
      "2026-12-10T12:00:00.000Z"
    );
    assert.strictEqual(capsulas.length, 1);
    assert.strictEqual(capsulas[0].esHerramienta, true);
    assert.strictEqual(capsulas[0].relevancia, 8);
    assert.strictEqual(capsulas[0].urlHash, candidatos[0].urlHash);
  });
});
