import { z } from "zod";

// ============================================================================
// Radar Técnico y Base de Conocimiento Viva (Fase 1)
// - radar_capsula: ficha comprimida por entidadClave con compresión de memoria
//   viva (sobrescribe versiones viejas) y búsqueda local sin tokens.
// - radar_fuente: catálogo configurable de fuentes gratuitas/open-source.
// ============================================================================

export const EJES_TEMATICOS_RADAR = [
  "IA Comercios",
  "Dev, IDEs y Datos",
  "ERP y Benchmarking",
  "Normativa y ARCA",
  "Ciberseguridad",
  "Servicios PyME",
  "Algoritmo Redes",
  "Otros",
] as const;

export type EjeTematico = (typeof EJES_TEMATICOS_RADAR)[number];

export const TIPOS_FUENTE_RADAR = [
  "rss",
  "google_news_rss",
  "hn_algolia",
] as const;

export type TipoFuenteRadar = (typeof TIPOS_FUENTE_RADAR)[number];

// ============================================================================
// Helpers puros de normalización y hashing (0 dependencias externas)
// ============================================================================

export function normalizarTextoBusquedaRadar(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Normaliza un slug de entidadClave (ej. "ARCA WSFE v2" -> "arca-wsfe-v2")
 * para garantizar que actualizaciones de la misma herramienta/normativa
 * sobrescriban la cápsula previa en lugar de duplicarla.
 */
export function normalizarEntidadClave(valor: string): string {
  const slug = normalizarTextoBusquedaRadar(valor)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return slug || "entidad-general";
}

/**
 * Normaliza una URL removiendo parámetros de tracking (utm_*, ref, fbclid,
 * gclid, etc.), hash y barra final para deduplicación previa a la IA.
 */
export function normalizarUrlRadar(urlCruda: string): string {
  const limpia = urlCruda.trim();
  try {
    const parsed = new URL(limpia);
    parsed.hash = "";
    parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const paramsEliminar: string[] = [];
    parsed.searchParams.forEach((_, key) => {
      const k = key.toLowerCase();
      if (
        k.startsWith("utm_") ||
        k === "ref" ||
        k === "source" ||
        k === "fbclid" ||
        k === "gclid" ||
        k === "mc_cid" ||
        k === "mc_eid"
      ) {
        paramsEliminar.push(key);
      }
    });
    for (const k of paramsEliminar) {
      parsed.searchParams.delete(k);
    }
    parsed.searchParams.sort();
    let pathname = parsed.pathname.replace(/\/+$/, "");
    if (!pathname) pathname = "/";
    parsed.pathname = pathname;
    return parsed.toString();
  } catch {
    return limpia.toLowerCase().replace(/\/+$/, "");
  }
}

/**
 * Hash determinístico síncrono (FNV-1a doble de 64 bits efectivo en hex) sobre
 * la URL normalizada. Funciona igual en navegador y Node.js sin APIs async.
 */
export function generarUrlHash(url: string): string {
  const norm = normalizarUrlRadar(url);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < norm.length; i++) {
    const ch = norm.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, "0") +
    (h2 >>> 0).toString(16).padStart(8, "0")
  );
}

/**
 * Normaliza entre 1 y 4 tags cortos en minúscula (sin #, sin duplicados).
 */
