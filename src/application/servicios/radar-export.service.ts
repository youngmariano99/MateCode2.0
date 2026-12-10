import {
  EJES_TEMATICOS_RADAR,
  type EjeTematico,
  type RadarCapsula,
} from "../../domain/entidades/radar.entity";

const MS_POR_DIA = 86_400_000;

export interface CapsulaComprimidaExport {
  entidadClave: string;
  titulo: string;
  eje: EjeTematico;
  relevancia: number;
  esHerramienta: boolean;
  queEs: string;
  aplicacionComercial: string;
  cambioRespectoAnterior: string | null;
  tags: string[];
  fuente: string;
  url: string;
  fechaActualizacion: string;
}

export function comprimirCapsulaParaExport(
  c: RadarCapsula
): CapsulaComprimidaExport {
  return {
    entidadClave: c.entidadClave,
    titulo: c.titulo,
    eje: c.eje,
    relevancia: c.relevancia,
    esHerramienta: c.esHerramienta,
    queEs: c.queEs,
    aplicacionComercial: c.aplicacionComercial,
    cambioRespectoAnterior: c.cambioRespectoAnterior,
    tags: c.tags,
    fuente: c.fuenteNombre,
    url: c.url,
    fechaActualizacion: c.fechaActualizacion.slice(0, 10),
  };
}

/**
 * Selecciona cápsulas de los últimos 7 días con relevancia >= 7 o guardadas en
 * el banco, ordenadas por relevancia DESC y fechaActualizacion DESC.
 */
export function filtrarCapsulasDigestSemanal(
  capsulas: RadarCapsula[],
  ahoraMs = Date.now()
): RadarCapsula[] {
  const corteMs = ahoraMs - 7 * MS_POR_DIA;
  return capsulas
    .filter((c) => {
      const ms = Date.parse(c.fechaActualizacion);
      if (Number.isNaN(ms) || ms < corteMs) return false;
      return c.relevancia >= 7 || c.guardadaEnBanco;
    })
    .sort((a, b) => {
      if (b.relevancia !== a.relevancia) return b.relevancia - a.relevancia;
      return b.fechaActualizacion.localeCompare(a.fechaActualizacion);
    });
}

function agruparPorEje(
  capsulas: RadarCapsula[]
): { eje: EjeTematico; items: RadarCapsula[] }[] {
  const mapa = new Map<EjeTematico, RadarCapsula[]>();
  for (const c of capsulas) {
    const lista = mapa.get(c.eje) ?? [];
    lista.push(c);
    mapa.set(c.eje, lista);
  }
  const grupos: { eje: EjeTematico; items: RadarCapsula[] }[] = [];
  for (const eje of EJES_TEMATICOS_RADAR) {
    const items = mapa.get(eje);
    if (items && items.length > 0) {
      grupos.push({ eje, items });
    }
  }
  return grupos;
}

/**
 * Genera el Digest Semanal en formato Markdown ejecutivo con enlaces a fuentes
 * primarias (0 tokens de IA).
 */
export function generarDigestSemanalMarkdown(
  capsulas: RadarCapsula[],
  ahoraMs = Date.now()
): string {
  const seleccionadas = filtrarCapsulasDigestSemanal(capsulas, ahoraMs);
  const fechaFin = new Date(ahoraMs).toISOString().slice(0, 10);
  const fechaInicio = new Date(ahoraMs - 7 * MS_POR_DIA)
    .toISOString()
    .slice(0, 10);
  const herramientas = seleccionadas.filter((c) => c.esHerramienta).length;
  const grupos = agruparPorEje(seleccionadas);

  const lineas: string[] = [
    `# Digest Semanal del Radar Técnico (${fechaInicio} a ${fechaFin})`,
    "",
    `- **Cápsulas incluidas:** ${seleccionadas.length}`,
    `- **Herramientas detectadas:** ${herramientas}`,
    `- **Ejes cubiertos:** ${grupos.length}`,
    "",
  ];

  if (seleccionadas.length === 0) {
    lineas.push(
      "No hubo novedades de alta relevancia (>= 7) ni cápsulas guardadas en los últimos 7 días."
    );
    return lineas.join("\n");
  }

  for (const grupo of grupos) {
    lineas.push(`## ${grupo.eje} (${grupo.items.length})`, "");
    for (const c of grupo.items) {
      const etiquetaHerramienta = c.esHerramienta ? " | Herramienta" : "";
      lineas.push(
        `### ${c.titulo} (${c.relevancia}/10${etiquetaHerramienta})`,
        `- **Qué es:** ${c.queEs}`,
        `- **Aplicación:** ${c.aplicacionComercial}`
      );
      if (c.version > 1 && c.cambioRespectoAnterior) {
        lineas.push(
          `- **Cambio (v${c.version}):** ${c.cambioRespectoAnterior}`
        );
      }
      if (c.tags.length > 0) {
        lineas.push(`- **Tags:** ${c.tags.join(", ")}`);
      }
      lineas.push(
        `- **Fuente:** [${c.fuenteNombre}](${c.url}) (${c.fechaActualizacion.slice(0, 10)})`,
        ""
      );
    }
  }

  return lineas.join("\n").trim() + "\n";
}

