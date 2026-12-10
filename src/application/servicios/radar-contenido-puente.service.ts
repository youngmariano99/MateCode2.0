import { db } from "../../offline/dexie/db";
import { QueueService } from "../../offline/services/queue.service";
import type {
  IdeaContenido,
  PersonaContenido,
  PilarContenido,
} from "../../domain/entidades/contenido.entity";
import type {
  EjeTematico,
  RadarCapsula,
} from "../../domain/entidades/radar.entity";

export const LIMITE_REGLAS_ALGORITMO_RADAR = 6;

export interface MapeoContenidoRadar {
  pilar: PilarContenido;
  persona: PersonaContenido;
}

/**
 * Mapeo determinístico Eje del Radar → Pilar y Buyer Persona de NODEXA-SOP-MKT-01.
 */
export const MAPA_EJE_A_CONTENIDO: Record<EjeTematico, MapeoContenidoRadar> = {
  "Normativa y ARCA": { pilar: "Tips", persona: "Dueño Consolidado" },
  "IA Comercios": { pilar: "Tips", persona: "Comerciante Desbordado" },
  Ciberseguridad: { pilar: "Tips", persona: "Dueño Consolidado" },
  "ERP y Benchmarking": { pilar: "Clips", persona: "Dueño Consolidado" },
  "Servicios PyME": { pilar: "Clips", persona: "Comerciante Desbordado" },
  "Dev, IDEs y Datos": { pilar: "Quips", persona: "Emprendedor de Trinchera" },
  "Algoritmo Redes": { pilar: "Quips", persona: "Emprendedor de Trinchera" },
  Otros: { pilar: "Quips", persona: "Emprendedor de Trinchera" },
};

/**
 * Filtra y ordena cápsulas del eje "Algoritmo Redes", priorizando las
 * guardadas en Banco y luego las más recientes. Respeta un límite estricto
 * máximo de 6 cápsulas para no inflar los prompts de Plan y Guiones.
 */
export function seleccionarReglasAlgoritmo(
  capsulas: RadarCapsula[],
  limite = LIMITE_REGLAS_ALGORITMO_RADAR
): RadarCapsula[] {
  const tope = Math.max(0, Math.min(limite, LIMITE_REGLAS_ALGORITMO_RADAR));
  if (tope === 0) return [];

  return capsulas
    .filter((c) => c.eje === "Algoritmo Redes")
    .slice()
    .sort((a, b) => {
      if (a.guardadaEnBanco !== b.guardadaEnBanco) {
        return a.guardadaEnBanco ? -1 : 1;
      }
      const cmpFecha = b.fechaActualizacion.localeCompare(a.fechaActualizacion);
      if (cmpFecha !== 0) return cmpFecha;
      return b.relevancia - a.relevancia;
    })
    .slice(0, tope);
}

function formatearFechaCorta(iso: string): string {
  const match = /^\d{4}-\d{2}-\d{2}/.exec(iso);
  return match ? match[0] : iso.slice(0, 10);
}

/**
 * Formatea las cápsulas seleccionadas de "Algoritmo Redes" en el bloque
 * exacto de reglas vigentes subordinadas a las 4 Leyes "Cero" del SOP.
 */
export function formatearReglasAlgoritmoRadar(
  capsulas: RadarCapsula[]
): string {
  const seleccionadas = seleccionarReglasAlgoritmo(capsulas);
  if (seleccionadas.length === 0) return "";

  const lineas = seleccionadas.map((c) => {
    const fecha = formatearFechaCorta(c.fechaActualizacion);
    const aplicacion = c.aplicacionComercial.trim() || c.queEs.trim();
    return `- ${c.titulo.trim()}: ${aplicacion} (Act: ${fecha})`;
  });

  return [
    "=== REGLAS VIGENTES DE FORMATO Y ALGORITMO (RADAR ACTUALIZADO) ===",
    "Aplicar estas pautas al diseñar ganchos, texto_pantalla, seo_audio y bucle,",
    'SIEMPRE subordinadas a las 4 Leyes "Cero" (sin emojis de colores, sin humo, sin urgencia falsa, sin tecnicismos):',
    ...lineas,
  ].join("\n");
}

