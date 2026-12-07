"use client";

import React, { useState } from "react";
import { Dialog } from "../dialog";
import { Button } from "../button";
import { Badge } from "../badge";
import { Icono } from "../icons";
import { useToast } from "../../hooks/useToast";
import { GestionarProgresionNivelesUseCase } from "../../../application/use-cases/personal/gestionar-progresion-niveles.use-case";
import {
  ETIQUETA_PARAMETRO_EVALUACION,
  generarNivelDescargaAutomatico,
  generarSiguienteNivelClonado,
  ordenarNiveles,
  PRESETS_REGLAS_NIVEL,
  type DefinicionNivel,
  type EntidadProgresionNiveles,
  type ParametroEvaluacionNivel,
  type ProgresionNiveles,
  type ReglasTransicionNivel,
} from "../../../domain/entidades/progresion-niveles.entity";
import type { PlantillaRutina } from "../../../domain/entidades/rutina.entity";
import { PanelImportarNivelesIA } from "./panel-importar-niveles-ia";
import type { EscaleraIAParseada } from "../../../domain/prompts/generar-prompt-niveles";

const useCase = new GestionarProgresionNivelesUseCase();

const DIAS_SEMANA_UI = [
  { id: 1, label: "Lun" },
  { id: 2, label: "Mar" },
  { id: 3, label: "Mié" },
  { id: 4, label: "Jue" },
  { id: 5, label: "Vie" },
  { id: 6, label: "Sáb" },
  { id: 0, label: "Dom" },
];

export interface ConstructorEscaleraNivelesProps {
  abierto: boolean;
  onCerrar: () => void;
  entidadTipo: EntidadProgresionNiveles;
  entidadId: string;
  nombreEntidad: string;
  unidadDefault?: string;
  existente?: ProgresionNiveles;
  /** Solo para entidadTipo="bloque_entrenamiento": plantillas disponibles para asignar por nivel. */
  plantillasDisponibles?: PlantillaRutina[];
  /** Solo para entidadTipo="rutina": nombres de ejercicios base para pre-poblar el nivel 1. */
  ejerciciosBaseRutina?: {
    ejercicioId: string;
    nombre: string;
    series: number;
    reps?: number;
    pesoKg?: number;
    nivel?: number;
    tiempoSeg?: number;
  }[];
  onGuardado?: (prog: ProgresionNiveles) => void;
}

function crearNivelInicial(
  entidadTipo: EntidadProgresionNiveles,
  unidadDefault?: string,
  ejerciciosBase?: ConstructorEscaleraNivelesProps["ejerciciosBaseRutina"],
  plantillas?: PlantillaRutina[]
): DefinicionNivel {
  if (entidadTipo === "entregable") {
    return {
      nivel: 1,
      titulo: "Nivel 1 — Base",
      diasSemana: [1, 2, 3, 4, 5],
      cantidadPorDia: 1,
      cantidadMinimaDia: 1,
      unidad: unidadDefault || "unidades",
      tipoActividad: "mantenimiento",
    };
  }
  if (entidadTipo === "rutina") {
    return {
      nivel: 1,
      titulo: "Nivel 1 — Base",
      ejercicios: (ejerciciosBase ?? []).map((e) => ({
        ejercicioId: e.ejercicioId,
        nombreEjercicio: e.nombre,
        series: e.series,
        reps: e.reps,
        pesoKg: e.pesoKg,
        nivel: e.nivel,
        tiempoSeg: e.tiempoSeg,
      })),
    };
  }
  return {
    nivel: 1,
    titulo: "Nivel 1 — Base",
    rutinas: (plantillas ?? []).slice(0, 2).map((p, idx) => ({
      plantillaId: p.id,
      nombreRutina: p.nombre,
      diasSemana: idx === 0 ? [1, 4] : [2, 5],
      nivelRutinaSugerido: 1,
    })),
  };
}

export const ConstructorEscaleraNiveles: React.FC<
  ConstructorEscaleraNivelesProps