/**
 * Genera el Digest Semanal en JSON compacto optimizado para subir a NotebookLM,
 * Claude o ChatGPT (0 tokens).
 */
export function generarDigestSemanalJson(
  capsulas: RadarCapsula[],
  ahoraMs = Date.now()
): string {
  const seleccionadas = filtrarCapsulasDigestSemanal(capsulas, ahoraMs);
  const grupos = agruparPorEje(seleccionadas);

  const payload = {
    generadoEn: new Date(ahoraMs).toISOString(),
    ventanaDias: 7,
    total: seleccionadas.length,
    porEje: Object.fromEntries(
      grupos.map((g) => [g.eje, g.items.map(comprimirCapsulaParaExport)])
    ),
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Estima el consumo aproximado de tokens del contexto seleccionado + consulta.
 */
export function estimarTokensContextoRadar(
  capsulas: RadarCapsula[],
  consulta = ""
): number {
  if (capsulas.length === 0 && !consulta.trim()) return 0;
  const serializado = JSON.stringify(capsulas.map(comprimirCapsulaParaExport));
  const totalChars = serializado.length + consulta.trim().length + 450;
  return Math.max(1, Math.ceil(totalChars / 4));
}

/**
 * Construye el prompt completo con las cápsulas comprimidas y sus fuentes para
 * copiar al portapapeles y usar en cualquier IA externa (0 tokens).
 */
export function construirPromptInformeRadar(
  capsulas: RadarCapsula[],
  consulta: string
): { systemInstruction: string; prompt: string; promptCompletoCopiar: string } {
  const consultaLimpia =
    consulta.trim() ||
    "Sintetizá los hallazgos más accionables de estas cápsulas para desarrollo de software y servicios PyME.";

  const systemInstruction = [
    "Sos un consultor técnico y de negocio senior para un desarrollador full-stack y creador de software modular/ERP para PyMEs y comercios en Argentina (Nodexa / MateCode).",
    "Reglas estrictas:",
    "1. Basate ÚNICAMENTE en las cápsulas entregadas en el contexto. No inventes datos, cifras ni fuentes que no estén en el lote.",
    "2. Citá las fuentes relevantes usando enlaces Markdown exactos `[Nombre de fuente](url)` tomados del contexto.",
    "3. Cero emojis de colores y cero humo comercial. Escribí en español rioplatense profesional y directo.",
    "4. Estructurá la respuesta en Markdown limpio con: Resumen Ejecutivo, Hallazgos Aplicables, Recomendaciones / Plan de Acción y Fuentes Citadas.",
  ].join("\n");

  const contextoJson = JSON.stringify(
    capsulas.map(comprimirCapsulaParaExport),
    null,
    2
  );

  const prompt = [
    "<consulta_del_usuario>",
    consultaLimpia,
    "</consulta_del_usuario>",
    "",
    `<contexto_radar total="${capsulas.length}">`,
    contextoJson,
    "</contexto_radar>",
  ].join("\n");

  const promptCompletoCopiar = [
    "<instrucciones>",
    systemInstruction,
    "</instrucciones>",
    "",
    prompt,
  ].join("\n");

  return { systemInstruction, prompt, promptCompletoCopiar };
}

/** Descarga un archivo de texto (.md / .json) directamente en el navegador. */
export function descargarArchivoTexto(
  contenido: string,
  nombreArchivo: string,
  mimeType: string
): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([contenido], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombreArchivo;
  enlace.click();
  URL.revokeObjectURL(url);
}
