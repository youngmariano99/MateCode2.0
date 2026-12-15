import { z } from "zod";
import { lunesDeLaSemana, sumarDias } from "./personal.entity";
import type { Actividad } from "./actividad.entity";
import type {
  EstructuraSeries,
  EstructuraTiempo,
  PlantillaRutina,
} from "./rutina.entity";
import type { RegistroActividad } from "./registro-actividad.entity";

// ============================================================================
// Progresión por Niveles (Estilo RPG / Videojuego) — Tabla desacoplada (B2).
// Desacopla la progresión (Niveles 0, 1, 2, 3...) de las fechas del calendario:
// cada frente (Entregable, Rutina o Bloque de Entrenamiento) define su escalera
// de niveles con días de semana y carga. Al cerrar cada semana se evalúa el %
// real cumplido (incluyendo parciales) frente a múltiples umbrales configurables
// y el usuario decide si subir, mantener, bajar o activar Semana de Descarga
// (Nivel 0), pudiendo además adaptar la semana a los días disponibles reales.
// ============================================================================

export const ENTIDADES_PROGRESION_NIVELES = [
  "entregable",
  "rutina",
  "bloque_entrenamiento",
] as const;
export type EntidadProgresionNiveles =
  (typeof ENTIDADES_PROGRESION_NIVELES)[number];

export const PARAMETROS_EVALUACION_NIVEL = [
  "cumplimiento_ponderado",
  "actividades_completadas",
  "cumplimiento_minimos",
  "sesiones_completadas",
  "series_efectivas",
  "volumen_carga",
] as const;
export type ParametroEvaluacionNivel =
  (typeof PARAMETROS_EVALUACION_NIVEL)[number];

export const ETIQUETA_PARAMETRO_EVALUACION: Record<
  ParametroEvaluacionNivel,
  string
> = {
  cumplimiento_ponderado: "% Ponderado real (incluye parciales)",
  actividades_completadas: "Actividades completadas al 100%",
  cumplimiento_minimos: "Cumplimiento de mínimos diarios",
  sesiones_completadas: "Sesiones de entrenamiento realizadas",
  series_efectivas: "Series efectivas realizadas vs. plan",
  volumen_carga: "Volumen total (reps / kg / tiempo)",
};

export const ACCIONES_TRANSICION_NIVEL = [
  "subir",
  "mantener",
  "bajar",
  "descarga",
] as const;
export type AccionTransicionNivel = (typeof ACCIONES_TRANSICION_NIVEL)[number];

export interface BandaEvaluacion {
  nombre: string;
  porcentajeMinimo: number; // 0..100
  color: "emerald" | "sky" | "amber" | "red";
  accionSugerida: AccionTransicionNivel;
}

export interface ReglasTransicionNivel {
  /** % mínimo para sugerir/habilitar sin advertencia el paso al siguiente nivel (ej. 80). */
  umbralSubir: number;
  /** % mínimo para mantener el nivel actual (ej. 60). */
  umbralMantener: number;
  /** Por debajo de este %, se sugiere bajar un nivel o hacer semana de descarga (ej. 40). */
  umbralBajar: number;
  /** Cuántas semanas consecutivas cumpliendo umbralSubir se recomiendan antes de subir (default 1). */
  semanasParaSubir: number;
  /** Bandas múltiples personalizadas para evaluar el % semanal (ordenadas descendente por porcentajeMinimo). */
  bandas?: BandaEvaluacion[];
  /** Parámetros que se tienen en cuenta para calcular el % semanal. */
  parametrosEvaluacion: ParametroEvaluacionNivel[];
}

export const PRESETS_REGLAS_NIVEL: Record<
  "estandar" | "exigente" | "flexible" | "rpg_4_rangos",
  { label: string; reglas: ReglasTransicionNivel }