export function normalizarTagsRadar(tags: string[]): string[] {
  const vistos = new Set<string>();
  const resultado: string[] = [];
  for (const raw of tags) {
    const limpio = normalizarTextoBusquedaRadar(raw.replace(/^#+/, ""))
      .replace(/[^a-z0-9\s._-]/g, "")
      .trim();
    if (!limpio || vistos.has(limpio)) continue;
    vistos.add(limpio);
    resultado.push(limpio);
    if (resultado.length >= 4) break;
  }
  return resultado;
}

// ============================================================================
// Entidades TypeScript y Schemas Zod
// ============================================================================

export interface RadarCapsula {
  id: string;
  entidadClave: string;
  urlHash: string;
  url: string;
  fuenteNombre: string;
  titulo: string;
  queEs: string;
  aplicacionComercial: string;
  problemaQueResuelve: string;
  cambioRespectoAnterior: string | null;
  eje: EjeTematico;
  tags: string[];
  relevancia: number;
  esHerramienta: boolean;
  guardadaEnBanco: boolean;
  vista: boolean;
  enviadaAContenido: boolean;
  fechaPublicacion: string;
  fechaActualizacion: string;
  version: number;
}

const fechaIsoSchema = z
  .string()
  .trim()
  .refine((v) => !Number.isNaN(Date.parse(v)), "Fecha ISO inválida.");

export const radarCapsulaSchema = z.object({
  id: z.string().trim().min(1),
  entidadClave: z
    .string()
    .trim()
    .min(1, "Falta entidadClave.")
    .transform(normalizarEntidadClave),
  urlHash: z.string().trim().min(1),
  url: z.string().trim().url("URL de cápsula inválida."),
  fuenteNombre: z.string().trim().min(1, "Falta el nombre de la fuente."),
  titulo: z
    .string()
    .trim()
    .min(1, "Falta el título.")
    .transform((v) => v.slice(0, 110)),
  queEs: z
    .string()
    .trim()
    .min(1, "Falta el campo queEs.")
    .transform((v) => v.slice(0, 240)),
  aplicacionComercial: z
    .string()
    .trim()
    .min(1, "Falta aplicacionComercial.")
    .transform((v) => v.slice(0, 240)),
  problemaQueResuelve: z.string().trim().default(""),
  cambioRespectoAnterior: z.string().trim().nullable().default(null),
  eje: z.enum(EJES_TEMATICOS_RADAR).default("Otros"),
  tags: z
    .array(z.string())
    .default([])
    .transform((arr) => normalizarTagsRadar(arr)),
  relevancia: z.number().int().min(1).max(10),
  esHerramienta: z.boolean().default(false),
  guardadaEnBanco: z.boolean().default(false),
  vista: z.boolean().default(false),
  enviadaAContenido: z.boolean().default(false),
  fechaPublicacion: fechaIsoSchema,
  fechaActualizacion: fechaIsoSchema,
  version: z.number().int().min(1).default(1),
});

export const crearRadarCapsulaSchema = z
  .object({
    id: z.string().trim().min(1).optional(),
    entidadClave: z
      .string()
      .trim()
      .min(1, "Falta entidadClave.")
      .transform(normalizarEntidadClave),
    urlHash: z.string().trim().min(1).optional(),
    url: z.string().trim().url("URL de cápsula inválida."),
    fuenteNombre: z.string().trim().min(1, "Falta el nombre de la fuente."),
    titulo: z
      .string()
      .trim()
      .min(1, "Falta el título.")
      .transform((v) => v.slice(0, 110)),
    queEs: z
      .string()
      .trim()
      .min(1, "Falta el campo queEs.")
      .transform((v) => v.slice(0, 240)),
    aplicacionComercial: z
      .string()
      .trim()
      .min(1, "Falta aplicacionComercial.")
      .transform((v) => v.slice(0, 240)),
    problemaQueResuelve: z.string().trim().default(""),
    cambioRespectoAnterior: z
      .string()
      .trim()
      .nullable()
      .optional()
      .default(null),
    eje: z.enum(EJES_TEMATICOS_RADAR).default("Otros"),
    tags: z
      .array(z.string())
      .default([])
      .transform((arr) => normalizarTagsRadar(arr)),
    relevancia: z.number().int().min(1).max(10),
    esHerramienta: z.boolean().default(false),
    guardadaEnBanco: z.boolean().default(false),
    vista: z.boolean().default(false),
    enviadaAContenido: z.boolean().default(false),
    fechaPublicacion: fechaIsoSchema.optional(),
    fechaActualizacion: fechaIsoSchema.optional(),
    version: z.number().int().min(1).default(1),
  })
  .transform((data) => ({
    ...data,
    urlHash: data.urlHash || generarUrlHash(data.url),
  }));

export type CrearRadarCapsulaInput = z.input<typeof crearRadarCapsulaSchema>;

export interface RadarFuente {
  id: string;
  nombre: string;
  tipo: TipoFuenteRadar;
  urlOQuery: string;
  ejeSugerido: EjeTematico;
  activa: boolean;
  ultimaSincronizacion: string | null;
}

export const radarFuenteSchema = z.object({
  id: z.string().trim().min(1),
  nombre: z.string().trim().min(1, "Falta el nombre de la fuente."),
  tipo: z.enum(TIPOS_FUENTE_RADAR),
  urlOQuery: z.string().trim().min(1, "Falta la URL o query de la fuente."),
  ejeSugerido: z.enum(EJES_TEMATICOS_RADAR),
  activa: z.boolean().default(true),
  ultimaSincronizacion: fechaIsoSchema.nullable().default(null),
});

export const crearRadarFuenteSchema = radarFuenteSchema.extend({
  id: z.string().trim().min(1).optional(),
  activa: z.boolean().default(true),
  ultimaSincronizacion: fechaIsoSchema.nullable().optional().default(null),
});

export type CrearRadarFuenteInput = z.input<typeof crearRadarFuenteSchema>;