/**
 * Lee desde Dexie hasta 6 cápsulas vigentes del eje "Algoritmo Redes".
 */
export async function obtenerReglasAlgoritmoRedes(
  limite = LIMITE_REGLAS_ALGORITMO_RADAR
): Promise<RadarCapsula[]> {
  const todas = await db.radar_capsula
    .where("eje")
    .equals("Algoritmo Redes")
    .toArray();
  return seleccionarReglasAlgoritmo(todas, limite);
}

export interface ProspectoIdeaDesdeRadar {
  pilar: PilarContenido;
  persona: PersonaContenido;
  texto: string;
  dolorSemana: string;
}

/**
 * Traduce una cápsula del Radar a una idea lista para el backlog de
 * ① Planificar, preservando el pilar y buyer persona sugeridos sin emojis.
 */
export function mapearCapsulaAIdeaContenido(
  capsula: RadarCapsula
): ProspectoIdeaDesdeRadar {
  const { pilar, persona } =
    MAPA_EJE_A_CONTENIDO[capsula.eje] ?? MAPA_EJE_A_CONTENIDO.Otros;
  const resumenAplicacion = capsula.aplicacionComercial.trim();
  const textoBase = resumenAplicacion
    ? `${capsula.titulo.trim()} — ${resumenAplicacion}`
    : capsula.titulo.trim();
  const texto = `[${pilar} · ${persona}] ${textoBase}`;
  const dolorSemana =
    capsula.problemaQueResuelve.trim() ||
    `${capsula.eje}: ${capsula.queEs.trim()}`;

  return {
    pilar,
    persona,
    texto,
    dolorSemana,
  };
}

export interface ResultadoEnviarCapsulaIdea {
  ok: boolean;
  yaEnviada?: boolean;
  ideaId?: string;
  pilar?: PilarContenido;
  persona?: PersonaContenido;
  error?: string;
}

function generarIdIdea(): string {
  return `idea_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
}

/**
 * Puente 2: Envía una cápsula del Radar al backlog de `idea_contenido`
 * (`estado: "Backlog"`, sin tocar el `CicloSemanal` activo) y marca
 * `enviadaAContenido: true` en `radar_capsula`, encolando ambas escrituras
 * en `QueueService`.
 */
export async function enviarCapsulaABacklogContenido(
  capsulaId: string
): Promise<ResultadoEnviarCapsulaIdea> {
  const capsula = await db.radar_capsula.get(capsulaId);
  if (!capsula) {
    return { ok: false, error: "No se encontró la cápsula en el Radar." };
  }

  const mapeo = mapearCapsulaAIdeaContenido(capsula);

  if (capsula.enviadaAContenido) {
    return {
      ok: true,
      yaEnviada: true,
      pilar: mapeo.pilar,
      persona: mapeo.persona,
    };
  }

  const ahora = Date.now();
  const ideaId = generarIdIdea();
  const nuevaIdea: IdeaContenido = {
    id: ideaId,
    texto: mapeo.texto,
    dolorSemana: mapeo.dolorSemana || undefined,
    estado: "Backlog",
    creadoEn: ahora,
  };

  await db.idea_contenido.add(nuevaIdea);
  await QueueService.encolar("idea_contenido", "crear", ideaId, {
    ...nuevaIdea,
  });

  await db.radar_capsula.update(capsula.id, { enviadaAContenido: true });
  await QueueService.encolar("radar_capsula", "editar", capsula.id, {
    id: capsula.id,
    enviadaAContenido: true,
  });

  return {
    ok: true,
    yaEnviada: false,
    ideaId,
    pilar: mapeo.pilar,
    persona: mapeo.persona,
  };
}