> = {
  estandar: {
    label: "Estándar (80% subir · 60% mantener · <40% bajar)",
    reglas: {
      umbralSubir: 80,
      umbralMantener: 60,
      umbralBajar: 40,
      semanasParaSubir: 1,
      bandas: [
        {
          nombre: "Nivel Dominado",
          porcentajeMinimo: 80,
          color: "emerald",
          accionSugerida: "subir",
        },
        {
          nombre: "Zona Estable",
          porcentajeMinimo: 60,
          color: "sky",
          accionSugerida: "mantener",
        },
        {
          nombre: "Zona Ajustada",
          porcentajeMinimo: 40,
          color: "amber",
          accionSugerida: "mantener",
        },
        {
          nombre: "Sobrecarga / Descarga",
          porcentajeMinimo: 0,
          color: "red",
          accionSugerida: "bajar",
        },
      ],
      parametrosEvaluacion: ["cumplimiento_ponderado"],
    },
  },
  exigente: {
    label: "Exigente (85% x 2 sem · 70% mantener · <50% bajar)",
    reglas: {
      umbralSubir: 85,
      umbralMantener: 70,
      umbralBajar: 50,
      semanasParaSubir: 2,
      bandas: [
        {
          nombre: "Maestría",
          porcentajeMinimo: 85,
          color: "emerald",
          accionSugerida: "subir",
        },
        {
          nombre: "Consolidando",
          porcentajeMinimo: 70,
          color: "sky",
          accionSugerida: "mantener",
        },
        {
          nombre: "En riesgo",
          porcentajeMinimo: 50,
          color: "amber",
          accionSugerida: "mantener",
        },
        {
          nombre: "Bajar carga",
          porcentajeMinimo: 0,
          color: "red",
          accionSugerida: "bajar",
        },
      ],
      parametrosEvaluacion: ["cumplimiento_ponderado"],
    },
  },
  flexible: {
    label: "Flexible / Hábito inicial (70% subir · 50% mantener · <30% bajar)",
    reglas: {
      umbralSubir: 70,
      umbralMantener: 50,
      umbralBajar: 30,
      semanasParaSubir: 1,
      bandas: [
        {
          nombre: "Listo para avanzar",
          porcentajeMinimo: 70,
          color: "emerald",
          accionSugerida: "subir",
        },
        {
          nombre: "Sosteniendo hábito",
          porcentajeMinimo: 50,
          color: "sky",
          accionSugerida: "mantener",
        },
        {
          nombre: "Semana floja",
          porcentajeMinimo: 30,
          color: "amber",
          accionSugerida: "mantener",
        },
        {
          nombre: "Activar Descarga",
          porcentajeMinimo: 0,
          color: "red",
          accionSugerida: "descarga",
        },
      ],
      parametrosEvaluacion: ["cumplimiento_ponderado", "cumplimiento_minimos"],
    },
  },
  rpg_4_rangos: {
    label:
      "Videojuego 4 Rangos (95% Diamante · 80% Oro · 60% Plata · <60% Bronce)",
    reglas: {
      umbralSubir: 80,
      umbralMantener: 60,
      umbralBajar: 40,
      semanasParaSubir: 1,
      bandas: [
        {
          nombre: "Diamante",
          porcentajeMinimo: 95,
          color: "emerald",
          accionSugerida: "subir",
        },
        {
          nombre: "Oro",
          porcentajeMinimo: 80,
          color: "emerald",
          accionSugerida: "subir",
        },
        {
          nombre: "Plata",
          porcentajeMinimo: 60,
          color: "sky",
          accionSugerida: "mantener",
        },
        {
          nombre: "Bronce",
          porcentajeMinimo: 40,
          color: "amber",
          accionSugerida: "mantener",
        },
        {
          nombre: "Descarga / Recalibrar",
          porcentajeMinimo: 0,
          color: "red",
          accionSugerida: "bajar",
        },
      ],
      parametrosEvaluacion: ["cumplimiento_ponderado"],
    },
  },
};

export interface OverrideEjercicioNivel {
  ejercicioId?: string;
  nombreEjercicio?: string;
  series?: number;
  reps?: number;
  pesoKg?: number;
  nivel?: number;
  tiempoSeg?: number;
  distanciaM?: number;
  descansoSeg?: number;
}

export interface RutinaEnNivelBloque {
  plantillaId?: string;
  nombreRutina?: string;
  diasSemana: number[]; // 0=domingo..6=sábado
  nivelRutinaSugerido?: number;
}

export interface DefinicionNivel {
  /** 0 = Descarga / Modo Piso, 1 = Base, 2 = Ritmo, 3 = Tracción... */
  nivel: number;
  titulo: string;
  descripcion?: string;
  esDescarga?: boolean;
  // ---- Campos para entidadTipo === "entregable" (Planificación Personal) ----
  /** 0=domingo..6=sábado */
  diasSemana?: number[];
  cantidadPorDia?: number;
  cantidadMinimaDia?: number;
  unidad?: string;
  tipoActividad?: "enfoque" | "mantenimiento";
  // ---- Campos para entidadTipo === "rutina" (Entrenamiento) ----
  ejercicios?: OverrideEjercicioNivel[];
  numeroRondas?: number;
  tiempoTrabajoSeg?: number;
  tiempoDescansoSeg?: number;
  factorDescarga?: number; // ej. 0.65 para calcular automáticamente sobre nivel base
  // ---- Campos para entidadTipo === "bloque_entrenamiento" (Entrenamiento) ----
  rutinas?: RutinaEnNivelBloque[];
}

export interface ConfigSemanaActiva {
  /** Lunes de la semana calendario (YYYY-MM-DD). */
  lunesSemana: string;
  /** Día real desde el que el usuario arrancó esta semana (ej. miércoles). */
  diaInicioReal: string;
  /** Día de cierre de la ventana elegida (por defecto domingo de esa semana). */
  diaFinReal: string;
  /** Cantidad de días disponibles configurados para esta semana (1..7). */
  diasDisponibles: number;
  /** Nivel activado para esta semana. */
  nivelElegido: number;
  esDescarga: boolean;
  /** Fechas exactas (YYYY-MM-DD) activadas dentro de la ventana. */
  diasActivos: string[];
  /** Meta semanal proporcional calculada sobre los diasActivos reales. */
  metaProporcional: number;
}

