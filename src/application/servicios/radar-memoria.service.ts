import { db } from "../../offline/dexie/db";
import { QueueService } from "../../offline/services/queue.service";
import {
  crearRadarCapsulaSchema,
  crearRadarFuenteSchema,
  normalizarTagsRadar,
  normalizarTextoBusquedaRadar,
  type CrearRadarCapsulaInput,
  type CrearRadarFuenteInput,
  type EjeTematico,
  type RadarCapsula,
  type RadarFuente,
} from "../../domain/entidades/radar.entity";
import { RADAR_FUENTES_SEED } from "../../domain/entidades/radar-fuentes.seed";

const MS_POR_DIA = 86_400_000;
const DIAS_PODA_VISTAS = 30;
const DIAS_PODA_BAJA_RELEVANCIA = 7;

function generarUuid(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `rad_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export interface ResultadoUpsertCapsula {
  capsula: RadarCapsula;
  accion: "creada" | "actualizada";
}

export interface ResultadoPodaRadar {
  eliminadas: number;
  idsEliminados: string[];
}

export interface FiltrosBusquedaBanco {
  soloHerramientas?: boolean;
  soloGuardadas?: boolean;
  eje?: EjeTematico | "Todos";
  /** Cantidad de días hacia atrás sobre fechaActualizacion (ej. 7, 30, 365). Omitir o null para todo el historial. */
  rangoDias?: number | null;
  ahoraMs?: number;
}

/**
 * Inicializa el catálogo de fuentes gratuitas/open-source en Dexie de forma
 * idempotente (solo inserta si `radar_fuente` está vacía) y encola en
 * QueueService para sincronizar con Supabase.
 */
export async function inicializarFuentesRadarSiVacia(): Promise<number> {
  const existentes = await db.radar_fuente.count();
  if (existentes > 0) return 0;

  await db.radar_fuente.bulkPut(RADAR_FUENTES_SEED);
  for (const fuente of RADAR_FUENTES_SEED) {
    await QueueService.encolar("radar_fuente", "crear", fuente.id, {
      ...fuente,
    });
  }
  return RADAR_FUENTES_SEED.length;
}

/**
 * Upsert con compresión de Memoria Viva por `entidadClave`:
 * - Si ya existe una cápsula con el mismo `entidadClave`, sobrescribe sus
 *   campos técnicos con la versión nueva, incrementa `version + 1`, setea
 *   `vista: false` para que vuelva a aparecer como novedad actualizada y
 *   preserva `guardadaEnBanco` si ya era `true`.
 * - Si no existe, crea un registro nuevo con `version: 1`.
 */
export async function upsertCapsulaPorEntidad(
  input: CrearRadarCapsulaInput
): Promise<ResultadoUpsertCapsula> {
  const parsed = crearRadarCapsulaSchema.parse(input);
  const ahoraIso = new Date().toISOString();

  const existente = await db.radar_capsula
    .where("entidadClave")
    .equals(parsed.entidadClave)
    .first();

  if (existente) {
    const actualizada: RadarCapsula = {
      id: existente.id,
      entidadClave: parsed.entidadClave,
      urlHash: parsed.urlHash,
      url: parsed.url,
      fuenteNombre: parsed.fuenteNombre,
      titulo: parsed.titulo,
      queEs: parsed.queEs,
      aplicacionComercial: parsed.aplicacionComercial,
      problemaQueResuelve: parsed.problemaQueResuelve,
      cambioRespectoAnterior: parsed.cambioRespectoAnterior ?? null,
      eje: parsed.eje,
      tags: parsed.tags,
      relevancia: parsed.relevancia,
      esHerramienta: parsed.esHerramienta,
      // Preserva el guardado en banco si ya estaba protegida
      guardadaEnBanco: existente.guardadaEnBanco || parsed.guardadaEnBanco,
      // Vuelve a aparecer como no vista al actualizarse la entidad
      vista: false,
      enviadaAContenido:
        existente.enviadaAContenido || parsed.enviadaAContenido,
      fechaPublicacion: parsed.fechaPublicacion ?? existente.fechaPublicacion,
      fechaActualizacion: parsed.fechaActualizacion ?? ahoraIso,
      version: existente.version + 1,
    };

    await db.radar_capsula.put(actualizada);
    await QueueService.encolar("radar_capsula", "editar", actualizada.id, {
      ...actualizada,
    });
    return { capsula: actualizada, accion: "actualizada" };
  }

  const nueva: RadarCapsula = {
    id: parsed.id ?? generarUuid(),
    entidadClave: parsed.entidadClave,
    urlHash: parsed.urlHash,
    url: parsed.url,
    fuenteNombre: parsed.fuenteNombre,
    titulo: parsed.titulo,
    queEs: parsed.queEs,
    aplicacionComercial: parsed.aplicacionComercial,
    problemaQueResuelve: parsed.problemaQueResuelve,
    cambioRespectoAnterior: parsed.cambioRespectoAnterior ?? null,
    eje: parsed.eje,
    tags: parsed.tags,
    relevancia: parsed.relevancia,
    esHerramienta: parsed.esHerramienta,
    guardadaEnBanco: parsed.guardadaEnBanco,
    vista: parsed.vista,
    enviadaAContenido: parsed.enviadaAContenido,
    fechaPublicacion: parsed.fechaPublicacion ?? ahoraIso,
    fechaActualizacion: parsed.fechaActualizacion ?? ahoraIso,
    version: parsed.version,
  };

  await db.radar_capsula.add(nueva);
  await QueueService.encolar("radar_capsula", "crear", nueva.id, { ...nueva });
  return { capsula: nueva, accion: "creada" };
}

/**
 * Procesa secuencialmente un lote de cápsulas para asegurar compresión
 * determinística si dos ítems del mismo lote comparten `entidadClave`.
 */
export async function upsertLoteCapsulas(
  inputs: CrearRadarCapsulaInput[]
): Promise<{
  creadas: RadarCapsula[];
  actualizadas: RadarCapsula[];
}> {
  const creadas: RadarCapsula[] = [];
  const actualizadas: RadarCapsula[] = [];

  for (const item of inputs) {
    const res = await upsertCapsulaPorEntidad(item);
    if (res.accion === "creada") creadas.push(res.capsula);
    else actualizadas.push(res.capsula);
  }

  return { creadas, actualizadas };
}

/**
 * Poda automática anti-saturación de IndexedDB y Supabase:
 * - Protege SIEMPRE las cápsulas con `guardadaEnBanco === true`.
 * - Elimina `guardadaEnBanco === false && vista === true` con más de 30 días
 *   desde `fechaActualizacion`.
 * - Elimina `guardadaEnBanco === false && relevancia < 7` con más de 7 días
 *   desde `fechaActualizacion`.
 */
export async function podarCapsulasObsoletas(
  ahoraMs = Date.now()
): Promise<ResultadoPodaRadar> {
  const todas = await db.radar_capsula.toArray();
  const limiteVistasMs = ahoraMs - DIAS_PODA_VISTAS * MS_POR_DIA;
  const limiteBajaRelMs = ahoraMs - DIAS_PODA_BAJA_RELEVANCIA * MS_POR_DIA;

  const idsAEliminar: string[] = [];

  for (const cap of todas) {
    if (cap.guardadaEnBanco) continue;
    const actMs = Date.parse(cap.fechaActualizacion);
    if (Number.isNaN(actMs)) continue;

    const esVistaObsoleta = cap.vista && actMs < limiteVistasMs;
    const esBajaRelevanciaObsoleta =
      cap.relevancia < 7 && actMs < limiteBajaRelMs;

    if (esVistaObsoleta || esBajaRelevanciaObsoleta) {
      idsAEliminar.push(cap.id);
    }
  }

  if (idsAEliminar.length === 0) {
    return { eliminadas: 0, idsEliminados: [] };
  }

  await db.radar_capsula.bulkDelete(idsAEliminar);
  for (const id of idsAEliminar) {
    await QueueService.encolar("radar_capsula", "eliminar", id, { id });
  }

  return {
    eliminadas: idsAEliminar.length,
    idsEliminados: idsAEliminar,
  };
}

/**
 * Devuelve los `urlHash` de las cápsulas actualizadas en los últimos `dias`
 * días (default 45) para deduplicación previa al consumo de IA.
 */
export async function obtenerUrlsConocidas(
  dias = 45,
  ahoraMs = Date.now()
): Promise<string[]> {
  const corteIso = new Date(ahoraMs - dias * MS_POR_DIA).toISOString();
  const recientes = await db.radar_capsula
    .where("fechaActualizacion")
    .aboveOrEqual(corteIso)
    .toArray();

  const unicos = new Set<string>();
  for (const cap of recientes) {
    if (cap.urlHash) unicos.add(cap.urlHash);
  }
  return Array.from(unicos);
}

/**
 * Devuelve hasta `limite` (default 80) `entidadClave` vigentes ordenadas por
 * actualización más reciente para fomentar la compresión/reemplazo en la IA.
 */
export async function obtenerEntidadesExistentes(
  limite = 80
): Promise<string[]> {
  const ordenadas = await db.radar_capsula
    .orderBy("fechaActualizacion")
    .reverse()
    .toArray();

  const vistas = new Set<string>();
  for (const cap of ordenadas) {
    if (!cap.entidadClave) continue;
    vistas.add(cap.entidadClave);
    if (vistas.size >= limite) break;
  }
  return Array.from(vistas);
}

/**
 * Búsqueda 100% local en Dexie (0 tokens de IA) sobre `problemaQueResuelve`,
 * `titulo`, `queEs`, `aplicacionComercial`, `tags` y `entidadClave`.
 */
export async function buscarEnBancoLocal(
  query: string,
  filtros: FiltrosBusquedaBanco = {}
): Promise<RadarCapsula[]> {
  const {
    soloHerramientas = false,
    soloGuardadas = false,
    eje = "Todos",
    rangoDias = null,
    ahoraMs = Date.now(),
  } = filtros;

  const corteMs =
    rangoDias !== null && rangoDias > 0
      ? ahoraMs - rangoDias * MS_POR_DIA
      : null;

  const tokens = normalizarTextoBusquedaRadar(query)
    .split(" ")
    .filter((t) => t.length > 0);

  const todas = await db.radar_capsula.toArray();
  const candidatas: { capsula: RadarCapsula; puntaje: number }[] = [];

  for (const cap of todas) {
    if (soloHerramientas && !cap.esHerramienta) continue;
    if (soloGuardadas && !cap.guardadaEnBanco) continue;
    if (eje !== "Todos" && cap.eje !== eje) continue;
    if (corteMs !== null) {
      const actMs = Date.parse(cap.fechaActualizacion);
      if (Number.isNaN(actMs) || actMs < corteMs) continue;
    }

    if (tokens.length === 0) {
      candidatas.push({ capsula: cap, puntaje: cap.relevancia });
      continue;
    }

    const textoProblema = normalizarTextoBusquedaRadar(cap.problemaQueResuelve);
    const textoTitulo = normalizarTextoBusquedaRadar(cap.titulo);
    const textoQueEs = normalizarTextoBusquedaRadar(cap.queEs);
    const textoAplicacion = normalizarTextoBusquedaRadar(
      cap.aplicacionComercial
    );
    const textoTags = normalizarTextoBusquedaRadar(cap.tags.join(" "));
    const textoEntidad = normalizarTextoBusquedaRadar(cap.entidadClave);
    const textoCombinado = `${textoProblema} ${textoTitulo} ${textoQueEs} ${textoAplicacion} ${textoTags} ${textoEntidad}`;

    const coincidenTodos = tokens.every((tk) => textoCombinado.includes(tk));
    if (!coincidenTodos) continue;

    // Ponderación simple para priorizar coincidencias en problemaQueResuelve y título
    let puntaje = cap.relevancia;
    for (const tk of tokens) {
      if (textoProblema.includes(tk)) puntaje += 4;
      if (textoTitulo.includes(tk)) puntaje += 3;
      if (textoTags.includes(tk) || textoEntidad.includes(tk)) puntaje += 2;
    }
    candidatas.push({ capsula: cap, puntaje });
  }

  candidatas.sort((a, b) => {
    if (b.puntaje !== a.puntaje) return b.puntaje - a.puntaje;
    return b.capsula.fechaActualizacion.localeCompare(
      a.capsula.fechaActualizacion
    );
  });

  return candidatas.map((c) => c.capsula);
}

/**
 * Helpers básicos sobre `radar_fuente` con soporte QueueService.
 */
export async function obtenerFuentesActivas(): Promise<RadarFuente[]> {
  await inicializarFuentesRadarSiVacia();
  const todas = await db.radar_fuente.toArray();
  return todas.filter((f) => f.activa);
}

export async function crearFuenteRadar(
  input: CrearRadarFuenteInput
): Promise<RadarFuente> {
  const parsed = crearRadarFuenteSchema.parse(input);
  const nueva: RadarFuente = {
    id: parsed.id ?? `rf_${generarUuid()}`,
    nombre: parsed.nombre,
    tipo: parsed.tipo,
    urlOQuery: parsed.urlOQuery,
    ejeSugerido: parsed.ejeSugerido,
    activa: parsed.activa,
    ultimaSincronizacion: parsed.ultimaSincronizacion ?? null,
  };
  await db.radar_fuente.put(nueva);
  await QueueService.encolar("radar_fuente", "crear", nueva.id, { ...nueva });
  return nueva;
}

export async function marcarCapsulaVista(
  id: string,
  vista: boolean
): Promise<RadarCapsula | undefined> {
  const actual = await db.radar_capsula.get(id);
  if (!actual) return undefined;
  const actualizada: RadarCapsula = { ...actual, vista };
  await db.radar_capsula.put(actualizada);
  await QueueService.encolar("radar_capsula", "editar", id, {
    id,
    vista,
  });
  return actualizada;
}

export async function alternarGuardadaEnBanco(
  id: string
): Promise<RadarCapsula | undefined> {
  const actual = await db.radar_capsula.get(id);
  if (!actual) return undefined;
  const guardadaEnBanco = !actual.guardadaEnBanco;
  const actualizada: RadarCapsula = { ...actual, guardadaEnBanco };
  await db.radar_capsula.put(actualizada);
  await QueueService.encolar("radar_capsula", "editar", id, {
    id,
    guardadaEnBanco,
  });
  return actualizada;
}

export async function actualizarTagsCapsula(
  id: string,
  tags: string[]
): Promise<RadarCapsula | undefined> {
  const actual = await db.radar_capsula.get(id);
  if (!actual) return undefined;
  const tagsLimpios = normalizarTagsRadar(tags);
  const actualizada: RadarCapsula = { ...actual, tags: tagsLimpios };
  await db.radar_capsula.put(actualizada);
  await QueueService.encolar("radar_capsula", "editar", id, {
    id,
    tags: tagsLimpios,
  });
  return actualizada;
}

export async function alternarFuenteActiva(
  id: string
): Promise<RadarFuente | undefined> {
  const actual = await db.radar_fuente.get(id);
  if (!actual) return undefined;
  const activa = !actual.activa;
  const actualizada: RadarFuente = { ...actual, activa };
  await db.radar_fuente.put(actualizada);
  await QueueService.encolar("radar_fuente", "editar", id, {
    id,
    activa,
  });
  return actualizada;
}

export async function eliminarFuenteRadar(id: string): Promise<void> {
  await db.radar_fuente.delete(id);
  await QueueService.encolar("radar_fuente", "eliminar", id, { id });
}

export async function registrarSincronizacionFuentes(
  fuenteIds: string[],
  fechaIso = new Date().toISOString()
): Promise<void> {
  for (const id of fuenteIds) {
    const actual = await db.radar_fuente.get(id);
    if (!actual) continue;
    await db.radar_fuente.update(id, { ultimaSincronizacion: fechaIso });
    await QueueService.encolar("radar_fuente", "editar", id, {
      id,
      ultimaSincronizacion: fechaIso,
    });
  }
}

export interface ResultadoSyncRadar {
  creadas: number;
  actualizadas: number;
  podadas: number;
  sinNovedades: boolean;
  modoUsado: "ia" | "ahorro" | "ninguno";
  aviso?: string;
  sincronizadoEn: string;
}

const STORAGE_ULTIMA_SYNC_KEY = "matecode_radar_ultima_sync";
const DOCE_HORAS_MS = 12 * 3600 * 1000;

export function obtenerUltimaSyncRadar(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(STORAGE_ULTIMA_SYNC_KEY);
}

export function necesitaAutoSyncRadar(ahoraMs = Date.now()): boolean {
  const ultima = obtenerUltimaSyncRadar();
  if (!ultima) return true;
  const ms = Date.parse(ultima);
  if (Number.isNaN(ms)) return true;
  return ahoraMs - ms > DOCE_HORAS_MS;
}

/**
 * Orquesta una sincronización completa del Radar contra POST /api/noticias:
 * 1. Garantiza seed de fuentes.
 * 2. Recopila fuentesActivas, urlsConocidas (45 días) y entidadesExistentes (80).
 * 3. Llama a POST /api/noticias.
 * 4. Comprime resultados en Dexie (upsertLoteCapsulas) y poda obsoletas.
 * 5. Persiste timestamp de última sincronización.
 */
export async function sincronizarRadarDesdeServidor(opciones?: {
  soloModoAhorro?: boolean;
  forzarRefresh?: boolean;
}): Promise<ResultadoSyncRadar> {
  await inicializarFuentesRadarSiVacia();
  const [fuentesActivas, urlsConocidas, entidadesExistentes] =
    await Promise.all([
      obtenerFuentesActivas(),
      obtenerUrlsConocidas(45),
      obtenerEntidadesExistentes(80),
    ]);

  const res = await fetch("/api/noticias", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fuentesActivas,
      urlsConocidas,
      entidadesExistentes,
      soloModoAhorro: Boolean(opciones?.soloModoAhorro),
      forzarRefresh: Boolean(opciones?.forzarRefresh),
    }),
  });

  const data = (await res.json()) as {
    success?: boolean;
    error?: string;
    capsulas?: CrearRadarCapsulaInput[];
    sinNovedades?: boolean;
    modoUsado?: "ia" | "ahorro" | "ninguno";
    aviso?: string;
  };

  if (!res.ok || !data.success) {
    throw new Error(data.error || `Error de sincronización (${res.status})`);
  }

  const capsulasRecibidas = Array.isArray(data.capsulas) ? data.capsulas : [];
  const { creadas, actualizadas } =
    capsulasRecibidas.length > 0
      ? await upsertLoteCapsulas(capsulasRecibidas)
      : { creadas: [], actualizadas: [] };

  const poda = await podarCapsulasObsoletas();
  const sincronizadoEn = new Date().toISOString();

  await registrarSincronizacionFuentes(
    fuentesActivas.map((f) => f.id),
    sincronizadoEn
  );

  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_ULTIMA_SYNC_KEY, sincronizadoEn);
  }

  return {
    creadas: creadas.length,
    actualizadas: actualizadas.length,
    podadas: poda.eliminadas,
    sinNovedades:
      Boolean(data.sinNovedades) &&
      creadas.length === 0 &&
      actualizadas.length === 0,
    modoUsado: data.modoUsado ?? "ninguno",
    aviso: data.aviso,
    sincronizadoEn,
  };
}
