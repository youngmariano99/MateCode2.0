import { z } from "zod";
import { TIPOS_ACTIVIDAD } from "./actividad.entity";
import { FRECUENCIAS_RECURRENCIA } from "./entregable.entity";
import {
  repartoJsonSchema,
  type RepartoJson,
} from "./distribucion-personal.entity";
import {
  definicionNivelSchema,
  reglasTransicionNivelSchema,
} from "./progresion-niveles.entity";
import { chequearCoherenciaMinimos } from "./minimos-personal.entity";

// ============================================================================
// Contratos del JSON de "armar la jerarquía con IA" — un solo set de
// schemas reusado por los 5 prompts (árbol completo / objetivo / proyecto /
// entregable / actividades), cada uno "entrando" a un nivel distinto y
// anidando los niveles de abajo (mismo criterio de nesting que el import
// viejo de Proyectos, sin necesidad de temp-ids: los hijos nuevos van
// adentro del JSON de su padre). Todo opcional a partir de diaInicio (si no
// viene, se usa "hoy" al importar) para minimizar lo que la IA tiene que
// completar bien.
// ============================================================================

const fechaISO = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (YYYY-MM-DD).");

import { CATEGORIAS_PROCEDIMIENTO } from "./procedimiento.entity";

export const itemActividadJsonSchema = z.object({
  tipo: z.enum(TIPOS_ACTIVIDAD).default("mantenimiento"),
  descripcion: z
    .string()
    .trim()
    .min(1, "Falta la descripción de la actividad."),
  diaTarea: fechaISO.optional(),
  cantidadObjetivo: z.number().positive().optional(),
  unidad: z.string().trim().optional(),
  procedimientoId: z.string().optional(),
});
export type ItemActividadJson = z.infer<typeof itemActividadJsonSchema>;

export const itemPasoProcedimientoJsonSchema = z.object({
  orden: z.number().int().min(0).optional(),
  titulo: z.string().trim().min(1, "Falta el título del paso."),
  descripcion: z.string().trim().optional(),
  duracionEstimadaMin: z.number().positive().optional(),
  esObligatorio: z.boolean().default(true),
});
export type ItemPasoProcedimientoJson = z.infer<
  typeof itemPasoProcedimientoJsonSchema
>;

export const itemProcedimientoJsonSchema = z.object({
  titulo: z.string().trim().min(1, "Falta el título del procedimiento."),
  descripcion: z.string().trim().optional(),
  categoria: z
    .string()
    .optional()
    .default("general")
    .transform((val) => {
      const limpio = (val || "").trim().toLowerCase();
      if ((CATEGORIAS_PROCEDIMIENTO as readonly string[]).includes(limpio)) {
        return limpio as (typeof CATEGORIAS_PROCEDIMIENTO)[number];
      }
      if (limpio === "prospeccion") return "contacto_frio";
      return "general";
    }),
  clienteId: z.string().optional(),
  areaId: z.string().optional(),
  proyectoPersonalId: z.string().optional(),
  entregableId: z.string().optional(),
  pasos: z
    .array(itemPasoProcedimientoJsonSchema)
    .min(1, "El procedimiento debe tener al menos un paso."),
});
export type ItemProcedimientoJson = z.infer<typeof itemProcedimientoJsonSchema>;

export const importarProcedimientosSchema = z.object({
  procedimientosNuevos: z
    .array(itemProcedimientoJsonSchema)
    .min(1, "No hay ningún procedimiento para importar."),
});
export type ImportarProcedimientosInput = z.input<
  typeof importarProcedimientosSchema
>;

// Fases (Sprint 21) — checkpoints periódicos de un Entregable, con meta
// propia. Van ANIDADAS dentro del Entregable (igual que "actividades"): se
// crean en la misma pasada que el resto del árbol, no en un JSON aparte —
// el prompt de "Fases bajo un Entregable existente" (generarPromptFases)
// sigue existiendo, pero solo para agregarle Fases a un Entregable que ya
// existía de antes, no para el armado inicial.
export const itemFaseJsonSchema = z.object({
  titulo: z.string().trim().min(1, "Falta el título de la fase."),
  orden: z.number().int().min(0),
  diaInicio: fechaISO,
  diaLimite: fechaISO,
  cantidadObjetivo: z
    .number()
    .positive("La cantidad de la fase tiene que ser mayor a 0."),
  unidad: z.string().trim().min(1, "Falta la unidad de la fase."),
  bandaAceptable: z.number().min(0).max(100).optional(),
  bandaMejorable: z.number().min(0).max(100).optional(),
  /** Actividades diarias de ESTA fase, en forma compacta (ver repartoJsonSchema): hereda fechas, total y unidad de la fase. */
  reparto: repartoJsonSchema.optional(),
});
export type ItemFaseJson = z.infer<typeof itemFaseJsonSchema>;