export interface RegistroCambioNivel {
  semanaInicio: string;
  diaInicioReal: string;
  diasDisponibles: number;
  nivelEjecutado: number;
  porcentajeLogrado: number;
  decision: AccionTransicionNivel | "manual";
  nivelSiguiente: number;
  forzadoSinCumplir?: boolean;
  notas?: string;
  registradoEn: number;
}

export interface ProgresionNiveles {
  id: string;
  entidadTipo: EntidadProgresionNiveles;
  entidadId: string;
  nombre: string;
  nivelActual: number;
  rachaSemanasNivelActual: number;
  niveles: DefinicionNivel[];
  reglas: ReglasTransicionNivel;
  semanaActiva?: ConfigSemanaActiva;
  historial: RegistroCambioNivel[];
  activo: boolean;
  creadoEn: number;
  actualizadoEn: number;
}

// ============================================================================
// Schemas Zod (validación manual + import JSON IA)
// ============================================================================

export const bandaEvaluacionSchema = z.object({
  nombre: z.string().trim().min(1),
  porcentajeMinimo: z.number().min(0).max(100),
  color: z.enum(["emerald", "sky", "amber", "red"]).default("sky"),
  accionSugerida: z.enum(ACCIONES_TRANSICION_NIVEL).default("mantener"),
});

export const reglasTransicionNivelSchema = z.object({
  umbralSubir: z.number().min(1).max(100).default(80),
  umbralMantener: z.number().min(0).max(100).default(60),
  umbralBajar: z.number().min(0).max(100).default(40),
  semanasParaSubir: z.number().int().min(1).max(12).default(1),
  bandas: z.array(bandaEvaluacionSchema).optional(),
  parametrosEvaluacion: z
    .array(z.enum(PARAMETROS_EVALUACION_NIVEL))
    .min(1)
    .default(["cumplimiento_ponderado"]),
});

export const overrideEjercicioNivelSchema = z.object({
  ejercicioId: z.string().optional(),
  nombreEjercicio: z.string().optional(),
  series: z.number().int().positive().optional(),
  reps: z.number().positive().optional(),
  pesoKg: z.number().min(0).optional(),
  nivel: z.number().int().min(0).optional(),
  tiempoSeg: z.number().positive().optional(),
  distanciaM: z.number().positive().optional(),
  descansoSeg: z.number().min(0).optional(),
});

export const rutinaEnNivelBloqueSchema = z.object({
  plantillaId: z.string().optional(),
  nombreRutina: z.string().optional(),
  diasSemana: z.array(z.number().int().min(0).max(6)).min(1),
  nivelRutinaSugerido: z.number().int().min(0).optional(),
});

export const definicionNivelSchema = z.object({
  nivel: z.number().int().min(0),
  titulo: z.string().trim().min(1, "Cada nivel necesita un título."),
  descripcion: z.string().trim().optional(),
  esDescarga: z.boolean().optional(),
  diasSemana: z.array(z.number().int().min(0).max(6)).optional(),
  cantidadPorDia: z.number().positive().optional(),
  cantidadMinimaDia: z.number().min(0).optional(),
  unidad: z.string().trim().optional(),
  tipoActividad: z.enum(["enfoque", "mantenimiento"]).optional(),
  ejercicios: z.array(overrideEjercicioNivelSchema).optional(),
  numeroRondas: z.number().int().positive().optional(),
  tiempoTrabajoSeg: z.number().positive().optional(),
  tiempoDescansoSeg: z.number().min(0).optional(),
  factorDescarga: z.number().positive().max(1).optional(),
  rutinas: z.array(rutinaEnNivelBloqueSchema).optional(),
});

export const crearProgresionNivelesSchema = z.object({
  entidadTipo: z.enum(ENTIDADES_PROGRESION_NIVELES),
  entidadId: z.string().min(1),
  nombre: z.string().trim().min(1),
  nivelActual: z.number().int().min(0).default(1),
  niveles: z.array(definicionNivelSchema).min(1, "Definí al menos un nivel."),
  reglas: reglasTransicionNivelSchema.optional(),
});
export type CrearProgresionNivelesInput = z.input<
  typeof crearProgresionNivelesSchema
>;

// ============================================================================
// Motor puro de cálculo — 0 acceso a DB, 100% testeable
// ============================================================================

/**
 * Calcula la fracción real de cumplimiento de una Actividad (0 a 1).
 * Respeta avances parciales tanto cuantificables (`progresoActual / cantidadObjetivo`)
 * como tareas sin cantidad numérica (`porcentajeParcial`).
 */
export function calcularFraccionActividad(
  a: Pick<
    Actividad,
    "estado" | "cantidadObjetivo" | "progresoActual" | "porcentajeParcial"
  >
): number {
  if (a.estado === "descartada") return 0;
  if (a.cantidadObjetivo && a.cantidadObjetivo > 0) {
    if (a.estado === "completada" && (a.progresoActual ?? 0) === 0) {
      return 1;
    }
    const hecho = Math.max(0, a.progresoActual ?? 0);
    return Math.min(1, hecho / a.cantidadObjetivo);
  }
  if (a.estado === "completada") return 1;
  if (a.porcentajeParcial !== undefined && a.porcentajeParcial > 0) {
    return Math.min(1, a.porcentajeParcial / 100);
  }
  return 0;
}

