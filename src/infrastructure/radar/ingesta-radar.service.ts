import Parser from "rss-parser";
import { z } from "zod";
import {
  crearRadarCapsulaSchema,
  EJES_TEMATICOS_RADAR,
  generarUrlHash,
  normalizarEntidadClave,
  normalizarTagsRadar,
  normalizarTextoBusquedaRadar,
  normalizarUrlRadar,
  radarFuenteSchema,
  type EjeTematico,
  type RadarCapsula,
  type RadarFuente,
} from "../../domain/entidades/radar.entity";
import { RADAR_FUENTES_SEED } from "../../domain/entidades/radar-fuentes.seed";
import { extraerJson } from "../../domain/entidades/contacto-frio-ia.entity";
import { generarConGeminiFallback } from "../ai/gemini-fallback";

const TIMEOUT_FUENTE_MS = 5000;
const MAX_ITEMS_POR_RSS = 4;
const MAX_CANDIDATOS_LOTE = 15;
const MAX_ENTIDADES_CONTEXTO = 80;
const MAX_SNIPPET_CHARS = 450;

export const ingestaRadarRequestSchema = z.object({
  fuentesActivas: z.array(radarFuenteSchema).optional(),
  urlsConocidas: z.array(z.string()).default([]),
  entidadesExistentes: z.array(z.string()).default([]),
  soloModoAhorro: z.boolean().optional(),
  /** Alias legacy mantenido durante Fase 2 para compatibilidad con ModalDiarioTecnico actual. */
  modoAhorro: z.boolean().optional(),
  forzarRefresh: z.boolean().optional().default(false),
});

export type IngestaRadarRequest = z.infer<typeof ingestaRadarRequestSchema>;

export interface CandidatoRadar {
  tempId: string;
  url: string;
  urlNormalizada: string;
  urlHash: string;
  fuenteNombre: string;
  ejeSugerido: EjeTematico;
  tituloRaw: string;
  snippet: string;
  fechaPublicacion: string;
  puntos?: number;
}

export interface EstadisticasIngestaRadar {
  fuentesConsultadas: number;
  fuentesOk: number;
  fuentesFallidas: number;
  recolectadosBrutos: number;
  descartadosDuplicados: number;
  candidatosSeleccionados: number;
}

const itemGeminiRadarSchema = z.object({
  tempId: z.string().trim().min(1),
  entidadClave: z.string().trim().min(1),
  titulo: z.string().trim().min(1),
  queEs: z.string().trim().min(1),
  aplicacionComercial: z.string().trim().min(1),
  problemaQueResuelve: z.string().trim().default(""),
  cambioRespectoAnterior: z.string().trim().nullable().optional().default(null),
  eje: z.enum(EJES_TEMATICOS_RADAR).optional(),
  tags: z.array(z.string()).default([]),
  relevancia: z.number().int().min(1).max(10),
  esHerramienta: z.boolean().default(false),
});

export const respuestaGeminiRadarSchema = z.object({
  capsulas: z.array(itemGeminiRadarSchema),
});

// ============================================================================
// Helpers puros de limpieza, deduplicación y balanceo
// ============================================================================

export function limpiarSnippet(
  texto?: string | null,
  maxChars = MAX_SNIPPET_CHARS
): string {
  if (!texto) return "";
  return texto
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxChars);
}

function esUrlHttpValida(url?: string): url is string {
  if (!url) return false;
  return /^https?:\/\/.+/i.test(url.trim());
}

function fechaIsoSegura(
  valor?: string | number | null,
  fallbackIso?: string
): string {
  const base = fallbackIso ?? new Date().toISOString();
  if (valor === undefined || valor === null || valor === "") return base;
  const ms = typeof valor === "number" ? valor : Date.parse(valor);
  if (Number.isNaN(ms)) return base;
  return new Date(ms).toISOString();
}