/** Escalera de niveles opcional (Modo Videojuego / RPG) dentro de un Entregable o en Etapa 4. */
export const escaleraNivelesJsonSchema = z.object({
  nivelActual: z.number().int().min(0).default(1),
  reglas: reglasTransicionNivelSchema.optional(),
  niveles: z
    .array(definicionNivelSchema)
    .min(1, "La escalera de niveles necesita al menos 1 nivel."),
});
export type EscaleraNivelesJson = z.infer<typeof escaleraNivelesJsonSchema>;

export const itemEntregableJsonSchema = z.object({
  titulo: z.string().trim().min(1, "Falta el título del entregable."),
  diaInicio: fechaISO.optional(),
  diaLimite: fechaISO.optional(),
  cantidadObjetivo: z.number().positive().optional(),
  unidad: z.string().trim().optional(),
  bandaAceptable: z.number().min(0).max(100).optional(),
  bandaMejorable: z.number().min(0).max(100).optional(),
  recurrencia: z
    .object({
      frecuencia: z.enum(FRECUENCIAS_RECURRENCIA),
      diasSemana: z.array(z.number().int().min(0).max(6)).optional(),
    })
    .optional(),
  actividades: z.array(itemActividadJsonSchema).default([]),
  fases: z.array(itemFaseJsonSchema).default([]),
  /** Procedimiento/SOP opcional asociado al entregable (definición completa). */
  procedimiento: itemProcedimientoJsonSchema.optional(),
  /** ID de un procedimiento existente a vincular. */
  procedimientoId: z.string().optional(),
  /** Actividades diarias con cantidad en forma compacta (ver repartoJsonSchema): hereda fechas, total y unidad del entregable. */
  reparto: repartoJsonSchema.optional(),
  /** Escalera de niveles progresiva sin fechas rígidas (Nv. 0 Descarga, Nv. 1, Nv. 2...) + bandas multi-%. */
  escaleraNiveles: escaleraNivelesJsonSchema.optional(),
});
export type ItemEntregableJson = z.infer<typeof itemEntregableJsonSchema>;

export const itemProyectoJsonSchema = z.object({
  titulo: z.string().trim().min(1, "Falta el título del proyecto."),
  diaInicio: fechaISO.optional(),
  diaLimite: fechaISO,
  cantidadObjetivo: z.number().positive().optional(),
  unidad: z.string().trim().optional(),
  bandaAceptable: z.number().min(0).max(100).optional(),
  bandaMejorable: z.number().min(0).max(100).optional(),
  entregables: z.array(itemEntregableJsonSchema).default([]),
});
export type ItemProyectoJson = z.infer<typeof itemProyectoJsonSchema>;

export const itemObjetivoJsonSchema = z.object({
  titulo: z.string().trim().min(1, "Falta el título del objetivo."),
  unidad: z.string().trim().min(1, "Falta la unidad del objetivo."),
  cantidadObjetivo: z
    .number()
    .positive("La cantidad objetivo tiene que ser mayor a 0."),
  bandaAceptable: z.number().min(0).max(100).optional(),
  bandaMejorable: z.number().min(0).max(100).optional(),
  diaInicio: fechaISO.optional(),
  diaLimite: fechaISO,
  proyectos: z.array(itemProyectoJsonSchema).default([]),
});
export type ItemObjetivoJson = z.infer<typeof itemObjetivoJsonSchema>;

/** Árbol completo — también sirve para "solo Objetivo" (proyectos queda vacío). */
export const importarArbolPersonalSchema = z.object({
  areaTitulo: z.string().trim().min(1, "Falta el título del área."),
  objetivosNuevos: z
    .array(itemObjetivoJsonSchema)
    .min(1, "No hay ningún objetivo para crear."),
});
export type ImportarArbolPersonalInput = z.input<
  typeof importarArbolPersonalSchema
