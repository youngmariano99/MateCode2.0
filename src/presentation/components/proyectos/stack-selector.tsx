"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eraser,
  Plus,
  RotateCcw,
  Sparkles,
  Tag,
  X,
} from "lucide-react";
import { Card } from "../card";
import { Button } from "../button";
import { db } from "../../../offline/dexie/db";
import { useToast } from "../../hooks/useToast";
import {
  agregarOActualizarTecnologia,
  CATEGORIAS_STACK,
  combinarStacks,
  crearStackVacio,
  deduplicarListaCategoria,
  ETIQUETAS_CATEGORIA_STACK,
  formatearEtiquetaTecnologia,
  generarPromptStackIA,
  normalizarClaveComparacion,
  parsearStackIA,
  parsearTecnologiaStack,
  type CategoriaStack,
  type ConfigCatalogoStack,
  type StackTecnologico,
} from "../../../domain/entidades/stack-tecnologico.entity";
import {
  alternarPresetsDefaultStack,
  archivarSugerenciaStack,
  asegurarConfigCatalogoStack,
  construirCatalogoSugerenciasStack,
  crearConfigCatalogoLimpio,
  ID_CONFIG_CATALOGO_STACK,
  registrarStackUsadoEnCatalogo,
  restaurarHistorialSugerenciasStack,
  softLimpiarSugerenciasStack,
} from "../../../application/servicios/stack-catalogo.service";

interface StackSelectorProps {
  proyectoId: string;
  initialStack?: Partial<StackTecnologico>;
  onSave: (
    stack: Record<string, string[]>,
    opciones?: { cerrar?: boolean }
  ) => void | Promise<void>;
}

interface StackPreset {
  id: string;
  nombre: string;
  data?: { stack?: Record<string, string[]> };
}

const SIN_PRESETS: StackPreset[] = [];
const SIN_PROYECTOS: Record<string, unknown>[] = [];

function normalizarStackInicial(
  initial?: Partial<StackTecnologico>
): StackTecnologico {
  const base = crearStackVacio();
  if (!initial) return base;
  for (const cat of CATEGORIAS_STACK) {
    const arr = initial[cat];
    if (Array.isArray(arr)) {
      base[cat] = arr.filter((v): v is string => typeof v === "string");
    }
  }
  return base;
}