export function construirUrlHnAlgolia(
  urlOQuery: string,
  ahoraMs = Date.now()
): string {
  const hace72Horas = Math.floor((ahoraMs - 72 * 3600 * 1000) / 1000);
  const limpia = urlOQuery.trim();
  const base = "https://hn.algolia.com/api/v1/search_by_date";

  if (!limpia) {
    return `${base}?tags=(story,show_hn)&numericFilters=points>=100,created_at_i>${hace72Horas}&hitsPerPage=15`;
  }

  const params = new URLSearchParams(limpia);
  const numericActual = params.get("numericFilters");
  if (numericActual) {
    if (!numericActual.includes("created_at_i")) {
      params.set(
        "numericFilters",
        `${numericActual},created_at_i>${hace72Horas}`
      );
    }
  } else {
    params.set("numericFilters", `points>=100,created_at_i>${hace72Horas}`);
  }
  if (!params.has("tags")) {
    params.set("tags", "(story,show_hn)");
  }
  if (!params.has("hitsPerPage")) {
    params.set("hitsPerPage", "15");
  }
  return `${base}?${params.toString()}`;
}

export function construirUrlGoogleNewsRss(query: string): string {
  return `https://news.google.com/rss/search?q=${encodeURIComponent(query.trim())}&hl=es-419&gl=AR&ceid=AR:es-419`;
}

/**
 * Deduplica contra `urlsConocidas` (hashes de los últimos 45 días) y dentro
 * del mismo lote, y balancea en round-robin entre ejes activos hasta
 * `maxCandidatos` (default 15) para que ninguna fuente monopolice el lote.
 */
export function deduplicarYBalancearCandidatos(
  brutos: Omit<CandidatoRadar, "tempId" | "urlNormalizada" | "urlHash">[],
  urlsConocidas: string[],
  maxCandidatos = MAX_CANDIDATOS_LOTE
): {
  seleccionados: CandidatoRadar[];
  descartadosDuplicados: number;
} {
  const conocidos = new Set(urlsConocidas.map((h) => h.trim()).filter(Boolean));
  const vistosEnLote = new Set<string>();
  const porEje = new Map<EjeTematico, Omit<CandidatoRadar, "tempId">[]>();
  let descartadosDuplicados = 0;

  for (const raw of brutos) {
    if (!esUrlHttpValida(raw.url) || !raw.tituloRaw.trim()) continue;
    const urlNormalizada = normalizarUrlRadar(raw.url);
    const urlHash = generarUrlHash(urlNormalizada);

    if (conocidos.has(urlHash) || vistosEnLote.has(urlHash)) {
      descartadosDuplicados++;
      continue;
    }
    vistosEnLote.add(urlHash);

    const lista = porEje.get(raw.ejeSugerido) ?? [];
    lista.push({
      ...raw,
      url: urlNormalizada,
      urlNormalizada,
      urlHash,
      snippet: limpiarSnippet(raw.snippet),
    });
    porEje.set(raw.ejeSugerido, lista);
  }

  // Dentro de cada eje, priorizar más recientes y luego mayor puntaje (HN)
  for (const lista of porEje.values()) {
    lista.sort((a, b) => {
      const diffFecha = b.fechaPublicacion.localeCompare(a.fechaPublicacion);
      if (diffFecha !== 0) return diffFecha;
      return (b.puntos ?? 0) - (a.puntos ?? 0);
    });
  }

  // Selección balanceada round-robin entre todos los ejes presentes
  const ejesActivos = Array.from(porEje.keys());
  const seleccionados: CandidatoRadar[] = [];
  let ronda = 0;

  while (seleccionados.length < maxCandidatos && ejesActivos.length > 0) {
    let agregoEnRonda = false;
    for (const eje of ejesActivos) {
      if (seleccionados.length >= maxCandidatos) break;
      const bucket = porEje.get(eje);
      if (!bucket || ronda >= bucket.length) continue;
      const item = bucket[ronda];
      seleccionados.push({
        ...item,
        tempId: `c${seleccionados.length + 1}`,
      });
      agregoEnRonda = true;
    }
    if (!agregoEnRonda) break;
    ronda++;
  }

  return { seleccionados, descartadosDuplicados };
}

