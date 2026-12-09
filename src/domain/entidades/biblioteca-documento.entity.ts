import { z } from "zod";

// ============================================================================
// Biblioteca / Base de Conocimiento (Manuales, Procedimientos y Bibliografía)
// - Almacena texto/Markdown 100% offline-first (Dexie + Supabase PostgreSQL).
// - Para PDFs y archivos pesados delega en enlaces de Google Drive/URL externa
//   con previsualización embebida (iframe /preview) sin inflar la BD.
// - Categorías dinámicas y extensibles + etiquetas normalizadas + enlaces entre
//   documentos (explícitos y [[Wiki-links]] con backlinks automáticos).
// ============================================================================

export const TIPOS_DOCUMENTO_BIBLIOTECA = ["manual", "bibliografia"] as const;
export type TipoDocumentoBiblioteca =
  (typeof TIPOS_DOCUMENTO_BIBLIOTECA)[number];

export const ETIQUETA_TIPO_DOCUMENTO: Record<TipoDocumentoBiblioteca, string> =
  {
    manual: "Manual / Procedimiento",
    bibliografia: "Bibliografía",
  };

export const FORMATOS_ORIGEN_BIBLIOTECA = [
  "markdown",
  "texto",
  "enlace_drive",
] as const;
export type FormatoOrigenBiblioteca =
  (typeof FORMATOS_ORIGEN_BIBLIOTECA)[number];

export const CATEGORIAS_BIBLIOTECA_DEFAULT = [
  "Comercial",
  "Desarrollo",
  "Negocio",
  "Planificación",
  "Entrenamiento",
  "Personal",
] as const;

export const CATEGORIA_ETIQUETA_BIBLIOTECA = "biblioteca_categoria";

export interface BibliotecaDocumento {
  id: string;
  titulo: string;
  tipo: TipoDocumentoBiblioteca;
  categoria: string;
  etiquetas: string[];
  contenido: string;
  nombreArchivoOriginal?: string;
  formatoOrigen: FormatoOrigenBiblioteca;
  /** Enlace externo (Google Drive PDF/Docs o URL web) para delegar binarios pesados. */
  urlExterna?: string;
  /** Autor o fuente de referencia (útil para bibliografía). */
  autorFuente?: string;
  /** Vínculos explícitos a otros documentos de la biblioteca. */
  documentosRelacionadosIds: string[];
  /** Vínculo opcional a un Área Personal o Procedimiento (SOP) ejecutable. */
  areaId?: string;
  procedimientoId?: string;
  fijado: boolean;
  creadoEn: number;
  actualizadoEn: number;
  eliminadoEn?: number;
}

// ============================================================================
// Normalización de texto, categorías y etiquetas
// ============================================================================