export const StackSelector: React.FC<StackSelectorProps> = ({
  initialStack,
  onSave,
}) => {
  const { mostrarToast } = useToast();

  // Garantiza inicialización en modo limpio (soft-delete de etiquetas heredadas
  // sin tocar el stack de ningún proyecto existente).
  useEffect(() => {
    void asegurarConfigCatalogoStack();
  }, []);

  const configCatalogoRaw = useLiveQuery(
    () =>
      db.agencia_config.get(ID_CONFIG_CATALOGO_STACK) as Promise<
        Record<string, unknown> | undefined
      >,
    []
  );
  const configCatalogo = useMemo<ConfigCatalogoStack>(() => {
    if (
      configCatalogoRaw &&
      configCatalogoRaw.tipo === "stack_catalogo_estado"
    ) {
      return configCatalogoRaw as unknown as ConfigCatalogoStack;
    }
    return crearConfigCatalogoLimpio(Number.MAX_SAFE_INTEGER);
  }, [configCatalogoRaw]);

  const proyectosTodos =
    useLiveQuery(() => db.proyectos.toArray(), []) ?? SIN_PROYECTOS;

  const customPresets =
    useLiveQuery(
      () =>
        db.agencia_config
          .filter((item) => item.tipo === "preset_stack")
          .toArray() as unknown as Promise<StackPreset[]>,
      []
    ) ?? SIN_PRESETS;

  const [stack, setStack] = useState<StackTecnologico>(() =>
    normalizarStackInicial(initialStack)
  );
  const [inputVal, setInputVal] = useState<Record<CategoriaStack, string>>({
    frontend: "",
    backend: "",
    baseDatos: "",
    infraestructura: "",
    seguridad: "",
    integraciones: "",
    comandos: "",
  });

  // Panel JSON / IA (abierto en 1 clic, modo por defecto "sumar" o "reemplazar")
  const [showJsonArea, setShowJsonArea] = useState(false);
  const [jsonText, setJsonText] = useState("");
  const [modoImportJson, setModoImportJson] = useState<"reemplazar" | "sumar">(
    "reemplazar"
  );
  const [promptCopiado, setPromptCopiado] = useState(false);

  // Paneles secundarios plegables
  const [mostrarPlantillas, setMostrarPlantillas] = useState(false);
  const [nombrePreset, setNombrePreset] = useState("");
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [confirmandoLimpiar, setConfirmandoLimpiar] = useState(false);
  const [sugerenciasAbiertas, setSugerenciasAbiertas] = useState<
    Partial<Record<CategoriaStack, boolean>>
  >({});

  // Edición inline de variante/versión sobre un chip existente
  const [editandoChip, setEditandoChip] = useState<{
    categoria: CategoriaStack;
    index: number;
    base: string;
    variante: string;
  } | null>(null);

  const [guardando, setGuardando] = useState(false);

  // Catálogo limpio ESTRICTAMENTE por categoría (respetando soft-delete)
  const catalogoPorCategoria = useMemo(
    () => construirCatalogoSugerenciasStack(configCatalogo, proyectosTodos),
    [configCatalogo, proyectosTodos]
  );

  const totalSugerenciasActivas = useMemo(
    () =>
      CATEGORIAS_STACK.reduce(
        (acc, cat) => acc + (catalogoPorCategoria[cat]?.length ?? 0),
        0
      ),
    [catalogoPorCategoria]
  );

  const previewJson = useMemo(() => {
    if (!jsonText.trim()) return null;
    return parsearStackIA(jsonText);
  }, [jsonText]);

  const addChip = (category: CategoriaStack, rawValue: string) => {
    const clean = rawValue.trim();
    if (!clean) return;
    const { lista, accion, parseada } = agregarOActualizarTecnologia(
      stack[category] || [],
      clean,
      category
    );
    if (accion !== "sin_cambio") {
      const next: StackTecnologico = {
        ...stack,
        [category]: lista,
      };
      setStack(next);
      void registrarStackUsadoEnCatalogo({ [category]: [parseada.etiqueta] });
      if (accion === "actualizada") {
        mostrarToast(
          `Actualizado a "${parseada.etiqueta}" sin duplicar.`,
          "info"
        );
      }
    }
    setInputVal((prev) => ({
      ...prev,
      [category]: "",
    }));
  };

  const removeChip = (category: CategoriaStack, index: number) => {
    const updated = [...(stack[category] || [])];
    updated.splice(index, 1);
    setStack((prev) => ({
      ...prev,
      [category]: updated,
    }));
    if (
      editandoChip &&
      editandoChip.categoria === category &&
      editandoChip.index === index
    ) {
      setEditandoChip(null);
    }
  };

  const confirmarVarianteChip = () => {
    if (!editandoChip) return;
    const { categoria, index, base, variante } = editandoChip;
    const nuevaEtiqueta = formatearEtiquetaTecnologia(
      base,
      variante,
      categoria
    );
    if (!nuevaEtiqueta) {
      setEditandoChip(null);
      return;
    }
    const lista = [...(stack[categoria] || [])];
    lista[index] = nuevaEtiqueta;
    const deduplicada = deduplicarListaCategoria(lista, categoria);
    setStack((prev) => ({
      ...prev,
      [categoria]: deduplicada,
    }));
    void registrarStackUsadoEnCatalogo({ [categoria]: [nuevaEtiqueta] });
    setEditandoChip(null);
  };

  const copiarPromptConMiStack = async () => {
    const prompt = generarPromptStackIA(catalogoPorCategoria, stack);
    try {
      await navigator.clipboard.writeText(prompt);
      setPromptCopiado(true);
      mostrarToast(
        "Prompt copiado con tu catálogo actual de stack (sin duplicados).",
        "exito"
      );
      setTimeout(() => setPromptCopiado(false), 2000);
    } catch {
      mostrarToast("No se pudo copiar al portapapeles.", "error");
    }
  };

  const importarYGuardarJSON = async () => {
    const parsed = parsearStackIA(jsonText);
    if (!parsed.ok) {
      mostrarToast(parsed.error, "error");
      return;
    }

    setGuardando(true);
    try {
      const nextStack = combinarStacks(stack, parsed.stack, modoImportJson);
      setStack(nextStack);
      await registrarStackUsadoEnCatalogo(nextStack);
      await onSave(nextStack, { cerrar: false });
      setJsonText("");
      setShowJsonArea(false);
      mostrarToast(
        `Stack importado y guardado: ${parsed.totalItems} elemento(s) en ${parsed.categoriasDetectadas.length} capa(s).`,
        "exito"
      );
    } finally {
      setGuardando(false);
    }
  };

  const handleSaveManual = async () => {
    setGuardando(true);
    try {
      const limpio = crearStackVacio();
      for (const cat of CATEGORIAS_STACK) {
        limpio[cat] = deduplicarListaCategoria(stack[cat] || [], cat);
      }
      setStack(limpio);
      await registrarStackUsadoEnCatalogo(limpio);
      await onSave(limpio, { cerrar: true });
    } finally {
      setGuardando(false);
    }
  };

  const handleSavePreset = async () => {
    if (!nombrePreset.trim()) {
      mostrarToast(
        "Escribí un nombre para guardar esta plantilla de stack.",
        "error"
      );
      return;
    }
    const id = `preset_stack_${Date.now()}`;
    await db.agencia_config.put({
      id,
      nombre: nombrePreset.trim(),
      tipo: "preset_stack",
      data: { stack },
    });
    setNombrePreset("");
    mostrarToast("Plantilla de stack guardada.", "exito");
  };

  const handleLoadPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const found = customPresets.find((p) => p.id === presetId);
    if (found?.data?.stack) {
      const next = normalizarStackInicial(found.data.stack);
      setStack(next);
      mostrarToast(`Plantilla "${found.nombre}" aplicada.`, "exito");
    }
  };

  const handleSoftLimpiar = async () => {
    await softLimpiarSugerenciasStack();
    setConfirmandoLimpiar(false);
    setSugerenciasAbiertas({});
    mostrarToast(
      "Sugerencias archivadas (soft-delete). Los proyectos existentes siguen intactos.",
      "info"
    );
  };

  const handleArchivarTag = async (
    categoria: CategoriaStack,
    claveBase: string,
    base: string
  ) => {
    await archivarSugerenciaStack(categoria, claveBase);
    mostrarToast(`"${base}" archivada de las sugerencias.`, "info");
  };

  return (
    <Card>
      {/* Encabezado */}
      <div className="mb-4 flex flex-col gap-3 border-b border-[#2A2A2E] pb-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="font-mono text-xs font-bold tracking-wider text-zinc-100 uppercase">
            Stack Tecnológico del Proyecto
          </h3>
          <p className="mt-0.5 text-xs text-zinc-400">
            Pegá el JSON de tu IA para autoseleccionar y guardar al instante, o
            agregá tecnologías con versión/variante sin duplicar.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void copiarPromptConMiStack()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#2A2A2E] bg-[#141417] px-2.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-zinc-500 hover:text-white"
          >
            {promptCopiado ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" strokeWidth={2} />
            ) : (
              <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
            <span>
              {promptCopiado ? "Prompt copiado" : "Copiar Prompt + Mi Stack"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowJsonArea((v) => !v)}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
              showJsonArea
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                : "border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>{showJsonArea ? "Cerrar JSON" : "Pegar JSON de IA"}</span>
          </button>
        </div>
      </div>

      {/* Área de Importación JSON (autoselecciona + guarda) */}
      {showJsonArea && (
        <div className="mb-5 flex flex-col gap-3 rounded-xl border border-sky-500/30 bg-[#141417] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-200">
              Pegá el JSON del stack (soporta bloques ```json y alias de claves)
            </span>
            <div className="inline-flex rounded-lg border border-[#2A2A2E] bg-[#111113] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setModoImportJson("reemplazar")}
                className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                  modoImportJson === "reemplazar"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Reemplazar capas
              </button>
              <button
                type="button"
                onClick={() => setModoImportJson("sumar")}
                className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                  modoImportJson === "sumar"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Sumar al actual
              </button>
            </div>
          </div>

          <textarea
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            placeholder='{"frontend": ["Next.js (16)", "Tailwind"], "backend": ["Python (3.12)", "FastAPI"], "baseDatos": ["PostgreSQL"]}'
            rows={6}
            className="w-full rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] p-2.5 font-mono text-xs text-zinc-200 placeholder-zinc-600 outline-none focus:border-emerald-500/50"
          />

          {previewJson && !previewJson.ok && (
            <p className="text-xs text-red-400">{previewJson.error}</p>
          )}

          {previewJson?.ok && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-300">
              <span className="font-semibold">
                Listo para importar ({previewJson.totalItems} ítems):
              </span>
              {previewJson.categoriasDetectadas.map((cat) => (
                <span
                  key={cat}
                  className="rounded border border-emerald-500/30 bg-[#111113] px-1.5 py-0.5 text-[11px] text-zinc-200"
                >
                  {ETIQUETAS_CATEGORIA_STACK[cat]} (
                  {previewJson.stack[cat]?.length ?? 0})
                </span>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setShowJsonArea(false);
                setJsonText("");
              }}
              className="min-h-9"
            >
              Cancelar
            </Button>
            <Button
              onClick={() => void importarYGuardarJSON()}
              cargando={guardando}
              disabled={!previewJson?.ok}
              className="min-h-9"
            >
              <Check className="h-4 w-4" strokeWidth={1.75} />
              Importar y Guardar Stack
            </Button>
          </div>
        </div>
      )}

      {/* Barra discreta de administración del catálogo (soft-delete) y plantillas */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#242428] bg-[#141417] px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-zinc-400">
          <Tag className="h-3.5 w-3.5 text-zinc-500" strokeWidth={1.75} />
          <span>
            Catálogo sugerido:{" "}
            <strong className="text-zinc-200">{totalSugerenciasActivas}</strong>{" "}
            etiqueta{totalSugerenciasActivas === 1 ? "" : "s"} activa
            {totalSugerenciasActivas === 1 ? "" : "s"}
          </span>
          <span className="text-zinc-700">|</span>
          <button
            type="button"
            onClick={() =>
              void alternarPresetsDefaultStack(
                !configCatalogo.ocultarPresetsDefault
              )
            }
            className="font-medium text-zinc-400 hover:text-zinc-200"
          >
            {configCatalogo.ocultarPresetsDefault
              ? "Activar presets base"
              : "Ocultar presets base"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMostrarPlantillas((v) => !v)}
            className="inline-flex items-center gap-1 font-medium text-zinc-400 hover:text-zinc-200"
          >
            <span>Plantillas</span>
            {mostrarPlantillas ? (
              <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
          </button>

          {confirmandoLimpiar ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleSoftLimpiar()}
                className="rounded-md bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-300 hover:bg-amber-500/30"
              >
                Confirmar soft-delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmandoLimpiar(false)}
                className="text-[11px] text-zinc-500 hover:text-zinc-300"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmandoLimpiar(true)}
              title="Archiva las sugerencias de los inputs sin tocar ningún proyecto existente"
              className="inline-flex items-center gap-1 font-medium text-zinc-400 hover:text-amber-300"
            >
              <Eraser className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Vaciar sugerencias</span>
            </button>
          )}

          {configCatalogo.ignorarProyectosAntesDe > 0 && (
            <button
              type="button"
              onClick={async () => {
                await restaurarHistorialSugerenciasStack();
                mostrarToast(
                  "Sugerencias restauradas desde proyectos anteriores (normalizadas).",
                  "info"
                );
              }}
              title="Restaura las sugerencias archivadas desde proyectos anteriores"
              className="inline-flex items-center gap-1 font-medium text-zinc-500 hover:text-zinc-200"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
              <span>Restaurar</span>
            </button>
          )}
        </div>
      </div>

      {/* Plantillas guardadas (plegable para no recargar) */}
      {mostrarPlantillas && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#242428] bg-[#111113] p-3">
          <select
            value={selectedPresetId}
            onChange={(e) => handleLoadPreset(e.target.value)}
            className="min-h-9 rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2.5 text-xs text-zinc-200 outline-none"
          >
            <option value="">Cargar plantilla guardada...</option>
            {customPresets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              placeholder="Guardar stack actual como..."
              value={nombrePreset}
              onChange={(e) => setNombrePreset(e.target.value)}
              className="min-h-9 w-48 rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2.5 text-xs text-zinc-200 placeholder-zinc-500 outline-none"
            />
            <Button
              variant="outline"
              onClick={() => void handleSavePreset()}
              className="min-h-9"
            >
              Guardar
            </Button>
          </div>
        </div>
      )}

      {/* Grilla de las 7 capas del Stack */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {CATEGORIAS_STACK.map((category) => {
          const seleccionados = stack[category] || [];
          const clavesSeleccionadas = new Set(
            seleccionados.map(
              (s) => parsearTecnologiaStack(s, category).claveBase
            )
          );
          const catalogoCat = catalogoPorCategoria[category] ?? [];
          const query = inputVal[category] || "";
          const queryNorm = normalizarClaveComparacion(query);

          // Autocompletado contextual SOLO de esta categoría al escribir
          const coincidencias = queryNorm
            ? catalogoCat
                .filter((it) => {
                  const enBase = normalizarClaveComparacion(it.base).includes(
                    queryNorm
                  );
                  const enVar = it.variantes.some((v) =>
                    normalizarClaveComparacion(v).includes(queryNorm)
                  );
                  return enBase || enVar;
                })
                .slice(0, 6)
            : [];

          // Sugerencias disponibles de esta categoría que no están ya elegidas
          const sugerenciasNoElegidas = catalogoCat.filter(
            (it) => !clavesSeleccionadas.has(it.claveBase)
          );
          const abiertas = Boolean(sugerenciasAbiertas[category]);

          return (
            <div
              key={category}
              className="flex flex-col gap-2.5 rounded-xl border border-[#2A2A2E] bg-[#141417] p-3.5"
            >
              <div className="flex items-center justify-between border-b border-[#222226] pb-1.5">
                <span className="font-mono text-[11px] font-bold tracking-wider text-zinc-300 uppercase">
                  {ETIQUETAS_CATEGORIA_STACK[category]}
                </span>
                <span className="font-mono text-[10px] text-zinc-500">
                  {seleccionados.length}
                </span>
              </div>

              {/* Chips seleccionados del proyecto (clic para editar versión/variante) */}
              <div className="flex min-h-[34px] flex-wrap items-center gap-1.5">
                {seleccionados.length === 0 ? (
                  <span className="text-xs text-zinc-600 italic">
                    Sin definir
                  </span>
                ) : (
                  seleccionados.map((item, idx) => {
                    const parsed = parsearTecnologiaStack(item, category);
                    const enEdicion =
                      editandoChip?.categoria === category &&
                      editandoChip?.index === idx;

                    if (enEdicion && editandoChip) {
                      return (
                        <div
                          key={`${item}_${idx}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/50 bg-[#111113] px-2 py-1 text-xs"
                        >
                          <span className="font-semibold text-zinc-200">
                            {editandoChip.base}
                          </span>
                          <input
                            type="text"
                            autoFocus
                            value={editandoChip.variante}
                            onChange={(e) =>
                              setEditandoChip({
                                ...editandoChip,
                                variante: e.target.value,
                              })
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                confirmarVarianteChip();
                              }
                              if (e.key === "Escape") setEditandoChip(null);
                            }}
                            placeholder={
                              category === "comandos"
                                ? "descripción..."
                                : "versión..."
                            }
                            className="w-20 rounded border border-[#2A2A2E] bg-[#18181B] px-1.5 py-0.5 text-[11px] text-zinc-100 outline-none focus:border-emerald-500"
                          />
                          <button
                            type="button"
                            onClick={confirmarVarianteChip}
                            aria-label="Confirmar versión"
                            className="text-emerald-400 hover:text-emerald-300"
                          >
                            <Check className="h-3.5 w-3.5" strokeWidth={2} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditandoChip(null)}
                            aria-label="Cancelar"
                            className="text-zinc-500 hover:text-zinc-200"
                          >
                            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        </div>
                      );
                    }

                    return (
                      <span
                        key={`${item}_${idx}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#2E2E34] bg-[#1B1B1F] px-2 py-1 text-xs text-zinc-200"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setEditandoChip({
                              categoria: category,
                              index: idx,
                              base: parsed.base,
                              variante: parsed.variante ?? "",
                            })
                          }
                          title="Clic para definir o cambiar versión/variante"
                          className="inline-flex items-center gap-1 text-left hover:text-white"
                        >
                          <span className="font-medium">{parsed.base}</span>
                          {parsed.variante && (
                            <span className="py-0.2 rounded bg-emerald-500/15 px-1 font-mono text-[10px] text-emerald-300">
                              {parsed.variante}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeChip(category, idx)}
                          aria-label={`Quitar ${item}`}
                          className="ml-0.5 text-zinc-500 hover:text-red-400"
                        >
                          <X className="h-3 w-3" strokeWidth={2} />
                        </button>
                      </span>
                    );
                  })
                )}
              </div>

              {/* Input rápido con autocompletado por categoría */}
              <div className="relative flex gap-1.5">
                <input
                  type="text"
                  placeholder={
                    category === "comandos"
                      ? "comando: descripción..."
                      : "Ej. Python 3.12 o Next.js..."
                  }
                  value={query}
                  onChange={(e) =>
                    setInputVal((prev) => ({
                      ...prev,
                      [category]: e.target.value,
                    }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addChip(category, query);
                    }
                  }}
                  className="min-h-10 min-w-0 flex-1 rounded-xl border border-[#2A2A2E] bg-[#111113] px-3 text-xs text-zinc-100 placeholder-zinc-600 outline-none focus:border-emerald-500/60"
                />
                <button
                  type="button"
                  onClick={() => addChip(category, query)}
                  aria-label={`Agregar a ${ETIQUETAS_CATEGORIA_STACK[category]}`}
                  className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl border border-[#2A2A2E] bg-[#18181B] text-zinc-300 transition-colors hover:border-emerald-500/40 hover:text-white"
                >
                  <Plus className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>

              {/* Autocompletado filtrado SOLO de esta categoría al escribir */}
              {coincidencias.length > 0 && (
                <div className="flex flex-col gap-1 rounded-lg border border-[#2A2A2E] bg-[#111113] p-1.5">
                  {coincidencias.map((it) => (
                    <div
                      key={it.claveBase}
                      className="flex flex-wrap items-center gap-1"
                    >
                      <button
                        type="button"
                        onClick={() => addChip(category, it.base)}
                        className="rounded px-2 py-1 text-left text-xs font-medium text-zinc-200 hover:bg-[#1E1E22]"
                      >
                        {it.base}
                      </button>
                      {it.variantes.map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() =>
                            addChip(
                              category,
                              formatearEtiquetaTecnologia(it.base, v, category)
                            )
                          }
                          className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300 hover:bg-emerald-500/20"
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              )}

              {/* Sugerencias limpias colapsables SOLO de esta categoría */}
              {sugerenciasNoElegidas.length > 0 && (
                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      setSugerenciasAbiertas((prev) => ({
                        ...prev,
                        [category]: !prev[category],
                      }))
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-300"
                  >
                    {abiertas ? (
                      <ChevronUp className="h-3 w-3" strokeWidth={1.75} />
                    ) : (
                      <ChevronDown className="h-3 w-3" strokeWidth={1.75} />
                    )}
                    <span>Sugerencias ({sugerenciasNoElegidas.length})</span>
                  </button>

                  {abiertas && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {sugerenciasNoElegidas.map((item) => (
                        <div
                          key={item.claveBase}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#26262B] bg-[#111113] px-1.5 py-0.5"
                        >
                          <button
                            type="button"
                            onClick={() => addChip(category, item.base)}
                            className="text-[11px] font-medium text-zinc-300 hover:text-white"
                          >
                            {item.base}
                          </button>
                          {item.variantes.slice(0, 3).map((v) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() =>
                                addChip(
                                  category,
                                  formatearEtiquetaTecnologia(
                                    item.base,
                                    v,
                                    category
                                  )
                                )
                              }
                              className="rounded bg-[#1E1E24] px-1 font-mono text-[10px] text-emerald-400 hover:bg-emerald-500/20"
                              title={`Agregar ${item.base} (${v})`}
                            >
                              {v}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() =>
                              void handleArchivarTag(
                                category,
                                item.claveBase,
                                item.base
                              )
                            }
                            title={`Archivar "${item.base}" de sugerencias`}
                            aria-label={`Archivar ${item.base}`}
                            className="ml-0.5 text-zinc-600 hover:text-amber-400"
                          >
                            <X className="h-2.5 w-2.5" strokeWidth={2} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-5 flex justify-end gap-2 border-t border-[#2A2A2E] pt-4">
        <Button onClick={() => void handleSaveManual()} cargando={guardando}>
          Guardar Stack Tecnológico
        </Button>
      </div>
    </Card>
  );
};