// ============================================================================
// Recolección paralela segura con timeout 5000ms por fuente
// ============================================================================

async function fetchConTimeout(
  url: string,
  timeoutMs = TIMEOUT_FUENTE_MS,
  forzarRefresh = false
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "MateCodeRadar/2.0 (+https://matecode.app)",
        Accept:
          "application/rss+xml, application/atom+xml, application/xml, application/json, text/xml;q=0.9, */*;q=0.8",
      },
      ...(forzarRefresh
        ? { cache: "no-store" as const }
        : { next: { revalidate: 1800 } }),
    });
  } finally {
    clearTimeout(timer);
  }
}

interface HnAlgoliaHit {
  objectID?: string;
  title?: string;
  url?: string | null;
  story_text?: string | null;
  created_at?: string;
  points?: number;
  num_comments?: number;
}

async function recolectarFuente(
  fuente: RadarFuente,
  parser: Parser,
  ahoraMs: number,
  forzarRefresh: boolean
): Promise<Omit<CandidatoRadar, "tempId" | "urlNormalizada" | "urlHash">[]> {
  const ahoraIso = new Date(ahoraMs).toISOString();

  if (fuente.tipo === "hn_algolia") {
    const endpoint = construirUrlHnAlgolia(fuente.urlOQuery, ahoraMs);
    const res = await fetchConTimeout(
      endpoint,
      TIMEOUT_FUENTE_MS,
      forzarRefresh
    );
    if (!res.ok) {
      throw new Error(`HN Algolia HTTP ${res.status}`);
    }
    const data = (await res.json()) as { hits?: HnAlgoliaHit[] };
    const hits = Array.isArray(data.hits) ? data.hits : [];
    const resultados: Omit<
      CandidatoRadar,
      "tempId" | "urlNormalizada" | "urlHash"
    >[] = [];

    for (const hit of hits) {
      const titulo = (hit.title ?? "").trim();
      const url = esUrlHttpValida(hit.url ?? undefined)
        ? (hit.url as string).trim()
        : hit.objectID
          ? `https://news.ycombinator.com/item?id=${hit.objectID}`
          : "";
      if (!titulo || !url) continue;

      const metaPuntos = `${hit.points ?? 0} puntos en HN, ${hit.num_comments ?? 0} comentarios.`;
      const snippet = limpiarSnippet(
        hit.story_text ? `${hit.story_text} ${metaPuntos}` : metaPuntos
      );
      resultados.push({
        url,
        fuenteNombre: fuente.nombre,
        ejeSugerido: fuente.ejeSugerido,
        tituloRaw: titulo,
        snippet,
        fechaPublicacion: fechaIsoSegura(hit.created_at, ahoraIso),
        puntos: hit.points,
      });
    }
    return resultados;
  }

  // rss o google_news_rss
  const feedUrl =
    fuente.tipo === "google_news_rss"
      ? construirUrlGoogleNewsRss(fuente.urlOQuery)
      : fuente.urlOQuery.trim();

  const res = await fetchConTimeout(feedUrl, TIMEOUT_FUENTE_MS, forzarRefresh);
  if (!res.ok) {
    throw new Error(`RSS ${fuente.nombre} HTTP ${res.status}`);
  }
  const xml = await res.text();
  const feed = await parser.parseString(xml);
  const items = (feed.items ?? []).slice(0, MAX_ITEMS_POR_RSS);

  const resultados: Omit<
    CandidatoRadar,
    "tempId" | "urlNormalizada" | "urlHash"
  >[] = [];

  for (const item of items) {
    const titulo = (item.title ?? "").trim();
    const url = (item.link ?? item.guid ?? "").trim();
    if (!titulo || !esUrlHttpValida(url)) continue;

    const snippet = limpiarSnippet(
      item.contentSnippet ?? item.content ?? item.summary ?? ""
    );
    resultados.push({
      url,
      fuenteNombre: fuente.nombre,
      ejeSugerido: fuente.ejeSugerido,
      tituloRaw: titulo,
      snippet,
      fechaPublicacion: fechaIsoSegura(
        item.isoDate ?? item.pubDate ?? null,
        ahoraIso
      ),
    });
  }

  return resultados;
}