>;

export const importarProyectoBajoObjetivoSchema = z.object({
  objetivoTitulo: z
    .string()
    .trim()
    .min(1, "Falta el título del objetivo padre."),
  proyectosNuevos: z
    .array(itemProyectoJsonSchema)
    .min(1, "No hay ningún proyecto para crear."),
});
export type ImportarProyectoBajoObjetivoInput = z.input<
  typeof importarProyectoBajoObjetivoSchema
>;

/**
 * Normaliza cualquier variante de JSON de proyectos (individual, lista de objetivos o por área)
 * devolviendo una lista uniforme de `{ objetivoTitulo, proyectosNuevos }`.
 */
export function normalizarInputProyectos(
  input: unknown
): { objetivoTitulo: string; proyectosNuevos: ItemProyectoJson[] }[] {
  if (!input) return [];

  // Si viene envuelto en un array como items[0]
  if (Array.isArray(input)) {
    // Caso 1: Array directo de { objetivoTitulo, proyectosNuevos }
    const res: {
      objetivoTitulo: string;
      proyectosNuevos: ItemProyectoJson[];
    }[] = [];
    for (const elem of input) {
      const parsed = importarProyectoBajoObjetivoSchema.safeParse(elem);
      if (parsed.success) {
        res.push(parsed.data);
      } else if (elem && typeof elem === "object") {
        // Podría ser un array con un único contenedor [ { areaTitulo, objetivos: [...] } ]
        const anidados = normalizarInputProyectos(elem);
        res.push(...anidados);
      }
    }
    if (res.length > 0) return res;
    return [];
  }

  if (typeof input === "object" && input !== null) {
    const obj = input as Record<string, unknown>;

    // Caso 2: Objeto individual { objetivoTitulo, proyectosNuevos }
    const parsedInd = importarProyectoBajoObjetivoSchema.safeParse(obj);
    if (parsedInd.success) {
      return [parsedInd.data];
    }

    // Caso 3: Objeto por área o contenedor { areaTitulo, objetivos: [...] }
    const lista = (obj.objetivos ??
      obj.objetivosConProyectos ??
      obj.objetivosNuevos) as unknown;

    if (Array.isArray(lista)) {
      const res: {
        objetivoTitulo: string;
        proyectosNuevos: ItemProyectoJson[];
      }[] = [];
      for (const item of lista) {
        if (item && typeof item === "object") {
          const itemObj = item as Record<string, unknown>;
          const titulo = (itemObj.objetivoTitulo ?? itemObj.titulo) as string;
          const proys = (itemObj.proyectosNuevos ??
            itemObj.proyectos) as unknown[];
          if (typeof titulo === "string" && Array.isArray(proys)) {
            const parsed = importarProyectoBajoObjetivoSchema.safeParse({
              objetivoTitulo: titulo,
              proyectosNuevos: proys,
            });
            if (parsed.success) {
              res.push(parsed.data);
            }
          }
        }
      }
      if (res.length > 0) return res;
    }
  }

  return [];
}

export const importarEntregableBajoProyectoSchema = z.object({
  proyectoTitulo: z
    .string()
    .trim()
    .min(1, "Falta el título del proyecto padre."),
  entregablesNuevos: z.array(itemEntregableJsonSchema).default([]),
});
export type ImportarEntregableBajoProyectoInput = z.input<
  typeof importarEntregableBajoProyectoSchema
>;

function resolverTituloProyecto(
  o: Record<string, unknown>
): string | undefined {
  const val =
    o.proyectoTitulo ??
    o.proyecto ??
    o.tituloProyecto ??
    o.nombreProyecto ??
    o.proyectoNombre ??
    o.titulo ??
    o.nombre;
  return typeof val === "string" && val.trim().length > 0
    ? val.trim()
    : undefined;
}

function resolverArrayEntregables(
  o: Record<string, unknown>
): unknown[] | undefined {
  const val = o.entregablesNuevos ?? o.entregables ?? o.items;
  return Array.isArray(val) ? val : undefined;
}