export function normalizarClaveTexto(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizarCategoriaBiblioteca(valor?: string): string {
  const limpia = (valor ?? "").replace(/\s+/g, " ").trim();
  return limpia || "Personal";
}

export function normalizarEtiquetasBiblioteca(etiquetas: string[]): string[] {
  const vistos = new Set<string>();
  const resultado: string[] = [];
  for (const raw of etiquetas) {
    const limpia = raw.trim().replace(/^#+/, "").replace(/\s+/g, " ").trim();
    if (!limpia) continue;
    const clave = normalizarClaveTexto(limpia);
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    resultado.push(limpia);
  }
  return resultado;
}

// ============================================================================
// Schemas Zod
// ============================================================================

const urlOpcionalSchema = z
  .string()
  .trim()
  .refine(
    (v) => v === "" || /^https?:\/\/.+/i.test(v),
    "La URL debe comenzar con http:// o https://"
  )
  .transform((v) => (v === "" ? undefined : v))
  .optional();

export const crearBibliotecaDocumentoSchema = z.object({
  titulo: z.string().trim().min(1, "El título es obligatorio."),
  tipo: z.enum(TIPOS_DOCUMENTO_BIBLIOTECA).default("manual"),
  categoria: z
    .string()
    .trim()
    .optional()
    .transform((v) => normalizarCategoriaBiblioteca(v)),
  etiquetas: z
    .array(z.string())
    .default([])
    .transform((arr) => normalizarEtiquetasBiblioteca(arr)),
  contenido: z.string().default(""),
  nombreArchivoOriginal: z.string().trim().optional(),
  formatoOrigen: z.enum(FORMATOS_ORIGEN_BIBLIOTECA).default("markdown"),
  urlExterna: urlOpcionalSchema,
  autorFuente: z.string().trim().optional(),
  documentosRelacionadosIds: z.array(z.string().trim().min(1)).default([]),
  areaId: z.string().trim().optional(),
  procedimientoId: z.string().trim().optional(),
  fijado: z.boolean().default(false),
});
export type CrearBibliotecaDocumentoInput = z.input<
  typeof crearBibliotecaDocumentoSchema
>;

export const actualizarBibliotecaDocumentoSchema = z.object({
  titulo: z
    .string()
    .trim()
    .min(1, "El título no puede quedar vacío.")
    .optional(),
  tipo: z.enum(TIPOS_DOCUMENTO_BIBLIOTECA).optional(),
  categoria: z
    .string()
    .trim()
    .transform((v) => normalizarCategoriaBiblioteca(v))
    .optional(),
  etiquetas: z
    .array(z.string())
    .transform((arr) => normalizarEtiquetasBiblioteca(arr))
    .optional(),
  contenido: z.string().optional(),
  nombreArchivoOriginal: z.string().trim().nullable().optional(),
  formatoOrigen: z.enum(FORMATOS_ORIGEN_BIBLIOTECA).optional(),
  urlExterna: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || /^https?:\/\/.+/i.test(v),
      "La URL debe comenzar con http:// o https://"
    )
    .nullable()
    .optional(),
  autorFuente: z.string().trim().nullable().optional(),
  documentosRelacionadosIds: z.array(z.string().trim().min(1)).optional(),
  areaId: z.string().trim().nullable().optional(),
  procedimientoId: z.string().trim().nullable().optional(),
  fijado: z.boolean().optional(),
});
export type ActualizarBibliotecaDocumentoInput = z.input<
  typeof actualizarBibliotecaDocumentoSchema
>;

// ============================================================================
// Google Drive / PDF Preview Helper (lectura embebida sin guardar PDFs en BD)
// ============================================================================

export interface InfoPreviewExterno {
  esEmbeddable: boolean;
  previewUrl?: string;
  proveedor?: "google_drive" | "google_docs" | "pdf_directo" | "externo";
  etiqueta: string;
}

export function extraerUrlPreviewDrive(url?: string): InfoPreviewExterno {
  if (!url?.trim()) {
    return { esEmbeddable: false, etiqueta: "Enlace" };
  }
  const limpia = url.trim();

  // https://drive.google.com/file/d/{FILE_ID}/view?...
  const matchDriveFile = limpia.match(
    /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i
  );
  if (matchDriveFile) {
    return {
      esEmbeddable: true,
      previewUrl: `https://drive.google.com/file/d/${matchDriveFile[1]}/preview`,
      proveedor: "google_drive",
      etiqueta: "Google Drive",
    };
  }

  // https://drive.google.com/open?id={FILE_ID} o /uc?id={FILE_ID}
  const matchDriveQuery = limpia.match(
    /drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i
  );
  if (matchDriveQuery) {
    return {
      esEmbeddable: true,
      previewUrl: `https://drive.google.com/file/d/${matchDriveQuery[1]}/preview`,
      proveedor: "google_drive",
      etiqueta: "Google Drive",
    };
  }

  // Google Docs / Sheets / Slides
  const matchGoogleDocs = limpia.match(
    /docs\.google\.com\/(document|spreadsheets|presentation)\/d\/([a-zA-Z0-9_-]+)/i
  );
  if (matchGoogleDocs) {
    const tipoDoc = matchGoogleDocs[1].toLowerCase();
    const idDoc = matchGoogleDocs[2];
    return {
      esEmbeddable: true,
      previewUrl: `https://docs.google.com/${tipoDoc}/d/${idDoc}/preview`,
      proveedor: "google_docs",
      etiqueta: "Google Docs",
    };
  }

  // Enlace directo a un PDF
  if (/\.pdf(?:$|\?|#)/i.test(limpia)) {
    return {
      esEmbeddable: true,
      previewUrl: limpia,
      proveedor: "pdf_directo",
      etiqueta: "PDF",
    };
  }

  return {
    esEmbeddable: false,
    proveedor: "externo",
    etiqueta: "Enlace externo",
  };
}

// ============================================================================
// Wiki-Links [[Documento]], TOC Markdown e Importador de archivos .md / .txt
// ============================================================================

/** Elimina bloques de código cercados (```) para no detectar falsos enlaces o títulos dentro de código. */
function quitarBloquesCodigo(markdown: string): string {
  return markdown.replace(/```[\s\S]*?```/g, "");
}

/** Extrae todos los títulos referenciados con sintaxis [[Título]] o [[Título|Alias]]. */
export function extraerWikiLinks(contenido: string): string[] {
  const sinCodigo = quitarBloquesCodigo(contenido);
  const encontrados = new Set<string>();
  const regex = /\[\[([^[\]|]+?)(?:\|[^[\]]+?)?\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(sinCodigo)) !== null) {
    const destino = match[1].trim();
    if (destino) encontrados.add(destino);
  }
  return Array.from(encontrados);
}

export interface EncabezadoMarkdown {
  nivel: 1 | 2 | 3 | 4;
  texto: string;
  slug: string;
}

export function slugEncabezado(texto: string): string {
  return normalizarClaveTexto(texto)
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-");
}

export function extraerEncabezadosMarkdown(
  contenido: string
): EncabezadoMarkdown[] {
  const lineas = contenido.replace(/\r\n/g, "\n").split("\n");
  const resultado: EncabezadoMarkdown[] = [];
  let enCodigo = false;
  const conteoSlug = new Map<string, number>();

  for (const linea of lineas) {
    if (linea.trim().startsWith("```")) {
      enCodigo = !enCodigo;
      continue;
    }
    if (enCodigo) continue;
    const match = linea.match(/^(#{1,4})\s+(.+?)\s*#*$/);
    if (!match) continue;
    const nivel = match[1].length as 1 | 2 | 3 | 4;
    const texto = match[2].trim();
    const base = slugEncabezado(texto) || "seccion";
    const rep = conteoSlug.get(base) ?? 0;
    conteoSlug.set(base, rep + 1);
    const slug = rep === 0 ? base : `${base}-${rep + 1}`;
    resultado.push({ nivel, texto, slug });
  }
  return resultado;
}

export interface ArchivoImportadoParseado {
  titulo: string;
  contenido: string;
  tipo?: TipoDocumentoBiblioteca;
  categoria?: string;
  etiquetas: string[];
  autorFuente?: string;
  urlExterna?: string;
  formatoOrigen: "markdown" | "texto";
  nombreArchivoOriginal: string;
}

/**
 * Parsea un archivo .md o .txt arrastrado desde la PC:
 * - Lee frontmatter YAML simple (title, tipo, categoria, tags, autor, url) si existe.
 * - Si no hay título en frontmatter, usa el primer `# H1` o el nombre del archivo.
 */
export function parsearArchivoImportado(
  nombreArchivo: string,
  textoCrudo: string
): ArchivoImportadoParseado {
  const normalizado = textoCrudo.replace(/\r\n/g, "\n");
  const esMd = /\.(md|markdown)$/i.test(nombreArchivo);
  let cuerpo = normalizado;
  let tituloFm: string | undefined;
  let tipoFm: TipoDocumentoBiblioteca | undefined;
  let categoriaFm: string | undefined;
  let autorFm: string | undefined;
  let urlFm: string | undefined;
  const tagsFm: string[] = [];

  const matchFm = normalizado.match(/^---\n([\s\S]*?)\n---\n?/);
  if (matchFm) {
    cuerpo = normalizado.slice(matchFm[0].length).trimStart();
    const lineasFm = matchFm[1].split("\n");
    for (const linea of lineasFm) {
      const m = linea.match(/^([a-zA-Z_]+)\s*:\s*(.*)$/);
      if (!m) continue;
      const clave = m[1].toLowerCase();
      const val = m[2].trim().replace(/^["']|["']$/g, "");
      if (!val) continue;
      if (clave === "title" || clave === "titulo") tituloFm = val;
      else if (clave === "categoria" || clave === "category") categoriaFm = val;
      else if (clave === "autor" || clave === "author" || clave === "fuente")
        autorFm = val;
      else if (clave === "url" || clave === "link" || clave === "drive")
        urlFm = val;
      else if (clave === "tipo" || clave === "type") {
        const t = normalizarClaveTexto(val);
        if (
          t.includes("biblio") ||
          t.includes("referencia") ||
          t.includes("libro")
        )
          tipoFm = "bibliografia";
        else if (
          t.includes("manual") ||
          t.includes("sop") ||
          t.includes("proc")
        )
          tipoFm = "manual";
      } else if (clave === "tags" || clave === "etiquetas") {
        const sinCorchetes = val.replace(/^\[|\]$/g, "");
        for (const t of sinCorchetes.split(",")) {
          const limpia = t.trim().replace(/^["']|["']$/g, "");
          if (limpia) tagsFm.push(limpia);
        }
      }
    }
  }

  // Buscar primer `# H1` si no hubo título en frontmatter
  let titulo = tituloFm;
  if (!titulo) {
    const matchH1 = cuerpo.match(/^#\s+(.+?)\s*$/m);
    if (matchH1) {
      titulo = matchH1[1].trim();
    }
  }
  if (!titulo) {
    titulo = nombreArchivo
      .replace(/\.(md|markdown|txt)$/i, "")
      .replace(/[_-]+/g, " ")
      .trim();
  }

  return {
    titulo: titulo || "Documento sin título",
    contenido: cuerpo,
    tipo: tipoFm,
    categoria: categoriaFm
      ? normalizarCategoriaBiblioteca(categoriaFm)
      : undefined,
    etiquetas: normalizarEtiquetasBiblioteca(tagsFm),
    autorFuente: autorFm,
    urlExterna: urlFm && /^https?:\/\/.+/i.test(urlFm) ? urlFm : undefined,
    formatoOrigen: esMd ? "markdown" : "texto",
    nombreArchivoOriginal: nombreArchivo,
  };
}

// ============================================================================
// Búsqueda Full-Text + Resolución de Enlaces y Backlinks
// ============================================================================

export interface FiltroBiblioteca {
  consulta?: string;
  tipo?: TipoDocumentoBiblioteca | "todos";
  categoria?: string | "todas";
  etiqueta?: string | null;
  soloFijados?: boolean;
}

export interface ResultadoBusquedaBiblioteca {
  documento: BibliotecaDocumento;
  extractoCoincidencia?: string;
}

export function buscarDocumentosBiblioteca(
  documentos: BibliotecaDocumento[],
  filtro: FiltroBiblioteca
): ResultadoBusquedaBiblioteca[] {
  const q = normalizarClaveTexto(filtro.consulta ?? "");
  const catFiltro =
    filtro.categoria && filtro.categoria !== "todas"
      ? normalizarClaveTexto(filtro.categoria)
      : null;
  const tagFiltro = filtro.etiqueta
    ? normalizarClaveTexto(filtro.etiqueta)
    : null;

  const filtrados: ResultadoBusquedaBiblioteca[] = [];

  for (const doc of documentos) {
    if (doc.eliminadoEn) continue;
    if (filtro.soloFijados && !doc.fijado) continue;
    if (filtro.tipo && filtro.tipo !== "todos" && doc.tipo !== filtro.tipo)
      continue;
    if (catFiltro && normalizarClaveTexto(doc.categoria) !== catFiltro)
      continue;
    if (
      tagFiltro &&
      !doc.etiquetas.some((t) => normalizarClaveTexto(t) === tagFiltro)
    ) {
      continue;
    }

    if (!q) {
      filtrados.push({ documento: doc });
      continue;
    }

    const tituloNorm = normalizarClaveTexto(doc.titulo);
    const catNorm = normalizarClaveTexto(doc.categoria);
    const autorNorm = normalizarClaveTexto(doc.autorFuente ?? "");
    const tagsNorm = doc.etiquetas.map(normalizarClaveTexto);
    const contenidoNorm = normalizarClaveTexto(doc.contenido);

    const coincideMeta =
      tituloNorm.includes(q) ||
      catNorm.includes(q) ||
      autorNorm.includes(q) ||
      tagsNorm.some((t) => t.includes(q));

    const idxContenido = contenidoNorm.indexOf(q);
    if (!coincideMeta && idxContenido === -1) continue;

    let extractoCoincidencia: string | undefined;
    if (idxContenido !== -1) {
      // Construir snippet legible desde el contenido original aproximando posición
      const textoPlano = doc.contenido.replace(/\s+/g, " ").trim();
      const inicio = Math.max(0, idxContenido - 35);
      const fin = Math.min(textoPlano.length, idxContenido + q.length + 65);
      extractoCoincidencia =
        (inicio > 0 ? "…" : "") +
        textoPlano.slice(inicio, fin).trim() +
        (fin < textoPlano.length ? "…" : "");
    }

    filtrados.push({ documento: doc, extractoCoincidencia });
  }

  // Fijados primero, luego más recientemente actualizados
  filtrados.sort((a, b) => {
    if (a.documento.fijado !== b.documento.fijado) {
      return a.documento.fijado ? -1 : 1;
    }
    return b.documento.actualizadoEn - a.documento.actualizadoEn;
  });

  return filtrados;
}

/** Resuelve un título de [[Wiki-link]] contra el catálogo de documentos activos. */
export function resolverDocumentoPorTitulo(
  tituloBuscado: string,
  documentos: BibliotecaDocumento[]
): BibliotecaDocumento | undefined {
  const clave = normalizarClaveTexto(tituloBuscado);
  if (!clave) return undefined;
  return documentos.find(
    (d) => !d.eliminadoEn && normalizarClaveTexto(d.titulo) === clave
  );
}

/**
 * Calcula todos los documentos que apuntan a `objetivo` (ya sea por vínculo
 * explícito `documentosRelacionadosIds` o mencionándolo con `[[Título]]`).
 */
export function calcularBacklinks(
  objetivo: BibliotecaDocumento,
  documentos: BibliotecaDocumento[]
): BibliotecaDocumento[] {
  const claveObjetivo = normalizarClaveTexto(objetivo.titulo);
  return documentos.filter((otro) => {
    if (otro.eliminadoEn || otro.id === objetivo.id) return false;
    if (otro.documentosRelacionadosIds.includes(objetivo.id)) return true;
    const links = extraerWikiLinks(otro.contenido);
    return links.some((l) => normalizarClaveTexto(l) === claveObjetivo);
  });
}