export async function recolectarDesdeFuentes(
  fuentesActivas: RadarFuente[],
  ahoraMs = Date.now(),
  forzarRefresh = false
): Promise<{
  brutos: Omit<CandidatoRadar, "tempId" | "urlNormalizada" | "urlHash">[];
  fuentesConsultadas: number;
  fuentesOk: number;
  fuentesFallidas: number;
}> {
  const activas = fuentesActivas.filter((f) => f.activa);
  const parser = new Parser({ timeout: TIMEOUT_FUENTE_MS });

  const settled = await Promise.allSettled(
    activas.map((fuente) =>
      recolectarFuente(fuente, parser, ahoraMs, forzarRefresh)
    )
  );

  const brutos: Omit<
    CandidatoRadar,
    "tempId" | "urlNormalizada" | "urlHash"
  >[] = [];
  let fuentesOk = 0;
  let fuentesFallidas = 0;

  for (const result of settled) {
    if (result.status === "fulfilled") {
      fuentesOk++;
      brutos.push(...result.value);
    } else {
      fuentesFallidas++;
    }
  }

  return {
    brutos,
    fuentesConsultadas: activas.length,
    fuentesOk,
    fuentesFallidas,
  };
}

// ============================================================================
// Clasificador local determinístico (Modo Ahorro / Fallback sin API)
// ============================================================================

const PALABRAS_HERRAMIENTA = [
  "sdk",
  "cli",
  "library",
  "libreria",
  "open source",
  "open-source",
  "github",
  "repo",
  "framework",
  "plugin",
  "tool",
  "herramienta",
  "show hn",
  "release",
  "v1",
  "v2",
  "api",
  "extension",
  "ide",
];

const PALABRAS_BAJA_RELEVANCIA = [
  "opinion",
  "drama",
  "mato a",
  "killed",
  "dead",
  "rant",
  "why i quit",
  "horoscope",
];

const APLICACION_POR_EJE: Record<EjeTematico, string> = {
  "IA Comercios":
    "Evaluar si reduce fricción operativa en atención, pedidos o automatización para comercios PyME.",
  "Dev, IDEs y Datos":
    "Revisar aplicabilidad en stack Next.js/TypeScript/Supabase o flujo de desarrollo asistido por IA.",
  "ERP y Benchmarking":
    "Analizar patrón funcional para inspirar mejoras o diferenciación en módulos ERP propios.",
  "Normativa y ARCA":
    "Verificar impacto obligatorio en facturación electrónica, webservices o cumplimiento fiscal AR.",
  Ciberseguridad:
    "Auditar si afecta dependencias, credenciales o despliegues propios y de clientes.",
  "Servicios PyME":
    "Identificar oportunidad de paquete de servicio o argumento comercial concreto para PyMEs.",
  "Algoritmo Redes":
    "Evaluar ajuste de ganchos, retención o formato en el planificador de contenido semanal.",
  Otros:
    "Revisar relevancia táctica antes de guardar en el banco permanente de conocimiento.",
};