/** ¿Esta actividad cumplió al menos su mínimo aceptable? */
export function cumplioMinimoActividad(
  a: Pick<
    Actividad,
    | "estado"
    | "cantidadObjetivo"
    | "cantidadMinima"
    | "progresoActual"
    | "porcentajeParcial"
  >
): boolean {
  if (a.estado === "completada") return true;
  if (a.cantidadMinima !== undefined && a.cantidadMinima > 0) {
    return (a.progresoActual ?? 0) >= a.cantidadMinima;
  }
  return calcularFraccionActividad(a) >= 0.7;
}

export interface ResumenCumplimientoPonderado {
  totalActividades: number;
  completadas100: number;
  parciales: number;
  sinAvance: number;
  cumplieronMinimo: number;
  /** 0..100 ponderado por el avance real de cada actividad (incluye parciales). */
  porcentajePonderado: number;
  /** 0..100 solo contando completadas al 100%. */
  porcentajeCompletadas: number;
  /** 0..100 contando las que llegaron al mínimo aceptable. */
  porcentajeMinimos: number;
  totalMetaUnidades: number;
  totalHechoUnidades: number;
}

export function calcularCumplimientoSemanalPonderado(
  actividades: Pick<
    Actividad,
    | "estado"
    | "tipo"
    | "cantidadObjetivo"
    | "cantidadMinima"
    | "progresoActual"
    | "porcentajeParcial"
  >[]
): ResumenCumplimientoPonderado {
  const evaluables = actividades.filter(
    (a) => a.tipo !== "backlog" && a.estado !== "descartada"
  );
  const total = evaluables.length;
  if (total === 0) {
    return {
      totalActividades: 0,
      completadas100: 0,
      parciales: 0,
      sinAvance: 0,
      cumplieronMinimo: 0,
      porcentajePonderado: 0,
      porcentajeCompletadas: 0,
      porcentajeMinimos: 0,
      totalMetaUnidades: 0,
      totalHechoUnidades: 0,
    };
  }

  let sumaFracciones = 0;
  let completadas100 = 0;
  let parciales = 0;
  let sinAvance = 0;
  let cumplieronMinimo = 0;
  let totalMetaUnidades = 0;
  let totalHechoUnidades = 0;

  for (const a of evaluables) {
    const f = calcularFraccionActividad(a);
    sumaFracciones += f;
    if (f >= 1) completadas100++;
    else if (f > 0) parciales++;
    else sinAvance++;

    if (cumplioMinimoActividad(a)) cumplieronMinimo++;

    if (a.cantidadObjetivo && a.cantidadObjetivo > 0) {
      totalMetaUnidades += a.cantidadObjetivo;
      totalHechoUnidades +=
        a.estado === "completada" && (a.progresoActual ?? 0) === 0
          ? a.cantidadObjetivo
          : Math.min(a.cantidadObjetivo, Math.max(0, a.progresoActual ?? 0));
    }
  }

  return {
    totalActividades: total,
    completadas100,
    parciales,
    sinAvance,
    cumplieronMinimo,
    porcentajePonderado: Math.round((sumaFracciones / total) * 100),
    porcentajeCompletadas: Math.round((completadas100 / total) * 100),
    porcentajeMinimos: Math.round((cumplieronMinimo / total) * 100),
    totalMetaUnidades,
    totalHechoUnidades,
  };
}

/** Día de la semana ISO/JS (0=domingo..6=sábado) a partir de YYYY-MM-DD. */
export function diaSemanaDeISO(fechaISO: string): number {
  const [a, m, d] = fechaISO.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
}

export interface ResultadoSemanaAdaptada {
  lunesSemana: string;
  diaInicioReal: string;
  diaFinReal: string;
  diasDisponibles: number;
  diasActivos: string[];
  /** Cantidad total proporcional adaptada a los días activos reales. */
  metaProporcional: number;
}

/**
 * Calcula los días reales a generar para una semana flexible.
 * Ej: si el nivel es Lun-Vie [1,2,3,4,5] con 2/día, y el usuario arranca el
 * Miércoles (5 días disponibles: Mié..Dom), filtra los días del nivel que caen
 * dentro de esa ventana [Mié, Jue, Vie] (o, si el usuario eligió una ventana
 * donde no cae ninguno de los días del patrón, asigna los primeros días de la
 * ventana hasta cubrir proporcionalmente el ratio del nivel).
 */