/**
 * Normaliza cualquier variante de JSON de entregables (individual, lista de proyectos o por área)
 * devolviendo una lista uniforme de `{ proyectoTitulo, entregablesNuevos }`.
 */
export function normalizarInputEntregables(
  input: unknown
): { proyectoTitulo: string; entregablesNuevos: ItemEntregableJson[] }[] {
  if (!input) return [];

  if (Array.isArray(input)) {
    const res: {
      proyectoTitulo: string;
      entregablesNuevos: ItemEntregableJson[];
    }[] = [];
    for (const elem of input) {
      if (elem && typeof elem === "object") {
        const elemObj = elem as Record<string, unknown>;
        const t = resolverTituloProyecto(elemObj);
        const e = resolverArrayEntregables(elemObj);
        if (t && e) {
          const parsed = importarEntregableBajoProyectoSchema.safeParse({
            proyectoTitulo: t,
            entregablesNuevos: e,
          });
          if (parsed.success) {
            res.push(parsed.data);
            continue;
          }
        }
      }

      const parsed = importarEntregableBajoProyectoSchema.safeParse(elem);
      if (parsed.success) {
        res.push(parsed.data);
      } else if (elem && typeof elem === "object") {
        const anidados = normalizarInputEntregables(elem);
        res.push(...anidados);
      }
    }
    if (res.length > 0) return res;
    return [];
  }

  if (typeof input === "object" && input !== null) {
    const obj = input as Record<string, unknown>;

    // Caso 1: Objeto con título y entregables directamente en la raíz (incluso con sinónimos)
    const tDirecto = resolverTituloProyecto(obj);
    const eDirectos = resolverArrayEntregables(obj);
    if (tDirecto && eDirectos) {
      const parsed = importarEntregableBajoProyectoSchema.safeParse({
        proyectoTitulo: tDirecto,
        entregablesNuevos: eDirectos,
      });
      if (parsed.success) {
        return [parsed.data];
      }
    }

    const parsedInd = importarEntregableBajoProyectoSchema.safeParse(obj);
    if (parsedInd.success) {
      return [parsedInd.data];
    }

    // Caso 2: Objeto por área o multi-proyecto { areaTitulo, proyectos: [...] }
    const lista = (obj.proyectos ??
      obj.proyectosConEntregables ??
      obj.proyectosNuevos) as unknown;

    if (Array.isArray(lista)) {
      const res: {
        proyectoTitulo: string;
        entregablesNuevos: ItemEntregableJson[];
      }[] = [];
      for (const item of lista) {
        if (item && typeof item === "object") {
          const itemObj = item as Record<string, unknown>;
          const titulo = resolverTituloProyecto(itemObj);
          const entregables = resolverArrayEntregables(itemObj);
          if (titulo && entregables) {
            const parsed = importarEntregableBajoProyectoSchema.safeParse({
              proyectoTitulo: titulo,
              entregablesNuevos: entregables,
            });
            if (parsed.success) {
              res.push(parsed.data);
            }
          }
        }
      }
      if (res.length > 0) return res;
    }
  }

  return [];
}

export const importarActividadesBajoEntregableSchema = z.object({
  entregableTitulo: z
    .string()
    .trim()
    .min(1, "Falta el título del entregable padre."),
  actividadesNuevas: z.array(itemActividadJsonSchema).default([]),
  /** Repartos compactos: cada uno se expande a una Actividad por día con su cantidad. */
  repartos: z.array(repartoJsonSchema).default([]),
  /** Escalera de niveles opcional (Modo Videojuego: Nv. 0 Descarga, Nv. 1, Nv. 2... + reglas multi-%). */
  escaleraNiveles: escaleraNivelesJsonSchema.optional(),
});
export type ImportarActividadesBajoEntregableInput = z.input<
  typeof importarActividadesBajoEntregableSchema
>;

/**
 * Normaliza cualquier formato de entrada de actividades (individual, array o por área/proyecto)
 * en un array homogéneo de `{ entregableTitulo, actividadesNuevas, repartos, escaleraNiveles }`.
 */