function inferirTagsLocal(
  titulo: string,
  snippet: string,
  eje: EjeTematico
): string[] {
  const texto = normalizarTextoBusquedaRadar(`${titulo} ${snippet}`);
  const mapa: [string, string][] = [
    ["arca", "arca"],
    ["afip", "arca"],
    ["wsfe", "wsfe"],
    ["factura", "facturacion"],
    ["odoo", "odoo"],
    ["sap", "sap"],
    ["tango", "erp"],
    ["erp", "erp"],
    ["claude", "claude"],
    ["openai", "openai"],
    ["gemini", "gemini"],
    ["cursor", "cursor"],
    ["supabase", "supabase"],
    ["postgres", "postgres"],
    ["vercel", "vercel"],
    ["next.js", "nextjs"],
    ["react", "react"],
    ["typescript", "typescript"],
    ["python", "python"],
    ["rust", "rust"],
    ["n8n", "n8n"],
    ["whatsapp", "whatsapp"],
    ["security", "seguridad"],
    ["cve", "seguridad"],
    ["vulnerability", "seguridad"],
    ["instagram", "instagram"],
    ["tiktok", "tiktok"],
    ["reels", "reels"],
    ["algorithm", "algoritmo"],
    ["llm", "ia"],
    ["agent", "agentes"],
  ];

  const encontrados: string[] = [];
  for (const [needle, tag] of mapa) {
    if (texto.includes(needle)) encontrados.push(tag);
  }
  if (encontrados.length === 0) {
    encontrados.push(normalizarEntidadClave(eje).split("-")[0] || "tech");
  }
  return normalizarTagsRadar(encontrados);
}

export function clasificarCandidatosLocal(
  candidatos: CandidatoRadar[],
  ahoraIso = new Date().toISOString()
): RadarCapsula[] {
  return candidatos.map((c) => {
    const combinado = normalizarTextoBusquedaRadar(
      `${c.tituloRaw} ${c.snippet}`
    );
    const esHerramienta = PALABRAS_HERRAMIENTA.some((p) =>
      combinado.includes(p)
    );
    const esRuido = PALABRAS_BAJA_RELEVANCIA.some((p) => combinado.includes(p));

    let relevancia = 7;
    if (esRuido) relevancia = 5;
    else if (
      c.ejeSugerido === "Normativa y ARCA" ||
      c.ejeSugerido === "Ciberseguridad"
    ) {
      relevancia = 8;
    } else if (esHerramienta || (c.puntos ?? 0) >= 250) {
      relevancia = 8;
    }

    const tags = inferirTagsLocal(c.tituloRaw, c.snippet, c.ejeSugerido);
    const entidadClave = normalizarEntidadClave(
      c.tituloRaw.split(/[:|-]/)[0] || c.tituloRaw
    );
    const queEs =
      c.snippet.length >= 20
        ? c.snippet.slice(0, 240)
        : `Novedad publicada en ${c.fuenteNombre}: ${c.tituloRaw}.`.slice(
            0,
            240
          );

    const parsed = crearRadarCapsulaSchema.parse({
      id: `cap_${c.urlHash}`,
      entidadClave,
      urlHash: c.urlHash,
      url: c.url,
      fuenteNombre: c.fuenteNombre,
      titulo: c.tituloRaw.slice(0, 110),
      queEs,
      aplicacionComercial: APLICACION_POR_EJE[c.ejeSugerido],
      problemaQueResuelve: normalizarTextoBusquedaRadar(
        `${c.tituloRaw} ${tags.join(" ")} ${c.ejeSugerido}`
      ).slice(0, 300),
      cambioRespectoAnterior: null,
      eje: c.ejeSugerido,
      tags,
      relevancia,
      esHerramienta,
      guardadaEnBanco: false,
      vista: false,
      enviadaAContenido: false,
      fechaPublicacion: c.fechaPublicacion,
      fechaActualizacion: ahoraIso,
      version: 1,
    });

    return {
      ...parsed,
      id: parsed.id ?? `cap_${c.urlHash}`,
      fechaPublicacion: parsed.fechaPublicacion ?? c.fechaPublicacion,
      fechaActualizacion: parsed.fechaActualizacion ?? ahoraIso,
    };
  });
}

// ============================================================================
// Procesamiento Batch con Gemini (1 sola llamada, salida validada con Zod)
// ============================================================================