export function calcularSemanaAdaptada(params: {
  diasSemanaNivel: number[];
  diaInicioReal: string;
  /** Cantidad de días que dura esta semana adaptada (1..7). Por defecto hasta el domingo de la semana de diaInicioReal. */
  diasDisponibles?: number;
  cantidadPorDia?: number;
  /** Si true y la ventana tiene menos días coincidentes que los que cabrían proporcionalmente, reubica días dentro de la ventana. */
  reubicarSiNoCoincide?: boolean;
}): ResultadoSemanaAdaptada {
  const {
    diasSemanaNivel,
    diaInicioReal,
    cantidadPorDia = 1,
    reubicarSiNoCoincide = true,
  } = params;

  const lunes = lunesDeLaSemana(diaInicioReal);
  const domingo = sumarDias(lunes, 6);

  // Calcular cuántos días quedan desde diaInicioReal hasta domingo inclusive
  const [a1, m1, d1] = diaInicioReal.split("-").map(Number);
  const [a2, m2, d2] = domingo.split("-").map(Number);
  const diasHastaDomingo =
    Math.round(
      (Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86_400_000
    ) + 1;

  const diasDisponibles = Math.max(
    1,
    Math.min(7, params.diasDisponibles ?? diasHastaDomingo)
  );
  const diaFinReal = sumarDias(diaInicioReal, diasDisponibles - 1);

  const ventana: string[] = Array.from({ length: diasDisponibles }, (_, i) =>
    sumarDias(diaInicioReal, i)
  );

  const patronSet = new Set(
    diasSemanaNivel.length > 0 ? diasSemanaNivel : [1, 2, 3, 4, 5]
  );

  let diasActivos = ventana.filter((d) => patronSet.has(diaSemanaDeISO(d)));

  // Si la ventana quedó sin ningún día del patrón (ej. patrón Lun-Mié y arrancó Jueves)
  // y reubicarSiNoCoincide está activo, asignamos proporcionalmente dentro de la ventana.
  if (diasActivos.length === 0 && reubicarSiNoCoincide && ventana.length > 0) {
    const proporcion = Math.max(
      1,
      Math.round((patronSet.size / 7) * ventana.length)
    );
    diasActivos = ventana.slice(0, Math.min(proporcion, ventana.length));
  }

  return {
    lunesSemana: lunes,
    diaInicioReal,
    diaFinReal,
    diasDisponibles,
    diasActivos,
    metaProporcional:
      Math.round(diasActivos.length * cantidadPorDia * 100) / 100,
  };
}

export interface EvaluacionTransicionNivel {
  porcentajeSemanal: number;
  bandaAlcanzada: BandaEvaluacion;
  accionRecomendada: AccionTransicionNivel;
  nivelActual: number;
  nivelRecomendado: number;
  siguienteNivelDisponible?: DefinicionNivel;
  nivelAnteriorDisponible?: DefinicionNivel;
  nivelDescargaDisponible?: DefinicionNivel;
  /** true si cumplió % + racha requerida para subir sin advertencia. */
  cumpleCondicionSubir: boolean;
  /** Nunca bloquea: si el usuario elige subir igual, mostramos este aviso claro. */
  advertenciaAlSubir?: string;
  mensajeDiagnostico: string;
}

export function ordenarNiveles(niveles: DefinicionNivel[]): DefinicionNivel[] {
  return [...niveles].sort((a, b) => a.nivel - b.nivel);
}

/**
 * Evalúa el % logrado en la semana frente a las reglas/bandas configuradas
 * y devuelve la recomendación + aviso no bloqueante si se intenta subir sin cumplir.
 */
export function evaluarTransicionNivel(
  progresion: Pick<
    ProgresionNiveles,
    "nivelActual" | "rachaSemanasNivelActual" | "niveles" | "reglas"
  >,
  porcentajeSemanal: number
): EvaluacionTransicionNivel {
  const pct = Math.max(0, Math.min(100, Math.round(porcentajeSemanal)));
  const ordenados = ordenarNiveles(progresion.niveles);
  const { reglas, nivelActual, rachaSemanasNivelActual } = progresion;

  const bandas: BandaEvaluacion[] =
    reglas.bandas && reglas.bandas.length > 0
      ? [...reglas.bandas].sort(
          (a, b) => b.porcentajeMinimo - a.porcentajeMinimo
        )
      : [
          {
            nombre: "Nivel Dominado",
            porcentajeMinimo: reglas.umbralSubir,
            color: "emerald",
            accionSugerida: "subir",
          },
          {
            nombre: "Zona Estable",
            porcentajeMinimo: reglas.umbralMantener,
            color: "sky",
            accionSugerida: "mantener",
          },
          {
            nombre: "Zona Ajustada",
            porcentajeMinimo: reglas.umbralBajar,
            color: "amber",
            accionSugerida: "mantener",
          },
          {
            nombre: "Debajo del piso",
            porcentajeMinimo: 0,
            color: "red",
            accionSugerida: "bajar",
          },
        ];

  const bandaAlcanzada =
    bandas.find((b) => pct >= b.porcentajeMinimo) ?? bandas[bandas.length - 1];

  const siguienteNivelDisponible = ordenados.find(
    (n) => n.nivel > nivelActual && !n.esDescarga
  );
  const nivelAnteriorDisponible = [...ordenados]
    .reverse()
    .find((n) => n.nivel < nivelActual && n.nivel > 0 && !n.esDescarga);
  const nivelDescargaDisponible = ordenados.find(
    (n) => n.nivel === 0 || n.esDescarga
  );

  const semanasReq = Math.max(1, reglas.semanasParaSubir || 1);
  const cumplioPctSubir = pct >= reglas.umbralSubir;
  const rachaProyectada = cumplioPctSubir ? rachaSemanasNivelActual + 1 : 0;
  const cumpleCondicionSubir =
    Boolean(siguienteNivelDisponible) &&
    cumplioPctSubir &&
    rachaProyectada >= semanasReq;

  let accionRecomendada: AccionTransicionNivel = bandaAlcanzada.accionSugerida;
  let nivelRecomendado = nivelActual;

  if (accionRecomendada === "subir") {
    if (cumpleCondicionSubir && siguienteNivelDisponible) {
      nivelRecomendado = siguienteNivelDisponible.nivel;
    } else if (siguienteNivelDisponible && cumplioPctSubir) {
      accionRecomendada = "mantener";
      nivelRecomendado = nivelActual;
    } else {
      accionRecomendada = "mantener";
      nivelRecomendado = nivelActual;
    }
  } else if (accionRecomendada === "bajar") {
    if (nivelAnteriorDisponible) {
      nivelRecomendado = nivelAnteriorDisponible.nivel;
    } else if (nivelDescargaDisponible) {
      accionRecomendada = "descarga";
      nivelRecomendado = nivelDescargaDisponible.nivel;
    } else {
      accionRecomendada = "mantener";
      nivelRecomendado = nivelActual;
    }
  } else if (accionRecomendada === "descarga") {
    nivelRecomendado = nivelDescargaDisponible?.nivel ?? 0;
  }

  let advertenciaAlSubir: string | undefined;
  if (siguienteNivelDisponible && !cumpleCondicionSubir) {
    if (!cumplioPctSubir) {
      advertenciaAlSubir = `Cumpliste ${pct}% y el umbral para subir a Nivel ${siguienteNivelDisponible.nivel} es ${reglas.umbralSubir}%. Te recomendamos mantener el Nivel ${nivelActual} (o bajar) antes de subir la exigencia, pero podés avanzar igual si decidís hacerlo.`;
    } else {
      advertenciaAlSubir = `Cumpliste ${pct}%, pero llevás ${rachaProyectada}/${semanasReq} semanas consecutivas requeridas en Nivel ${nivelActual}. Lo ideal es consolidar una semana más, aunque podés subir igual si lo preferís.`;
    }
  }

  let mensajeDiagnostico = "";
  if (cumpleCondicionSubir && siguienteNivelDisponible) {
    mensajeDiagnostico = `¡Desbloqueaste Nivel ${siguienteNivelDisponible.nivel} (${siguienteNivelDisponible.titulo})! Cumpliste ${pct}% (${rachaProyectada}/${semanasReq} sem).`;
  } else if (cumplioPctSubir && !siguienteNivelDisponible) {
    mensajeDiagnostico = `¡Nivel máximo dominado al ${pct}%! Podés mantenerlo o agregar un nivel nuevo a tu escalera.`;
  } else if (pct >= reglas.umbralMantener) {
    mensajeDiagnostico = `Cumpliste ${pct}% (${bandaAlcanzada.nombre}). Recomendado: mantener Nivel ${nivelActual} para consolidar.`;
  } else if (pct >= reglas.umbralBajar) {
    mensajeDiagnostico = `Cumpliste ${pct}% (${bandaAlcanzada.nombre}). Semana exigente: mantené Nivel ${nivelActual} o activá Descarga si la próxima viene pesada.`;
  } else {
    mensajeDiagnostico = `Cumpliste ${pct}% (debajo del piso de ${reglas.umbralBajar}%). Recomendado: bajar a Nivel ${nivelRecomendado} o hacer una Semana de Descarga.`;
  }

  return {
    porcentajeSemanal: pct,
    bandaAlcanzada,
    accionRecomendada,
    nivelActual,
    nivelRecomendado,
    siguienteNivelDisponible,
    nivelAnteriorDisponible,
    nivelDescargaDisponible,
    cumpleCondicionSubir,
    advertenciaAlSubir,
    mensajeDiagnostico,
  };
}

/** Genera automáticamente un Nivel 0 (Descarga) al `factor` (default 60%) a partir de un nivel base. */
export function generarNivelDescargaAutomatico(
  nivelBase: DefinicionNivel,
  entidadTipo: EntidadProgresionNiveles,
  factor = 0.6
): DefinicionNivel {
  if (entidadTipo === "entregable") {
    const diasBase = nivelBase.diasSemana ?? [1, 2, 3, 4, 5];
    const cantDias = Math.max(1, Math.round(diasBase.length * factor));
    const diasDescarga = diasBase.slice(0, cantDias);
    const cantDia = nivelBase.cantidadPorDia
      ? Math.max(1, Math.round(nivelBase.cantidadPorDia * factor))
      : undefined;
    return {
      nivel: 0,
      titulo: "Descarga (Modo Piso)",
      descripcion:
        "Semana liviana para sostener la cadena sin sobrecarga cuando hay poco tiempo o energía.",
      esDescarga: true,
      diasSemana: diasDescarga,
      cantidadPorDia: cantDia,
      cantidadMinimaDia: cantDia
        ? Math.max(1, Math.floor(cantDia * 0.7))
        : undefined,
      unidad: nivelBase.unidad,
      tipoActividad: "mantenimiento",
    };
  }

  if (entidadTipo === "rutina") {
    return {
      nivel: 0,
      titulo: "Descarga (Volumen reducido)",
      descripcion: `Versión de descarga al ${Math.round(factor * 100)}% del volumen/carga base.`,
      esDescarga: true,
      factorDescarga: factor,
      ejercicios: nivelBase.ejercicios?.map((ej) => ({
        ...ej,
        series: ej.series
          ? Math.max(1, Math.round(ej.series * factor))
          : undefined,
        reps: ej.reps ? Math.max(1, Math.round(ej.reps * 0.85)) : undefined,
        pesoKg: ej.pesoKg
          ? Math.max(0, Math.round(ej.pesoKg * 0.8 * 2) / 2)
          : undefined,
      })),
      numeroRondas: nivelBase.numeroRondas
        ? Math.max(1, Math.round(nivelBase.numeroRondas * factor))
        : undefined,
      tiempoTrabajoSeg: nivelBase.tiempoTrabajoSeg,
      tiempoDescansoSeg: nivelBase.tiempoDescansoSeg,
    };
  }

  // bloque_entrenamiento
  const rutinasBase = nivelBase.rutinas ?? [];
  const cantRutinas = Math.max(1, Math.round(rutinasBase.length * factor));
  return {
    nivel: 0,
    titulo: "Semana de Descarga",
    descripcion:
      "Menor frecuencia y rutinas en Nivel 0 (Descarga) para recuperar.",
    esDescarga: true,
    factorDescarga: factor,
    rutinas: rutinasBase.slice(0, cantRutinas).map((r) => ({
      ...r,
      diasSemana: r.diasSemana.slice(
        0,
        Math.max(1, Math.round(r.diasSemana.length * factor))
      ),
      nivelRutinaSugerido: 0,
    })),
  };
}

/** Clona el último nivel con un incremento inteligente para facilitar el alta manual en 1 clic. */
export function generarSiguienteNivelClonado(
  ultimoNivel: DefinicionNivel,
  entidadTipo: EntidadProgresionNiveles
): DefinicionNivel {
  const nextNum = Math.max(1, ultimoNivel.nivel + 1);
  if (entidadTipo === "entregable") {
    const nuevaCant = ultimoNivel.cantidadPorDia
      ? ultimoNivel.cantidadPorDia + 1
      : undefined;
    return {
      ...ultimoNivel,
      nivel: nextNum,
      titulo: `Nivel ${nextNum}`,
      esDescarga: false,
      cantidadPorDia: nuevaCant,
      cantidadMinimaDia: nuevaCant
        ? Math.max(1, Math.round(nuevaCant * 0.7))
        : undefined,
    };
  }
  if (entidadTipo === "rutina") {
    return {
      ...ultimoNivel,
      nivel: nextNum,
      titulo: `Nivel ${nextNum}`,
      esDescarga: false,
      factorDescarga: undefined,
      ejercicios: ultimoNivel.ejercicios?.map((ej) => ({
        ...ej,
        reps: ej.reps ? ej.reps + 1 : undefined,
      })),
      numeroRondas: ultimoNivel.numeroRondas
        ? ultimoNivel.numeroRondas + 1
        : undefined,
    };
  }
  return {
    ...ultimoNivel,
    nivel: nextNum,
    titulo: `Nivel ${nextNum}`,
    esDescarga: false,
    factorDescarga: undefined,
    rutinas: ultimoNivel.rutinas?.map((r) => ({
      ...r,
      nivelRutinaSugerido: (r.nivelRutinaSugerido ?? 1) + 1,
    })),
  };
}

/**
 * Aplica los valores de un nivel específico de `ProgresionNiveles` (entidadTipo="rutina")
 * sobre la estructura base de una `PlantillaRutina`. Útil en `EjecucionSesion`
 * cuando el usuario cambia de nivel en vivo el día que entrena.
 */
export function aplicarNivelARutina(
  plantilla: Pick<PlantillaRutina, "tipoEstructura" | "estructura">,
  nivelDef: DefinicionNivel,
  nombrePorEjercicioId?: Map<string, string>
): EstructuraSeries | EstructuraTiempo {
  if (plantilla.tipoEstructura === "tiempo") {
    const base = plantilla.estructura as EstructuraTiempo;
    const factor = nivelDef.esDescarga ? (nivelDef.factorDescarga ?? 0.65) : 1;
    return {
      ...base,
      numeroRondas:
        nivelDef.numeroRondas ??
        (base.numeroRondas
          ? Math.max(1, Math.round(base.numeroRondas * factor))
          : undefined),
      tiempoTrabajoSeg: nivelDef.tiempoTrabajoSeg ?? base.tiempoTrabajoSeg,
      tiempoDescansoSeg: nivelDef.tiempoDescansoSeg ?? base.tiempoDescansoSeg,
    };
  }

  const base = plantilla.estructura as EstructuraSeries;
  const overrides = nivelDef.ejercicios ?? [];
  const factor = nivelDef.esDescarga ? (nivelDef.factorDescarga ?? 0.65) : 1;

  return {
    bloques: base.bloques.map((bloque) => {
      const nombreEj = nombrePorEjercicioId
        ?.get(bloque.ejercicioId)
        ?.toLowerCase()
        .trim();
      const ov = overrides.find(
        (o) =>
          (o.ejercicioId && o.ejercicioId === bloque.ejercicioId) ||
          (o.nombreEjercicio &&
            nombreEj &&
            o.nombreEjercicio.toLowerCase().trim() === nombreEj)
      );

      if (ov) {
        const cantSeries = ov.series ?? bloque.sets.length;
        const setTemplate = bloque.sets[0] ?? {};
        const sets = Array.from(
          { length: Math.max(1, cantSeries) },
          (_, idx) => {
            const orig = bloque.sets[idx] ?? setTemplate;
            return {
              ...orig,
              reps: ov.reps ?? orig.reps,
              pesoKg: ov.pesoKg ?? orig.pesoKg,
              tiempoSeg: ov.tiempoSeg ?? orig.tiempoSeg,
              distanciaM: ov.distanciaM ?? orig.distanciaM,
            };
          }
        );
        return {
          ...bloque,
          sets,
          nivel: ov.nivel ?? bloque.nivel,
          descansoSeg: ov.descansoSeg ?? bloque.descansoSeg,
        };
      }

      if (nivelDef.esDescarga && factor < 1) {
        const cantSeries = Math.max(1, Math.round(bloque.sets.length * factor));
        return {
          ...bloque,
          sets: bloque.sets.slice(0, cantSeries).map((s) => ({
            ...s,
            pesoKg:
              s.pesoKg !== undefined
                ? Math.max(0, Math.round(s.pesoKg * 0.85 * 2) / 2)
                : undefined,
          })),
        };
      }

      return bloque;
    }),
  };
}

/**
 * Calcula el % de cumplimiento semanal de entrenamiento según los parámetros
 * configurados por el usuario en `reglas.parametrosEvaluacion`.
 */
export function calcularCumplimientoEntrenamientoSemanal(params: {
  sesionesPlanificadas: number;
  registrosSemana: RegistroActividad[];
  parametros: ParametroEvaluacionNivel[];
}): {
  porcentajeFinal: number;
  desglose: Partial<Record<ParametroEvaluacionNivel, number>>;
} {
  const { sesionesPlanificadas, registrosSemana, parametros } = params;
  // Las sesiones marcadas como "noRealizada" nunca suman al % de cumplimiento
  const realizadas = registrosSemana.filter((r) => !r.noRealizada);
  const desglose: Partial<Record<ParametroEvaluacionNivel, number>> = {};

  // 1. Sesiones completadas
  const pctSesiones =
    sesionesPlanificadas > 0
      ? Math.min(
          100,
          Math.round((realizadas.length / sesionesPlanificadas) * 100)
        )
      : realizadas.length > 0
        ? 100
        : 0;
  desglose.sesiones_completadas = pctSesiones;

  // 2. Series efectivas vs planificado
  let seriesPlan = 0;
  let seriesHechas = 0;
  let volPlan = 0;
  let volHecho = 0;

  for (const reg of realizadas) {
    const plan = reg.planificado ?? reg.resultados;
    for (const p of plan) {
      seriesPlan += p.sets.length;
      for (const s of p.sets) {
        volPlan +=
          (s.reps ?? s.tiempoSeg ?? s.distanciaM ?? 1) *
          (s.pesoKg && s.pesoKg > 0 ? s.pesoKg : 1);
      }
    }
    for (const r of reg.resultados) {
      seriesHechas += r.sets.length;
      for (const s of r.sets) {
        volHecho +=
          (s.reps ?? s.tiempoSeg ?? s.distanciaM ?? 1) *
          (s.pesoKg && s.pesoKg > 0 ? s.pesoKg : 1);
      }
    }
  }

  // Ponderar series/volumen también por la asistencia a sesiones si faltaron sesiones
  const factorAsistencia =
    sesionesPlanificadas > 0
      ? Math.min(1, realizadas.length / sesionesPlanificadas)
      : 1;

  const pctSeries =
    seriesPlan > 0
      ? Math.min(
          100,
          Math.round((seriesHechas / seriesPlan) * 100 * factorAsistencia)
        )
      : pctSesiones;
  desglose.series_efectivas = pctSeries;

  const pctVolumen =
    volPlan > 0
      ? Math.min(100, Math.round((volHecho / volPlan) * 100 * factorAsistencia))
      : pctSesiones;
  desglose.volumen_carga = pctVolumen;

  desglose.cumplimiento_ponderado = Math.round(
    pctSesiones * 0.5 + pctSeries * 0.5
  );
  desglose.cumplimiento_minimos = pctSeries >= 70 ? 100 : pctSeries;

  const activos =
    parametros.length > 0
      ? parametros
      : (["sesiones_completadas"] as ParametroEvaluacionNivel[]);
  const valores = activos
    .map((p) => desglose[p])
    .filter((v): v is number => v !== undefined);
  const porcentajeFinal =
    valores.length > 0
      ? Math.round(valores.reduce((a, b) => a + b, 0) / valores.length)
      : pctSesiones;

  return { porcentajeFinal, desglose };
}
