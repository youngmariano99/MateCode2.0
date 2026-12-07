import { z } from "zod";
import { extraerJson } from "../entidades/contacto-frio-ia.entity";
import {
  definicionNivelSchema,
  reglasTransicionNivelSchema,
  type DefinicionNivel,
  type ReglasTransicionNivel,
} from "../entidades/progresion-niveles.entity";

// ============================================================================
// Prompts modulares para el Sistema de Progresión por Niveles (Estilo RPG).
// Diseñados por pieza (1 entregable, 1 rutina o 1 bloque a la vez) para que la
// IA devuelva JSONs chicos, precisos y nunca cortados.
// ============================================================================

const REGLAS_NIVELES_COMUNES = `<sistema_de_niveles_matecode>
MateCode 2.0 usa un sistema de Progresión por Niveles (estilo videojuego/RPG) DESACOPLADO de fechas fijas:
- NO inventes fechas de calendario (ni diaInicio ni diaLimite): solo se usan días de la semana (0=domingo, 1=lunes, 2=martes, 3=miércoles, 4=jueves, 5=viernes, 6=sábado).
- Nivel 0 ("esDescarga": true) es siempre la "Semana de Descarga / Modo Piso" para semanas pesadas o con poca energía (50-65% de carga).
- Nivel 1 es la Base sostenible; Nivel 2, 3, 4... escalan gradualmente el volumen, frecuencia o intensidad.
- Cada escalera define "reglas" con bandas multi-% configurables:
  * umbralSubir (ej. 80): % semanal recomendado para pasar al siguiente nivel.
  * umbralMantener (ej. 60): zona estable para quedarse en el nivel actual.
  * umbralBajar (ej. 40): debajo de este % sugiere bajar al nivel anterior o activar Descarga.
  * semanasParaSubir (ej. 1 o 2): semanas consecutivas cumpliendo umbralSubir.
- El usuario decide cada fin de semana (en su Checkpoint) si sube, mantiene, baja o activa Descarga, y puede arrancar la semana cualquier día (el sistema prorratea automáticamente el 100%).
</sistema_de_niveles_matecode>`;

export function generarPromptNivelesEntregable(params: {
  entregableTitulo: string;
  unidad?: string;
  contexto?: string;
}): string {
  const { entregableTitulo, unidad = "unidades", contexto } = params;
  return `<rol>
Actúa como arquitecto de hábitos y planificación progresiva por niveles (estilo videojuego) para MateCode 2.0.
</rol>

${REGLAS_NIVELES_COMUNES}

<entregable_a_modelar>
- Nombre del frente / entregable: "${entregableTitulo}"
- Unidad de medida: "${unidad}"
${contexto ? `- Contexto adicional del usuario: ${contexto}` : ""}
</entregable_a_modelar>

<instrucciones>
Diseñá una escalera progresiva de 4 niveles (Nivel 0 Descarga + Niveles 1, 2 y 3) para este único entregable:
- Nivel 0 (Descarga): versión liviana para semanas complicadas (menos días y/o ~50-60% de cantidad).
- Nivel 1 (Base): hábito fácil de sostener incluso sin motivación.
- Nivel 2 (Ritmo): carga sólida intermedia.
- Nivel 3 (Tracción): carga exigente pero realista (respetando el techo cognitivo).
- Cada nivel debe incluir "diasSemana" (array de 0..6), "cantidadPorDia", "cantidadMinimaDia" (piso aceptable del día), "unidad" y "tipoActividad" ("mantenimiento" | "enfoque").
- Si te falta algún dato importante sobre mi ritmo actual, preguntame breve antes de tirar el JSON.
</instrucciones>

<output_requerido>
Cuando estemos listos, devolvé ÚNICAMENTE un objeto JSON válido (sin texto alrededor):
{
  "nombre": "${entregableTitulo}",
  "nivelActual": 1,
  "reglas": {
    "umbralSubir": 80,
    "umbralMantener": 60,
    "umbralBajar": 40,
    "semanasParaSubir": 1,
    "parametrosEvaluacion": ["cumplimiento_ponderado"]
  },
  "niveles": [
    {
      "nivel": 0,
      "titulo": "Descarga (Modo Piso)",
      "esDescarga": true,
      "diasSemana": [1, 3, 5],
      "cantidadPorDia": 1,
      "cantidadMinimaDia": 1,
      "unidad": "${unidad}",
      "tipoActividad": "mantenimiento"
    },
    {
      "nivel": 1,
      "titulo": "Base",
      "diasSemana": [1, 2, 3, 4, 5],
      "cantidadPorDia": 2,
      "cantidadMinimaDia": 1,
      "unidad": "${unidad}",
      "tipoActividad": "mantenimiento"
    }
  ]
}
</output_requerido>`;
}