> = ({
  abierto,
  onCerrar,
  entidadTipo,
  entidadId,
  nombreEntidad,
  unidadDefault,
  existente,
  plantillasDisponibles,
  ejerciciosBaseRutina,
  onGuardado,
}) => {
  const { mostrarToast } = useToast();

  const [niveles, setNiveles] = useState<DefinicionNivel[]>(() =>
    existente && existente.niveles.length > 0
      ? ordenarNiveles(existente.niveles)
      : [
          crearNivelInicial(
            entidadTipo,
            unidadDefault,
            ejerciciosBaseRutina,
            plantillasDisponibles
          ),
        ]
  );

  const [nivelActual, setNivelActual] = useState<number>(
    existente?.nivelActual ?? 1
  );

  const [reglas, setReglas] = useState<ReglasTransicionNivel>(() => {
    if (existente?.reglas) return existente.reglas;
    const base = PRESETS_REGLAS_NIVEL.estandar.reglas;
    if (entidadTipo !== "entregable") {
      return {
        ...base,
        parametrosEvaluacion: ["sesiones_completadas", "series_efectivas"],
      };
    }
    return base;
  });

  const [guardando, setGuardando] = useState(false);
  const [mostrarIA, setMostrarIA] = useState(false);

  const aplicarEscaleraDesdeIA = (parsed: EscaleraIAParseada) => {
    // Resolver nombres exactos a IDs reales para rutinas y bloques
    const nivelesResueltos = parsed.niveles.map((nv) => {
      if (entidadTipo === "rutina" && nv.ejercicios && ejerciciosBaseRutina) {
        return {
          ...nv,
          ejercicios: nv.ejercicios.map((ej) => {
            const match = ejerciciosBaseRutina.find(
              (b) =>
                b.nombre.toLowerCase().trim() ===
                (ej.nombreEjercicio ?? "").toLowerCase().trim()
            );
            return match ? { ...ej, ejercicioId: match.ejercicioId } : ej;
          }),
        };
      }
      if (
        entidadTipo === "bloque_entrenamiento" &&
        nv.rutinas &&
        plantillasDisponibles
      ) {
        return {
          ...nv,
          rutinas: nv.rutinas.map((r) => {
            const match = plantillasDisponibles.find(
              (p) =>
                p.nombre.toLowerCase().trim() ===
                (r.nombreRutina ?? "").toLowerCase().trim()
            );
            return match
              ? { ...r, plantillaId: match.id, nombreRutina: match.nombre }
              : r;
          }),
        };
      }
      return nv;
    });

    setNiveles(ordenarNiveles(nivelesResueltos));
    setNivelActual(parsed.nivelActual);
    if (parsed.reglas) setReglas(parsed.reglas);
    setMostrarIA(false);
  };

  const tieneDescarga = niveles.some((n) => n.nivel === 0 || n.esDescarga);

  const agregarSiguienteNivel = () => {
    const noDescarga = niveles.filter((n) => !n.esDescarga && n.nivel > 0);
    const ultimo =
      noDescarga[noDescarga.length - 1] ??
      crearNivelInicial(
        entidadTipo,
        unidadDefault,
        ejerciciosBaseRutina,
        plantillasDisponibles
      );
    const nuevo = generarSiguienteNivelClonado(ultimo, entidadTipo);
    setNiveles((prev) => ordenarNiveles([...prev, nuevo]));
  };

  const agregarNivelDescarga = () => {
    if (tieneDescarga) return;
    const base =
      niveles.find((n) => n.nivel === 1) ??
      niveles[0] ??
      crearNivelInicial(
        entidadTipo,
        unidadDefault,
        ejerciciosBaseRutina,
        plantillasDisponibles
      );
    const descarga = generarNivelDescargaAutomatico(base, entidadTipo, 0.6);
    setNiveles((prev) => ordenarNiveles([descarga, ...prev]));
  };

  const eliminarNivel = (numNivel: number) => {
    if (niveles.length <= 1) {
      mostrarToast("Tenés que dejar al menos 1 nivel.", "error");
      return;
    }
    setNiveles((prev) => prev.filter((n) => n.nivel !== numNivel));
    if (nivelActual === numNivel) {
      const primero = niveles.find((n) => n.nivel !== numNivel);
      if (primero) setNivelActual(primero.nivel);
    }
  };

  const actualizarNivel = (
    numNivel: number,
    patch: Partial<DefinicionNivel>
  ) => {
    setNiveles((prev) =>
      prev.map((n) => (n.nivel === numNivel ? { ...n, ...patch } : n))
    );
  };

  const toggleDiaNivel = (numNivel: number, dia: number) => {
    const target = niveles.find((n) => n.nivel === numNivel);
    if (!target) return;
    const actual = target.diasSemana ?? [];
    const nuevo = actual.includes(dia)
      ? actual.filter((d) => d !== dia)
      : [...actual, dia];
    if (nuevo.length === 0) return;
    actualizarNivel(numNivel, { diasSemana: nuevo });
  };

  const toggleParametro = (param: ParametroEvaluacionNivel) => {
    setReglas((prev) => {
      const existe = prev.parametrosEvaluacion.includes(param);
      const next = existe
        ? prev.parametrosEvaluacion.filter((p) => p !== param)
        : [...prev.parametrosEvaluacion, param];
      if (next.length === 0) return prev;
      return { ...prev, parametrosEvaluacion: next };
    });
  };

  const aplicarPreset = (key: keyof typeof PRESETS_REGLAS_NIVEL) => {
    const preset = PRESETS_REGLAS_NIVEL[key].reglas;
    setReglas({
      ...preset,
      parametrosEvaluacion:
        entidadTipo === "entregable"
          ? preset.parametrosEvaluacion
          : reglas.parametrosEvaluacion,
    });
  };

  const guardar = async () => {
    setGuardando(true);
    const res = await useCase.guardarEscalera({
      id: existente?.id,
      entidadTipo,
      entidadId,
      nombre: nombreEntidad,
      nivelActual,
      niveles,
      reglas,
    });
    setGuardando(false);
    if (!res.ok) {
      mostrarToast(res.error?.mensaje ?? "No se pudo guardar.", "error");
      return;
    }
    mostrarToast(
      `Escalera de niveles guardada para "${nombreEntidad}" (${niveles.length} niveles).`,
      "exito"
    );
    onGuardado?.(res.valor!);
    onCerrar();
  };

  const parametrosDisponibles: ParametroEvaluacionNivel[] =
    entidadTipo === "entregable"
      ? [
          "cumplimiento_ponderado",
          "actividades_completadas",
          "cumplimiento_minimos",
        ]
      : [
          "sesiones_completadas",
          "series_efectivas",
          "volumen_carga",
          "cumplimiento_ponderado",
          "cumplimiento_minimos",
        ];

  return (
    <Dialog
      abierto={abierto}
      onClose={onCerrar}
      titulo={`Escalera de Niveles — ${nombreEntidad}`}
      maxWidth="4xl"
    >
      <div className="flex flex-col gap-4 text-xs text-zinc-300">
        {/* Toggle rápido Manual vs Asistente IA Modular */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-zinc-400">
            Podés armar los niveles manualmente en 1 clic o generarlos por
            partes con tu IA (JSON chico).
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setMostrarIA(!mostrarIA)}
            className="border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20"
          >
            {mostrarIA
              ? "Ocultar Asistente IA"
              : "✨ Armar / Importar con IA (JSON)"}
          </Button>
        </div>

        {mostrarIA && (
          <PanelImportarNivelesIA
            entidadTipo={entidadTipo}
            nombreEntidad={nombreEntidad}
            unidadDefault={unidadDefault}
            ejerciciosBaseRutina={ejerciciosBaseRutina}
            rutinasDisponiblesNombres={plantillasDisponibles?.map(
              (p) => p.nombre
            )}
            onAplicarEscalera={aplicarEscaleraDesdeIA}
          />
        )}

        {/* 1. Reglas Multi-% y Parámetros de Evaluación */}
        <div className="flex flex-col gap-3 rounded-xl border border-[#2A2A2E] bg-[#0E0E10] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-zinc-100">
              1. Reglas de Avance (% y Condiciones — nunca bloquean, siempre
              advierten)
            </span>
            <div className="flex flex-wrap gap-1">
              {(
                Object.keys(PRESETS_REGLAS_NIVEL) as Array<
                  keyof typeof PRESETS_REGLAS_NIVEL
                >
              ).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => aplicarPreset(k)}
                  className="rounded-lg border border-zinc-800 bg-[#18181B] px-2 py-1 text-[10px] font-semibold text-zinc-300 hover:border-emerald-500/40 hover:text-emerald-300"
                >
                  {k === "estandar"
                    ? "80/60/40"
                    : k === "exigente"
                      ? "85/70/50 (x2)"
                      : k === "flexible"
                        ? "70/50/30"
                        : "4 Rangos RPG"}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-emerald-400">
                % Subir Nivel (≥)
              </span>
              <input
                type="number"
                min={10}
                max={100}
                value={reglas.umbralSubir}
                onChange={(e) =>
                  setReglas({
                    ...reglas,
                    umbralSubir: Math.max(
                      10,
                      Math.min(100, Number(e.target.value) || 80)
                    ),
                  })
                }
                className="rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2 py-1.5 text-zinc-100"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-sky-400">% Mantener (≥)</span>
              <input
                type="number"
                min={0}
                max={100}
                value={reglas.umbralMantener}
                onChange={(e) =>
                  setReglas({
                    ...reglas,
                    umbralMantener: Math.max(
                      0,
                      Math.min(100, Number(e.target.value) || 60)
                    ),
                  })
                }
                className="rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2 py-1.5 text-zinc-100"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-amber-400">
                % Sugerir Bajar (&lt;)
              </span>
              <input
                type="number"
                min={0}
                max={100}
                value={reglas.umbralBajar}
                onChange={(e) =>
                  setReglas({
                    ...reglas,
                    umbralBajar: Math.max(
                      0,
                      Math.min(100, Number(e.target.value) || 40)
                    ),
                  })
                }
                className="rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2 py-1.5 text-zinc-100"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-zinc-400">
                Semanas p/ subir
              </span>
              <input
                type="number"
                min={1}
                max={8}
                value={reglas.semanasParaSubir}
                onChange={(e) =>
                  setReglas({
                    ...reglas,
                    semanasParaSubir: Math.max(
                      1,
                      Math.min(8, Number(e.target.value) || 1)
                    ),
                  })
                }
                className="rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2 py-1.5 text-zinc-100"
              />
            </label>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] text-zinc-400">
              Parámetros que cuentan para el % semanal:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {parametrosDisponibles.map((param) => {
                const activo = reglas.parametrosEvaluacion.includes(param);
                return (
                  <button
                    key={param}
                    type="button"
                    onClick={() => toggleParametro(param)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-all ${
                      activo
                        ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                        : "border-[#2A2A2E] bg-[#18181B] text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {activo ? "✓ " : ""}
                    {ETIQUETA_PARAMETRO_EVALUACION[param]}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 2. Niveles configurados */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-zinc-100">
              2. Niveles de la Escalera (Sin fechas fijas — solo días y carga)
            </span>
            <div className="flex flex-wrap gap-2">
              {!tieneDescarga && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={agregarNivelDescarga}
                >
                  🔋 Auto-generar Nv. 0 (Descarga 60%)
                </Button>
              )}
              <Button size="sm" onClick={agregarSiguienteNivel}>
                + Siguiente Nivel
              </Button>
            </div>
          </div>

          <div className="flex max-h-[380px] flex-col gap-2.5 overflow-y-auto pr-1">
            {niveles.map((nv) => {
              const esActual = nivelActual === nv.nivel;
              return (
                <div
                  key={nv.nivel}
                  className={`flex flex-col gap-2.5 rounded-xl border p-3 ${
                    nv.esDescarga || nv.nivel === 0
                      ? "border-sky-500/30 bg-sky-500/5"
                      : esActual
                        ? "border-emerald-500/40 bg-emerald-500/5"
                        : "border-[#2A2A2E] bg-[#141417]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge
                        color={
                          nv.esDescarga || nv.nivel === 0
                            ? "sky"
                            : esActual
                              ? "emerald"
                              : "zinc"
                        }
                      >
                        Nv. {nv.nivel}
                      </Badge>
                      <input
                        type="text"
                        value={nv.titulo}
                        onChange={(e) =>
                          actualizarNivel(nv.nivel, { titulo: e.target.value })
                        }
                        className="rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 font-bold text-zinc-100 focus:border-[#2A2A2E] focus:bg-[#18181B] focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setNivelActual(nv.nivel)}
                        className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${
                          esActual
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "border border-[#2A2A2E] text-zinc-400 hover:text-white"
                        }`}
                      >
                        {esActual ? "★ Nivel actual" : "Marcar como actual"}
                      </button>
                      <button
                        type="button"
                        onClick={() => eliminarNivel(nv.nivel)}
                        className="rounded p-1 text-zinc-500 hover:bg-red-500/10 hover:text-red-400"
                        title="Eliminar nivel"
                      >
                        <Icono.Trash className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Controles específicos para Entregable Personal */}
                  {entidadTipo === "entregable" && (
                    <div className="flex flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-zinc-500">Días:</span>
                        {DIAS_SEMANA_UI.map((d) => {
                          const activo = (nv.diasSemana ?? []).includes(d.id);
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() => toggleDiaNivel(nv.nivel, d.id)}
                              className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition-all ${
                                activo
                                  ? "bg-emerald-500 text-zinc-950"
                                  : "border border-[#2A2A2E] bg-[#18181B] text-zinc-400"
                              }`}
                            >
                              {d.label}
                            </button>
                          );
                        })}
                        <span className="ml-auto font-mono text-[10px] text-zinc-400">
                          Total semanal:{" "}
                          <strong className="text-zinc-200">
                            {(nv.diasSemana?.length ?? 0) *
                              (nv.cantidadPorDia ?? 1)}{" "}
                            {nv.unidad || ""}
                          </strong>
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <label className="flex flex-col gap-0.5">
                          <span className="text-[10px] text-zinc-500">
                            Cant. por día
                          </span>
                          <input
                            type="number"
                            min={1}
                            value={nv.cantidadPorDia ?? ""}
                            onChange={(e) =>
                              actualizarNivel(nv.nivel, {
                                cantidadPorDia: e.target.value
                                  ? Math.max(1, Number(e.target.value))
                                  : undefined,
                              })
                            }
                            className="rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2 py-1 text-zinc-100"
                          />
                        </label>
                        <label className="flex flex-col gap-0.5">
                          <span className="text-[10px] text-zinc-500">
                            Mínimo diario
                          </span>
                          <input
                            type="number"
                            min={0}
                            value={nv.cantidadMinimaDia ?? ""}
                            onChange={(e) =>
                              actualizarNivel(nv.nivel, {
                                cantidadMinimaDia: e.target.value
                                  ? Math.max(0, Number(e.target.value))
                                  : undefined,
                              })
                            }
                            className="rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2 py-1 text-zinc-100"
                          />
                        </label>
                        <label className="flex flex-col gap-0.5">
                          <span className="text-[10px] text-zinc-500">
                            Unidad
                          </span>
                          <input
                            type="text"
                            value={nv.unidad ?? ""}
                            onChange={(e) =>
                              actualizarNivel(nv.nivel, {
                                unidad: e.target.value,
                              })
                            }
                            placeholder="contactos, hs..."
                            className="rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2 py-1 text-zinc-100"
                          />
                        </label>
                        <label className="flex flex-col gap-0.5">
                          <span className="text-[10px] text-zinc-500">
                            Prioridad / Tipo
                          </span>
                          <select
                            value={nv.tipoActividad ?? "mantenimiento"}
                            onChange={(e) =>
                              actualizarNivel(nv.nivel, {
                                tipoActividad: e.target.value as
                                  "enfoque" | "mantenimiento",
                              })
                            }
                            className="rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2 py-1 text-zinc-100"
                          >
                            <option value="mantenimiento">Mantenimiento</option>
                            <option value="enfoque">Enfoque (Principal)</option>
                          </select>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Controles específicos para Rutina de Entrenamiento */}
                  {entidadTipo === "rutina" && (
                    <div className="flex flex-col gap-1.5">
                      {(nv.ejercicios ?? []).length === 0 ? (
                        <p className="text-[11px] text-zinc-500">
                          {nv.esDescarga
                            ? `Descarga automática al ${Math.round((nv.factorDescarga ?? 0.65) * 100)}% del volumen/carga base.`
                            : "Usará la estructura base de la rutina (o podés cargar overrides con IA/JSON)."}
                        </p>
                      ) : (
                        <div className="flex flex-col gap-1">
                          {(nv.ejercicios ?? []).map((ej, idx) => (
                            <div
                              key={`${ej.ejercicioId ?? ej.nombreEjercicio}-${idx}`}
                              className="grid grid-cols-12 items-center gap-1.5 rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2 py-1"
                            >
                              <span className="col-span-4 truncate font-medium text-zinc-200">
                                {ej.nombreEjercicio ?? ej.ejercicioId}
                              </span>
                              <input
                                type="number"
                                min={1}
                                value={ej.series ?? ""}
                                placeholder="Ser"
                                title="Series"
                                onChange={(e) => {
                                  const next = [...(nv.ejercicios ?? [])];
                                  next[idx] = {
                                    ...next[idx],
                                    series: e.target.value
                                      ? Number(e.target.value)
                                      : undefined,
                                  };
                                  actualizarNivel(nv.nivel, {
                                    ejercicios: next,
                                  });
                                }}
                                className="col-span-2 rounded border border-zinc-800 bg-[#0E0E10] px-1.5 py-0.5 text-center text-zinc-100"
                              />
                              <input
                                type="number"
                                min={1}
                                value={ej.reps ?? ""}
                                placeholder="Reps"
                                title="Repeticiones o seg"
                                onChange={(e) => {
                                  const next = [...(nv.ejercicios ?? [])];
                                  next[idx] = {
                                    ...next[idx],
                                    reps: e.target.value
                                      ? Number(e.target.value)
                                      : undefined,
                                  };
                                  actualizarNivel(nv.nivel, {
                                    ejercicios: next,
                                  });
                                }}
                                className="col-span-2 rounded border border-zinc-800 bg-[#0E0E10] px-1.5 py-0.5 text-center text-zinc-100"
                              />
                              <input
                                type="number"
                                min={0}
                                step="0.5"
                                value={ej.pesoKg ?? ""}
                                placeholder="Kg"
                                title="Peso (kg)"
                                onChange={(e) => {
                                  const next = [...(nv.ejercicios ?? [])];
                                  next[idx] = {
                                    ...next[idx],
                                    pesoKg: e.target.value
                                      ? Number(e.target.value)
                                      : undefined,
                                  };
                                  actualizarNivel(nv.nivel, {
                                    ejercicios: next,
                                  });
                                }}
                                className="col-span-2 rounded border border-zinc-800 bg-[#0E0E10] px-1.5 py-0.5 text-center text-zinc-100"
                              />
                              <input
                                type="number"
                                min={0}
                                value={ej.nivel ?? ""}
                                placeholder="Dif"
                                title="Nivel de escalera del ejercicio"
                                onChange={(e) => {
                                  const next = [...(nv.ejercicios ?? [])];
                                  next[idx] = {
                                    ...next[idx],
                                    nivel: e.target.value
                                      ? Number(e.target.value)
                                      : undefined,
                                  };
                                  actualizarNivel(nv.nivel, {
                                    ejercicios: next,
                                  });
                                }}
                                className="col-span-2 rounded border border-zinc-800 bg-[#0E0E10] px-1.5 py-0.5 text-center text-zinc-100"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Controles específicos para Bloque de Entrenamiento */}
                  {entidadTipo === "bloque_entrenamiento" && (
                    <div className="flex flex-col gap-1.5">
                      {(nv.rutinas ?? []).map((rut, idx) => (
                        <div
                          key={`${rut.plantillaId ?? idx}`}
                          className="flex flex-wrap items-center gap-2 rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2.5 py-1.5"
                        >
                          <select
                            value={rut.plantillaId ?? ""}
                            onChange={(e) => {
                              const pl = plantillasDisponibles?.find(
                                (p) => p.id === e.target.value
                              );
                              const next = [...(nv.rutinas ?? [])];
                              next[idx] = {
                                ...next[idx],
                                plantillaId: e.target.value,
                                nombreRutina: pl?.nombre,
                              };
                              actualizarNivel(nv.nivel, { rutinas: next });
                            }}
                            className="rounded border border-zinc-800 bg-[#0E0E10] px-2 py-1 text-zinc-100"
                          >
                            <option value="">Elegir rutina...</option>
                            {(plantillasDisponibles ?? []).map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.nombre}
                              </option>
                            ))}
                          </select>

                          <div className="flex gap-1">
                            {DIAS_SEMANA_UI.map((d) => {
                              const on = rut.diasSemana.includes(d.id);
                              return (
                                <button
                                  key={d.id}
                                  type="button"
                                  onClick={() => {
                                    const next = [...(nv.rutinas ?? [])];
                                    const dias = on
                                      ? rut.diasSemana.filter((x) => x !== d.id)
                                      : [...rut.diasSemana, d.id];
                                    if (dias.length === 0) return;
                                    next[idx] = {
                                      ...next[idx],
                                      diasSemana: dias,
                                    };
                                    actualizarNivel(nv.nivel, {
                                      rutinas: next,
                                    });
                                  }}
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                    on
                                      ? "bg-emerald-500 text-zinc-950"
                                      : "bg-zinc-900 text-zinc-500"
                                  }`}
                                >
                                  {d.label}
                                </button>
                              );
                            })}
                          </div>

                          <label className="ml-auto flex items-center gap-1 text-[10px] text-zinc-400">
                            Nv. rutina:
                            <input
                              type="number"
                              min={0}
                              value={rut.nivelRutinaSugerido ?? 1}
                              onChange={(e) => {
                                const next = [...(nv.rutinas ?? [])];
                                next[idx] = {
                                  ...next[idx],
                                  nivelRutinaSugerido: Math.max(
                                    0,
                                    Number(e.target.value) || 0
                                  ),
                                };
                                actualizarNivel(nv.nivel, { rutinas: next });
                              }}
                              className="w-12 rounded border border-zinc-800 bg-[#0E0E10] px-1 py-0.5 text-center text-zinc-100"
                            />
                          </label>

                          <button
                            type="button"
                            onClick={() => {
                              const next = (nv.rutinas ?? []).filter(
                                (_, k) => k !== idx
                              );
                              actualizarNivel(nv.nivel, { rutinas: next });
                            }}
                            className="text-zinc-500 hover:text-red-400"
                          >
                            <Icono.Trash className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}

                      {(plantillasDisponibles ?? []).length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const primera = plantillasDisponibles![0];
                            actualizarNivel(nv.nivel, {
                              rutinas: [
                                ...(nv.rutinas ?? []),
                                {
                                  plantillaId: primera.id,
                                  nombreRutina: primera.nombre,
                                  diasSemana: [1, 3, 5],
                                  nivelRutinaSugerido: nv.esDescarga
                                    ? 0
                                    : nv.nivel,
                                },
                              ],
                            });
                          }}
                          className="self-start rounded-lg border border-dashed border-zinc-700 px-2.5 py-1 text-[11px] font-semibold text-zinc-400 hover:border-emerald-500/40 hover:text-emerald-300"
                        >
                          + Agregar rutina a este nivel
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Botones finales */}
        <div className="flex items-center justify-end gap-2 border-t border-[#2A2A2E] pt-3">
          <Button variant="ghost" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button onClick={guardar} cargando={guardando}>
            Guardar Escalera de Niveles
          </Button>
        </div>
      </div>
    </Dialog>
  );
};