export function construirPromptIngestaRadar(
  candidatos: CandidatoRadar[],
  entidadesExistentes: string[]
): { systemInstruction: string; prompt: string } {
  const entidadesLimpias = entidadesExistentes
    .slice(0, MAX_ENTIDADES_CONTEXTO)
    .map(normalizarEntidadClave);

  const systemInstruction = [
    "Sos el editor técnico y filtro portero de un Radar de Inteligencia para un desarrollador full-stack y creador de software modular/ERP para PyMEs y comercios en Argentina (Nodexa / MateCode).",
    "Tu objetivo es comprimir cada novedad en una cápsula técnica útil, en español rioplatense neutro, sin humo, sin clickbait y SIN emojis de colores.",
    "REGLAS ESTRICTAS:",
    `1. Ejes válidos exactos: ${EJES_TEMATICOS_RADAR.map((e) => `"${e}"`).join(", ")}.`,
    "2. Compresión de Memoria Viva (entidadClave): si una novedad actualiza una herramienta, librería, SDK, ERP, norma ARCA o regla de algoritmo ya listada en `entidadesExistentes`, REUTILIZÁ exactamente ese mismo `entidadClave` y completá `cambioRespectoAnterior` en 1 frase concreta explicando qué cambió. Si es nueva, creá un slug kebab-case corto (ej: `openai-api`, `arca-wsfe`, `imgly-bg-removal`) y dejá `cambioRespectoAnterior: null`.",
    "3. Filtro portero de relevancia (1 a 10): asigná relevancia < 7 (1 a 6) a opiniones vacías, drama corporativo, clickbait tipo 'X IA mató a Y app' o ciencia pura sin aplicación práctica. Asigná 7 a 10 solo a herramientas concretas, lanzamientos técnicos relevantes, alertas ARCA/compliance, benchmarking ERP, ciberseguridad práctica o cambios reales en distribución de redes.",
    "4. `problemaQueResuelve`: escribí sinónimos funcionales en minúscula pensados para búsqueda local sin IA (ej: 'quitar fondo imagen browser cliente sin servidor catalogo productos').",
    "5. `esHerramienta`: true solo si es una librería, repo, SDK, CLI, SaaS o herramienta instalable/usable.",
    "6. Límites: `titulo` máx 110 chars, `queEs` máx 240 chars (1-2 frases técnicas), `aplicacionComercial` máx 240 chars (cómo aplicarlo a dev, servicios PyME o contenido), `tags` entre 2 y 4 tags cortos en minúscula sin #.",
    'Devolvé ÚNICAMENTE JSON válido con la forma: { "capsulas": [ { "tempId", "entidadClave", "titulo", "queEs", "aplicacionComercial", "problemaQueResuelve", "cambioRespectoAnterior", "eje", "tags", "relevancia", "esHerramienta" } ] }.',
  ].join("\n");

  const payloadLote = {
    entidadesExistentes: entidadesLimpias,
    candidatos: candidatos.map((c) => ({
      tempId: c.tempId,
      ejeSugerido: c.ejeSugerido,
      fuente: c.fuenteNombre,
      titulo: c.tituloRaw,
      url: c.url,
      snippet: c.snippet,
    })),
  };

  const prompt = `Procesá este lote de ${candidatos.length} candidatos:\n${JSON.stringify(payloadLote)}`;
  return { systemInstruction, prompt };
}

export function ensamblarCapsulasDesdeRespuestaGemini(
  textoRespuesta: string,
  candidatos: CandidatoRadar[],
  ahoraIso = new Date().toISOString()
): RadarCapsula[] {
  const crudo = extraerJson(textoRespuesta);
  const validado = respuestaGeminiRadarSchema.parse(crudo);
  const porTempId = new Map(candidatos.map((c) => [c.tempId, c]));

  const resultado: RadarCapsula[] = [];
  for (const item of validado.capsulas) {
    const origen = porTempId.get(item.tempId);
    if (!origen) continue;

    const capsula = crearRadarCapsulaSchema.parse({
      id: `cap_${origen.urlHash}`,
      entidadClave: item.entidadClave,
      urlHash: origen.urlHash,
      url: origen.url,
      fuenteNombre: origen.fuenteNombre,
      titulo: item.titulo,
      queEs: item.queEs,
      aplicacionComercial: item.aplicacionComercial,
      problemaQueResuelve: item.problemaQueResuelve,
      cambioRespectoAnterior: item.cambioRespectoAnterior ?? null,
      eje: item.eje ?? origen.ejeSugerido,
      tags: item.tags,
      relevancia: item.relevancia,
      esHerramienta: item.esHerramienta,
      guardadaEnBanco: false,
      vista: false,
      enviadaAContenido: false,
      fechaPublicacion: origen.fechaPublicacion,
      fechaActualizacion: ahoraIso,
      version: 1,
    });

    resultado.push({
      ...capsula,
      id: capsula.id ?? `cap_${origen.urlHash}`,
      fechaPublicacion: capsula.fechaPublicacion ?? origen.fechaPublicacion,
      fechaActualizacion: capsula.fechaActualizacion ?? ahoraIso,
    });
  }

  return resultado;
}