export function generarPromptNivelesRutina(params: {
  rutinaNombre: string;
  ejerciciosActuales: {
    nombre: string;
    series: number;
    reps?: number;
    pesoKg?: number;
    nivel?: number;
    tiempoSeg?: number;
  }[];
  contexto?: string;
}): string {
  const listaEj =
    params.ejerciciosActuales.length > 0
      ? params.ejerciciosActuales
          .map(
            (e) =>
              `- "${e.nombre}": ${e.series} series x ${e.reps ?? (e.tiempoSeg ? `${e.tiempoSeg}s` : "?")}${e.pesoKg ? ` @ ${e.pesoKg}kg` : ""}${e.nivel !== undefined ? ` (nivel escalera ${e.nivel})` : ""}`
          )
          .join("\n")
      : "- (Rutina por tiempo/rondas o sin ejercicios cargados)";

  return `<rol>
Actúa como preparador físico experto diseñando una escalera de niveles para UNA rutina específica en MateCode 2.0.
</rol>

${REGLAS_NIVELES_COMUNES}

<rutina_a_modelar>
- Nombre de la rutina: "${params.rutinaNombre}"
- Ejercicios actuales (usá EXACTAMENTE estos nombres en "nombreEjercicio"):
${listaEj}
${params.contexto ? `- Contexto del usuario: ${params.contexto}` : ""}
</rutina_a_modelar>

<instrucciones>
Diseñá 4 niveles (Nivel 0 Descarga + Niveles 1, 2 y 3) para esta rutina:
- El usuario podrá elegir en vivo el día que entrena qué nivel ejecutar (por ejemplo, si toca Nv. 3 pero está cansado, bajar en 1 clic a Nv. 1 o Nv. 0 Descarga).
- Progresá cada ejercicio de forma coherente: reps, series, pesoKg (solo si lleva carga externa) o "nivel" (dificultad de escalera en peso corporal).
- Nivel 0 ("esDescarga": true) reduce volumen (~60-70%) para semanas de fatiga sin perder el hábito.
</instrucciones>

<output_requerido>
Devolvé ÚNICAMENTE un objeto JSON válido (sin texto adicional):
{
  "nombre": "${params.rutinaNombre}",
  "nivelActual": 1,
  "reglas": {
    "umbralSubir": 80,
    "umbralMantener": 60,
    "umbralBajar": 40,
    "semanasParaSubir": 1,
    "parametrosEvaluacion": ["sesiones_completadas", "series_efectivas"]
  },
  "niveles": [
    {
      "nivel": 0,
      "titulo": "Descarga",
      "esDescarga": true,
      "factorDescarga": 0.65,
      "ejercicios": [
        { "nombreEjercicio": "Nombre EXACTO", "series": 2, "reps": 8 }
      ]
    },
    {
      "nivel": 1,
      "titulo": "Base",
      "ejercicios": [
        { "nombreEjercicio": "Nombre EXACTO", "series": 3, "reps": 10, "pesoKg": 10 }
      ]
    }
  ]
}
</output_requerido>`;
}

export function generarPromptNivelesBloque(params: {
  bloqueNombre: string;
  rutinasDisponibles: string[];
  contexto?: string;
}): string {
  const listaRut =
    params.rutinasDisponibles.length > 0
      ? params.rutinasDisponibles.map((r) => `- "${r}"`).join("\n")
      : "- (Sin rutinas cargadas todavía)";

  return `<rol>
Actúa como preparador físico diseñando los niveles semanales de un Bloque de Entrenamiento en MateCode 2.0.
</rol>

${REGLAS_NIVELES_COMUNES}

<bloque_a_modelar>
- Bloque: "${params.bloqueNombre}"
- Rutinas disponibles (usá EXACTAMENTE estos nombres en "nombreRutina"):
${listaRut}
${params.contexto ? `- Contexto del usuario: ${params.contexto}` : ""}
</bloque_a_modelar>

<instrucciones>
Diseñá 4 niveles de bloque (Nivel 0 Descarga + Niveles 1, 2 y 3) controlando la frecuencia semanal (cantidad de rutinas/días) y el "nivelRutinaSugerido" de cada rutina:
- NO repitas los ejercicios acá (eso vive en los niveles de cada rutina) — este JSON es solo la estructura semanal del bloque.
- Elegí en "parametrosEvaluacion" qué medir semanalmente: "sesiones_completadas", "series_efectivas", "volumen_carga", "cumplimiento_minimos".
</instrucciones>

<output_requerido>
Devolvé ÚNICAMENTE un objeto JSON válido (sin texto adicional):
{
  "nombre": "${params.bloqueNombre}",
  "nivelActual": 1,
  "reglas": {
    "umbralSubir": 80,
    "umbralMantener": 60,
    "umbralBajar": 40,
    "semanasParaSubir": 2,
    "parametrosEvaluacion": ["sesiones_completadas", "series_efectivas"]
  },
  "niveles": [
    {
      "nivel": 0,
      "titulo": "Semana de Descarga",
      "esDescarga": true,
      "rutinas": [
        { "nombreRutina": "Nombre EXACTO", "diasSemana": [1, 4], "nivelRutinaSugerido": 0 }
      ]
    },
    {
      "nivel": 1,
      "titulo": "Base (2-3 días/sem)",
      "rutinas": [
        { "nombreRutina": "Nombre EXACTO", "diasSemana": [1, 4], "nivelRutinaSugerido": 1 }
      ]
    }
  ]
}
</output_requerido>`;
}

const escaleraJsonIASchema = z.object({
  nombre: z.string().trim().min(1).optional(),
  nivelActual: z.number().int().min(0).default(1),
  reglas: reglasTransicionNivelSchema.optional(),
  niveles: z
    .array(definicionNivelSchema)
    .min(1, "El JSON tiene que traer al menos 1 nivel en 'niveles'."),
});

export interface EscaleraIAParseada {
  nombre?: string;
  nivelActual: number;
  reglas?: ReglasTransicionNivel;
  niveles: DefinicionNivel[];
}

export function parsearJsonEscaleraNiveles(
  texto: string
): { ok: true; data: EscaleraIAParseada } | { ok: false; error: string } {
  let crudo: unknown;
  try {
    crudo = extraerJson(texto);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "No pude leer el JSON.",
    };
  }

  const parsed = escaleraJsonIASchema.safeParse(crudo);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues
        .map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`)
        .join(" · "),
    };
  }
  return { ok: true, data: parsed.data };
}
