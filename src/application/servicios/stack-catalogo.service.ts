import { db } from "../../offline/dexie/db";
import {
  CATEGORIAS_STACK,
  crearCatalogoStackVacio,
  normalizarClaveComparacion,
  parsearTecnologiaStack,
  PRESETS_STACK_DEFAULT,
  registrarStackEnCatalogo,
  type CatalogoStackPorCategoria,
  type CategoriaStack,
  type ConfigCatalogoStack,
  type ItemCatalogoStack,
  type StackTecnologico,
} from "../../domain/entidades/stack-tecnologico.entity";

export const ID_CONFIG_CATALOGO_STACK = "stack_catalogo_estado" as const;

export function crearConfigCatalogoLimpio(
  ahoraMs = Date.now()
): ConfigCatalogoStack {
  return {
    id: ID_CONFIG_CATALOGO_STACK,
    tipo: "stack_catalogo_estado",
    ignorarProyectosAntesDe: ahoraMs,
    ocultarPresetsDefault: true,
    archivadasPorCategoria: {},
    catalogoActivo: {},
    actualizadoEn: ahoraMs,
  };
}

/**
 * Obtiene la configuración del catálogo de stack; si es la primera vez que se
 * abre después de la actualización, inicializa automáticamente el soft-delete
 * (vaciando sugerencias viejas/duplicadas sin tocar el stack de ningún proyecto).
 */
export async function asegurarConfigCatalogoStack(): Promise<ConfigCatalogoStack> {
  const existente = (await db.agencia_config.get(
    ID_CONFIG_CATALOGO_STACK
  )) as unknown as ConfigCatalogoStack | undefined;
  if (existente && existente.tipo === "stack_catalogo_estado") {
    return existente;
  }
  const inicial = crearConfigCatalogoLimpio();
  await db.agencia_config.put(inicial as unknown as Record<string, unknown>);
  return inicial;
}

function fusionarItemEnLista(
  lista: ItemCatalogoStack[],
  base: string,
  claveBase: string,
  variantesEntrantes: string[]
): void {
  if (!claveBase) return;
  const existente = lista.find((it) => it.claveBase === claveBase);
  if (!existente) {
    lista.push({
      base,
      claveBase,
      variantes: [...variantesEntrantes],
    });
    return;
  }
  for (const v of variantesEntrantes) {
    if (
      v &&
      !existente.variantes.some(
        (ev) => normalizarClaveComparacion(ev) === normalizarClaveComparacion(v)
      )
    ) {
      existente.variantes.push(v);
    }
  }
}

/**
 * Construye el catálogo limpio de sugerencias estrictamente POR CATEGORÍA,
 * respetando el soft-delete (proyectos anteriores al corte, presets ocultos
 * y etiquetas archivadas individualmente).
 */
export function construirCatalogoSugerenciasStack(
  config: ConfigCatalogoStack,
  proyectos: Record<string, unknown>[]
): CatalogoStackPorCategoria {
  const resultado = crearCatalogoStackVacio();

  for (const cat of CATEGORIAS_STACK) {
    const archivadas = new Set(config.archivadasPorCategoria?.[cat] ?? []);
    const items: ItemCatalogoStack[] = [];

    // 1. Presets por defecto (solo si el usuario los restauró/habilitó)
    if (!config.ocultarPresetsDefault) {
      for (const preset of PRESETS_STACK_DEFAULT[cat]) {
        const p = parsearTecnologiaStack(preset, cat);
        if (!p.claveBase || archivadas.has(p.claveBase)) continue;
        fusionarItemEnLista(
          items,
          p.base,
          p.claveBase,
          p.variante ? [p.variante] : []
        );
      }
    }

    // 2. Proyectos posteriores al timestamp de soft-delete (estrictamente por categoría)
    for (const proy of proyectos) {
      const tsProy = Number(proy.actualizadoEn ?? proy.creadoEn ?? 0);
      if (tsProy < config.ignorarProyectosAntesDe) continue;
      const st = proy.stack as
        Partial<Record<CategoriaStack, unknown>> | undefined;
      const listaCat = st?.[cat];
      if (!Array.isArray(listaCat)) continue;

      for (const raw of listaCat) {
        if (typeof raw !== "string") continue;
        const p = parsearTecnologiaStack(raw, cat);
        if (!p.claveBase || archivadas.has(p.claveBase)) continue;
        fusionarItemEnLista(
          items,
          p.base,
          p.claveBase,
          p.variante ? [p.variante] : []
        );
      }
    }

    // 3. Catálogo activo acumulado desde el último soft-reset
    for (const item of config.catalogoActivo?.[cat] ?? []) {
      if (archivadas.has(item.claveBase)) continue;
      fusionarItemEnLista(items, item.base, item.claveBase, item.variantes);
    }

    items.sort((a, b) => a.base.localeCompare(b.base));
    resultado[cat] = items;
  }

  return resultado;
}