export async function ejecutarIngestaRadar(
  rawBody: unknown,
  ahoraMs = Date.now()
): Promise<{
  capsulas: RadarCapsula[];
  sinNovedades: boolean;
  modoUsado: "ia" | "ahorro" | "ninguno";
  aviso?: string;
  estadisticas: EstadisticasIngestaRadar;
}> {
  const req = ingestaRadarRequestSchema.parse(rawBody ?? {});
  const fuentes =
    req.fuentesActivas && req.fuentesActivas.length > 0
      ? req.fuentesActivas
      : RADAR_FUENTES_SEED.filter((f) => f.activa);
  const soloAhorro = Boolean(req.soloModoAhorro ?? req.modoAhorro);
  const ahoraIso = new Date(ahoraMs).toISOString();

  const recoleccion = await recolectarDesdeFuentes(
    fuentes,
    ahoraMs,
    req.forzarRefresh
  );
  const { seleccionados, descartadosDuplicados } =
    deduplicarYBalancearCandidatos(
      recoleccion.brutos,
      req.urlsConocidas,
      MAX_CANDIDATOS_LOTE
    );

  const estadisticas: EstadisticasIngestaRadar = {
    fuentesConsultadas: recoleccion.fuentesConsultadas,
    fuentesOk: recoleccion.fuentesOk,
    fuentesFallidas: recoleccion.fuentesFallidas,
    recolectadosBrutos: recoleccion.brutos.length,
    descartadosDuplicados,
    candidatosSeleccionados: seleccionados.length,
  };

  // Costo $0 si no hay candidatos nuevos
  if (seleccionados.length === 0) {
    return {
      capsulas: [],
      sinNovedades: true,
      modoUsado: "ninguno",
      estadisticas,
    };
  }

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (soloAhorro || !apiKey) {
    const capsulasLocales = clasificarCandidatosLocal(seleccionados, ahoraIso);
    return {
      capsulas: capsulasLocales,
      sinNovedades: false,
      modoUsado: "ahorro",
      aviso:
        !soloAhorro && !apiKey
          ? "GEMINI_API_KEY no configurada; se utilizó el clasificador local."
          : undefined,
      estadisticas,
    };
  }

  try {
    const { systemInstruction, prompt } = construirPromptIngestaRadar(
      seleccionados,
      req.entidadesExistentes
    );
    const { texto } = await generarConGeminiFallback({
      apiKey,
      prompt,
      systemInstruction,
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.2,
        maxOutputTokens: 3500,
      },
      timeoutMs: 22000,
    });

    const capsulasIa = ensamblarCapsulasDesdeRespuestaGemini(
      texto,
      seleccionados,
      ahoraIso
    );
    if (capsulasIa.length === 0) {
      throw new Error("Gemini devolvió 0 cápsulas válidas.");
    }

    return {
      capsulas: capsulasIa,
      sinNovedades: false,
      modoUsado: "ia",
      estadisticas,
    };
  } catch {
    const capsulasFallback = clasificarCandidatosLocal(seleccionados, ahoraIso);
    return {
      capsulas: capsulasFallback,
      sinNovedades: false,
      modoUsado: "ahorro",
      aviso:
        "Gemini no estuvo disponible o devolvió formato inválido; se utilizó el clasificador local.",
      estadisticas,
    };
  }
}