export function normalizarInputActividades(input: unknown): {
  entregableTitulo: string;
  actividadesNuevas: ItemActividadJson[];
  repartos: RepartoJson[];
  escaleraNiveles?: EscaleraNivelesJson;
}[] {
  if (!input) return [];

  if (Array.isArray(input)) {
    const res: {
      entregableTitulo: string;
      actividadesNuevas: ItemActividadJson[];
      repartos: RepartoJson[];
      escaleraNiveles?: EscaleraNivelesJson;
    }[] = [];
    for (const elem of input) {
      const parsed = importarActividadesBajoEntregableSchema.safeParse(elem);
      if (parsed.success) {
        res.push(parsed.data);
      } else if (elem && typeof elem === "object") {
        const anidados = normalizarInputActividades(elem);
        res.push(...anidados);
      }
    }
    if (res.length > 0) return res;
    return [];
  }

  if (typeof input === "object" && input !== null) {
    const obj = input as Record<string, unknown>;

    // Caso 1: Objeto individual { entregableTitulo, actividadesNuevas, repartos, escaleraNiveles }
    const parsedInd = importarActividadesBajoEntregableSchema.safeParse(obj);
    if (parsedInd.success) {
      return [parsedInd.data];
    }

    // Caso 2: Objeto por área o por proyecto { areaTitulo, entregables: [...] }
    const lista = (obj.entregables ??
      obj.entregablesConActividades ??
      obj.agenda) as unknown;

    if (Array.isArray(lista)) {
      const res: {
        entregableTitulo: string;
        actividadesNuevas: ItemActividadJson[];
        repartos: RepartoJson[];
        escaleraNiveles?: EscaleraNivelesJson;
      }[] = [];
      for (const item of lista) {
        if (item && typeof item === "object") {
          const itemObj = item as Record<string, unknown>;
          const titulo = (itemObj.entregableTitulo ?? itemObj.titulo) as string;
          const actividades = (itemObj.actividadesNuevas ??
            itemObj.actividades ??
            []) as unknown[];
          const repartos = (itemObj.repartos ?? []) as unknown[];
          const escaleraNiveles = itemObj.escaleraNiveles;

          if (typeof titulo === "string") {
            const parsed = importarActividadesBajoEntregableSchema.safeParse({
              entregableTitulo: titulo,
              actividadesNuevas: Array.isArray(actividades) ? actividades : [],
              repartos: Array.isArray(repartos) ? repartos : [],
              ...(escaleraNiveles ? { escaleraNiveles } : {}),
            });
            if (parsed.success) {
              res.push(parsed.data);
            }
          }
        }
      }
      if (res.length > 0) return res;
    }
  }

  return [];
}

// Import incremental: agregar Fases a un Entregable que YA EXISTE de antes
// (mismo criterio de título exacto que el resto de los puntos de entrada
// incrementales) — itemFaseJsonSchema vive arriba, junto a itemEntregableJsonSchema.
export const importarFasesBajoEntregableSchema = z.object({
  entregableTitulo: z
    .string()
    .trim()
    .min(1, "Falta el título del entregable padre."),
  fasesNuevas: z
    .array(itemFaseJsonSchema)
    .min(1, "No hay ninguna fase para crear."),
});
export type ImportarFasesBajoEntregableInput = z.input<
  typeof importarFasesBajoEntregableSchema
>;

/**
 * Avisos de coherencia de mínimos de un árbol a importar: para cada
 * Entregable con Fases, ¿los mínimos de las Fases alcanzan para el mínimo del
 * Entregable? (Ej.: 20 semanas con mínimo 6 = 120 < 150 = 75% de 200.) Solo
 * avisa: nunca frena la importación.
 */
export function avisosMinimosDelArbol(
  objetivos: Pick<ItemObjetivoJson, "proyectos">[]
): string[] {
  const avisos: string[] = [];
  for (const o of objetivos) {
    for (const p of o.proyectos ?? []) {
      for (const e of p.entregables ?? []) {
        if (e.cantidadObjetivo === undefined || (e.fases ?? []).length === 0)
          continue;
        const aviso = chequearCoherenciaMinimos(
          e.titulo,
          e.cantidadObjetivo,
          e.bandaAceptable,
          e.fases.map((f) => ({
            titulo: f.titulo,
            meta: f.cantidadObjetivo,
            bandaAceptable: f.bandaAceptable,
          }))
        );
        if (aviso) avisos.push(aviso.mensaje);
      }
    }
  }
  return avisos;
}