/**
 * Registra las tecnologías guardadas/importadas en el catálogo activo (agrupando
 * versiones como variantes bajo la misma tecnología base) y desarchiva cualquier
 * tecnología que el usuario vuelva a usar explícitamente.
 */
export async function registrarStackUsadoEnCatalogo(
  stack: Partial<StackTecnologico>
): Promise<ConfigCatalogoStack> {
  const actual = await asegurarConfigCatalogoStack();
  const catalogoActualizado = registrarStackEnCatalogo(
    actual.catalogoActivo ?? {},
    stack
  );

  // Si el usuario agrega explícitamente una tecnología previamente archivada, vuelve a estar activa
  const archivadasActualizadas: Partial<Record<CategoriaStack, string[]>> = {
    ...(actual.archivadasPorCategoria ?? {}),
  };
  for (const cat of CATEGORIAS_STACK) {
    const usadasClaves = new Set(
      (stack[cat] ?? [])
        .map((raw) => parsearTecnologiaStack(raw, cat).claveBase)
        .filter(Boolean)
    );
    if (usadasClaves.size > 0 && archivadasActualizadas[cat]) {
      archivadasActualizadas[cat] = archivadasActualizadas[cat]!.filter(
        (clave) => !usadasClaves.has(clave)
      );
    }
  }

  const siguiente: ConfigCatalogoStack = {
    ...actual,
    catalogoActivo: catalogoActualizado,
    archivadasPorCategoria: archivadasActualizadas,
    actualizadoEn: Date.now(),
  };
  await db.agencia_config.put(siguiente as unknown as Record<string, unknown>);
  return siguiente;
}

/**
 * Soft-delete masivo de sugerencias: vacía los inputs para futuros proyectos
 * SIN tocar ni modificar el `stack` guardado en ningún proyecto existente.
 */
export async function softLimpiarSugerenciasStack(): Promise<ConfigCatalogoStack> {
  const limpia = crearConfigCatalogoLimpio(Date.now());
  await db.agencia_config.put(limpia as unknown as Record<string, unknown>);
  return limpia;
}

/**
 * Soft-delete individual de una sugerencia dentro de una categoría.
 */
export async function archivarSugerenciaStack(
  categoria: CategoriaStack,
  claveBase: string
): Promise<ConfigCatalogoStack> {
  const actual = await asegurarConfigCatalogoStack();
  const prev = actual.archivadasPorCategoria?.[categoria] ?? [];
  const nextArchivadas = prev.includes(claveBase) ? prev : [...prev, claveBase];

  const siguiente: ConfigCatalogoStack = {
    ...actual,
    archivadasPorCategoria: {
      ...(actual.archivadasPorCategoria ?? {}),
      [categoria]: nextArchivadas,
    },
    actualizadoEn: Date.now(),
  };
  await db.agencia_config.put(siguiente as unknown as Record<string, unknown>);
  return siguiente;
}

/**
 * Alterna la visibilidad de los presets base (soft-delete reversible).
 */
export async function alternarPresetsDefaultStack(
  ocultar: boolean
): Promise<ConfigCatalogoStack> {
  const actual = await asegurarConfigCatalogoStack();
  const siguiente: ConfigCatalogoStack = {
    ...actual,
    ocultarPresetsDefault: ocultar,
    actualizadoEn: Date.now(),
  };
  await db.agencia_config.put(siguiente as unknown as Record<string, unknown>);
  return siguiente;
}

/**
 * Restaura sugerencias normalizadas desde proyectos previos y desarchiva
 * etiquetas ocultas (reversible).
 */
export async function restaurarHistorialSugerenciasStack(): Promise<ConfigCatalogoStack> {
  const actual = await asegurarConfigCatalogoStack();
  const siguiente: ConfigCatalogoStack = {
    ...actual,
    ignorarProyectosAntesDe: 0,
    ocultarPresetsDefault: false,
    archivadasPorCategoria: {},
    actualizadoEn: Date.now(),
  };
  await db.agencia_config.put(siguiente as unknown as Record<string, unknown>);
  return siguiente;
}
