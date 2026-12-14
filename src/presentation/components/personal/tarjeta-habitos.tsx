"use client";

import React, { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Activity,
  Check,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Flame,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { db } from "../../../offline/dexie/db";
import { Button } from "../button";
import { useToast } from "../../hooks/useToast";
import { GestionarHabitosUseCase } from "../../../application/use-cases/personal/gestionar-habitos.use-case";
import { SelectorEtiquetas } from "../contacto-frio/selector-etiquetas";
import {
  aplicaHoy,
  calcularRachaHabito,
  calcularResumenSemanalHabito,
  diasDeSemanaDesdeLunes,
  esCumplidoHabito,
  FRECUENCIAS_HABITO,
  requiereMinimoObligatorio,
  type FrecuenciaHabito,
  type HabitoDefinicion,
  type HabitoRegistro,
  type NivelHabito,
} from "../../../domain/entidades/habitos.entity";
import {
  lunesDeLaSemana,
  obtenerDiaTareaHoy,
  sumarDias,
} from "../../../domain/entidades/personal.entity";

const useCase = new GestionarHabitosUseCase();
const SIN_HABITOS: HabitoDefinicion[] = [];
const SIN_REGISTROS: HabitoRegistro[] = [];

const NIVELES_CUMPLIDOS = ["MIN", "MED", "MAX"] as const;
type NivelCumplido = (typeof NIVELES_CUMPLIDOS)[number];

const DESCRIPCION_NIVEL: Record<
  NivelCumplido,
  (h: HabitoDefinicion) => string
> = {
  MIN: (h) => h.descripcionMin,
  MED: (h) => h.descripcionMed,
  MAX: (h) => h.descripcionMax,
};

const ETIQUETA_FRECUENCIA: Record<FrecuenciaHabito, string> = {
  diaria: "Todos los días",
  dias_especificos: "Días específicos",
};

const DIAS_SEMANA_FORM = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const LETRAS_LUN_DOM = ["L", "M", "X", "J", "V", "S", "D"];
const NOMBRES_LUN_DOM = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const MESES_CORTOS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

function formatearDiaCorto(iso: string): string {
  const [, mes, dia] = iso.split("-").map(Number);
  return `${dia} ${MESES_CORTOS[(mes || 1) - 1] ?? ""}`;
}

function numeroDeDia(iso: string): number {
  return Number(iso.split("-")[2] || 0);
}

function estiloCeldaNivel(
  nivel: NivelHabito | undefined,
  bloqueadoHoy: boolean
): string {
  if (nivel === "MAX") {
    return "border-emerald-400 bg-emerald-400 text-zinc-950 font-extrabold";
  }
  if (nivel === "MED") {
    return "border-emerald-500/70 bg-emerald-500/45 text-emerald-50 font-bold";
  }
  if (nivel === "MIN") {
    return "border-emerald-500/45 bg-emerald-500/20 text-emerald-300 font-bold";
  }
  if (nivel === "NO_CUMPLIDO") {
    return "border-rose-500/40 bg-rose-500/10 text-rose-400 font-bold";
  }
  if (bloqueadoHoy) {
    return "animate-pulse border-red-500/50 bg-red-500/10 text-red-300 hover:border-red-400";
  }
  return "border-[#2A2A2E] bg-[#111113] text-zinc-500 hover:border-zinc-500 hover:text-zinc-200";
}

const FormularioNuevoHabito: React.FC = () => {
  const { mostrarToast } = useToast();
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [descripcionMin, setDescripcionMin] = useState("");
  const [descripcionMed, setDescripcionMed] = useState("");
  const [descripcionMax, setDescripcionMax] = useState("");
  const [frecuencia, setFrecuencia] = useState<FrecuenciaHabito>("diaria");
  const [diasSemana, setDiasSemana] = useState<number[]>([1, 2, 3, 4, 5]);
  const [etiquetasArea, setEtiquetasArea] = useState<string[]>([]);
  const [guardando, setGuardando] = useState(false);

  const toggleDia = (dia: number) => {
    setDiasSemana((prev) =>
      prev.includes(dia) ? prev.filter((d) => d !== dia) : [...prev, dia]
    );
  };

  const crear = async () => {
    setGuardando(true);
    const res = await useCase.crearHabito({
      nombre,
      descripcionMin,
      descripcionMed,
      descripcionMax,
      area: "ambas",
      frecuencia,
      diasSemana: frecuencia === "dias_especificos" ? diasSemana : undefined,
      etiquetaArea: etiquetasArea[0],
    });
    setGuardando(false);
    if (res.ok) {
      setNombre("");
      setDescripcionMin("");
      setDescripcionMed("");
      setDescripcionMax("");
      setFrecuencia("diaria");
      setDiasSemana([1, 2, 3, 4, 5]);
      setEtiquetasArea([]);
      setAbierto(false);
      mostrarToast("Hábito creado.", "exito");
    } else {
      mostrarToast(res.error!.mensaje, "error");
    }
  };

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#2A2A2E] p-3 text-xs font-bold text-zinc-500 uppercase transition-colors hover:border-zinc-600 hover:text-zinc-200"
      >
        <Plus className="h-3.5 w-3.5" strokeWidth={2} />
        Nuevo hábito
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] p-3.5">
      <input
        value={nombre}
        onChange={(e) => setNombre(e.target.value)}
        placeholder="Nombre del hábito (ej. Caminar, Leer, Prospección)"
        className="min-h-10 rounded-lg border border-[#2A2A2E] bg-[#111113] px-3 py-1.5 text-sm text-zinc-200 outline-none focus:border-emerald-500/40"
      />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <input
          value={descripcionMin}
          onChange={(e) => setDescripcionMin(e.target.value)}
          placeholder="Nivel MIN (siempre alcanzable)"
          className="min-h-10 rounded-lg border border-[#2A2A2E] bg-[#111113] px-3 py-1.5 text-xs text-zinc-200 outline-none focus:border-emerald-500/40"
        />
        <input
          value={descripcionMed}
          onChange={(e) => setDescripcionMed(e.target.value)}
          placeholder="Nivel MED (estándar)"
          className="min-h-10 rounded-lg border border-[#2A2A2E] bg-[#111113] px-3 py-1.5 text-xs text-zinc-200 outline-none focus:border-emerald-500/40"
        />
        <input
          value={descripcionMax}
          onChange={(e) => setDescripcionMax(e.target.value)}
          placeholder="Nivel MAX (día óptimo)"
          className="min-h-10 rounded-lg border border-[#2A2A2E] bg-[#111113] px-3 py-1.5 text-xs text-zinc-200 outline-none focus:border-emerald-500/40"
        />
      </div>

      <div className="flex flex-col gap-1.5 border-t border-[#2A2A2E] pt-2">
        <span className="text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
          Frecuencia
        </span>
        <div className="flex flex-wrap gap-1.5">
          {FRECUENCIAS_HABITO.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFrecuencia(f)}
              className={`min-h-9 rounded-lg border px-2.5 py-1 text-xs font-bold uppercase transition-all ${
                frecuencia === f
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                  : "border-[#2A2A2E] text-zinc-500 hover:text-zinc-300"
              }`}
            >
              {ETIQUETA_FRECUENCIA[f]}
            </button>
          ))}
        </div>
        {frecuencia === "dias_especificos" && (
          <div className="grid grid-cols-7 gap-1">
            {DIAS_SEMANA_FORM.map((label, dia) => (
              <button
                key={dia}
                type="button"
                onClick={() => toggleDia(dia)}
                className={`min-h-9 rounded-lg border text-[11px] font-bold uppercase transition-all ${
                  diasSemana.includes(dia)
                    ? "border-emerald-500/40 bg-emerald-500 text-zinc-950"
                    : "border-[#2A2A2E] text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <SelectorEtiquetas
        label="Área (opcional)"
        categoria="area_personal"
        value={etiquetasArea}
        onChange={(v) => setEtiquetasArea(v.slice(-1))}
      />

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={() => setAbierto(false)}
          className="min-h-9 rounded-lg px-3 text-xs font-bold text-zinc-500 uppercase hover:text-zinc-300"
        >
          Cancelar
        </button>
        <Button
          onClick={() => void crear()}
          cargando={guardando}
          disabled={
            !nombre || !descripcionMin || !descripcionMed || !descripcionMax
          }
        >
          Crear hábito
        </Button>
      </div>
    </div>
  );
};

/**
 * El Acordeón — Vista Habit Tracker Semanal + Vista Hoy:
 * Respeta 100% la mecánica actual (MIN / MED / MAX / NO_CUMPLIDO, `aplicaHoy`,
 * regla "No Fallar Dos Veces"), permitiendo ver y marcar fácilmente cada día
 * de la semana (y semanas anteriores) en 1 o 2 toques desde PC o celular.
 */
export const TarjetaHabitos: React.FC = () => {
  const { mostrarToast } = useToast();
  const hoy = obtenerDiaTareaHoy();
  const ayer = sumarDias(hoy, -1);
  const lunesActual = lunesDeLaSemana(hoy);

  const [vista, setVista] = useState<"tracker" | "hoy">("tracker");
  const [offsetSemanas, setOffsetSemanas] = useState(0);
  const [celdaActiva, setCeldaActiva] = useState<{
    habitoId: string;
    dia: string;
  } | null>(null);
  const [confirmandoArchivarId, setConfirmandoArchivarId] = useState<
    string | null
  >(null);

  const todosHabitos =
    useLiveQuery(() => db.habito_definicion.toArray(), []) ?? SIN_HABITOS;
  const todosRegistros =
    useLiveQuery(() => db.habito_registro.toArray(), []) ?? SIN_REGISTROS;

  const habitosActivos = todosHabitos.filter((h) => h.activo);
  const lunesMostrado = sumarDias(lunesActual, offsetSemanas * 7);
  const diasSemana = diasDeSemanaDesdeLunes(lunesMostrado);

  // Mapa rápido habitoId -> (diaTarea -> HabitoRegistro)
  const registrosPorHabito = new Map<string, Map<string, HabitoRegistro>>();
  for (const r of todosRegistros) {
    let porDia = registrosPorHabito.get(r.habitoId);
    if (!porDia) {
      porDia = new Map();
      registrosPorHabito.set(r.habitoId, porDia);
    }
    porDia.set(r.diaTarea, r);
  }

  // Resumen global de la semana mostrada
  let totalCumplidosSemana = 0;
  let totalAplicablesSemana = 0;
  for (const h of habitosActivos) {
    const porDia = registrosPorHabito.get(h.id) ?? new Map();
    const res = calcularResumenSemanalHabito(h, porDia, diasSemana, hoy);
    totalCumplidosSemana += res.cumplidos;
    totalAplicablesSemana += res.aplicables;
  }
  const resumenGlobalSemana = {
    cumplidos: totalCumplidosSemana,
    aplicables: totalAplicablesSemana,
    porcentaje:
      totalAplicablesSemana > 0
        ? Math.round((totalCumplidosSemana / totalAplicablesSemana) * 100)
        : null,
  };

  const registrarNivelDia = async (
    habitoId: string,
    dia: string,
    nivel: NivelHabito
  ) => {
    const res = await useCase.registrarNivel({
      habitoId,
      diaTarea: dia,
      nivelEjecutado: nivel,
    });
    if (!res.ok) {
      mostrarToast(res.error!.mensaje, "error");
      return;
    }
    setCeldaActiva(null);
  };

  const limpiarDia = async (habitoId: string, dia: string) => {
    const res = await useCase.eliminarRegistro(habitoId, dia);
    if (!res.ok) {
      mostrarToast(res.error!.mensaje, "error");
      return;
    }
    setCeldaActiva(null);
  };

  // Toggle rápido de HOY en 1 toque (cumplido MED <-> limpiar)
  const toggleRapidoHoy = async (habito: HabitoDefinicion) => {
    if (!aplicaHoy(habito, hoy)) return;
    const regHoy = registrosPorHabito.get(habito.id)?.get(hoy);
    if (regHoy && esCumplidoHabito(regHoy.nivelEjecutado)) {
      await limpiarDia(habito.id, hoy);
    } else {
      await registrarNivelDia(habito.id, hoy, "MED");
    }
  };

  const handleArchivarHabito = async (habitoId: string) => {
    const res = await useCase.desactivarHabito(habitoId);
    if (!res.ok) {
      mostrarToast(res.error!.mensaje, "error");
      return;
    }
    setConfirmandoArchivarId(null);
    if (celdaActiva?.habitoId === habitoId) setCeldaActiva(null);
    mostrarToast("Hábito archivado.", "info");
  };

  const habitosDeHoy = habitosActivos.filter((h) => aplicaHoy(h, hoy));

  const etiquetaRangoSemana = `${formatearDiaCorto(diasSemana[0])} – ${formatearDiaCorto(diasSemana[6])}`;

  return (
    <div className="flex flex-col gap-3.5 rounded-2xl border border-[#2A2A2E] bg-[#18181B] p-4">
      {/* Encabezado: Título, % semanal y switcher Tracker / Hoy */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Activity className="h-4 w-4 text-emerald-400" strokeWidth={1.75} />
          <h3 className="text-xs font-bold tracking-wider text-zinc-200 uppercase">
            Hábitos — Habit Tracker
          </h3>
          {resumenGlobalSemana.porcentaje !== null && (
            <span
              className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold ${
                resumenGlobalSemana.porcentaje >= 80
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-amber-500/35 bg-amber-500/10 text-amber-300"
              }`}
            >
              {resumenGlobalSemana.porcentaje}% ({resumenGlobalSemana.cumplidos}
              /{resumenGlobalSemana.aplicables})
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-[#2A2A2E] bg-[#111113] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setVista("tracker")}
              className={`min-h-8 rounded-md px-2.5 font-semibold transition-colors ${
                vista === "tracker"
                  ? "bg-emerald-500 text-zinc-950"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Tracker
            </button>
            <button
              type="button"
              onClick={() => setVista("hoy")}
              className={`min-h-8 rounded-md px-2.5 font-semibold transition-colors ${
                vista === "hoy"
                  ? "bg-emerald-500 text-zinc-950"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Solo hoy
            </button>
          </div>
        </div>
      </div>

      {/* Navegación de semana en modo Tracker */}
      {vista === "tracker" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#242428] bg-[#111113] px-2.5 py-1.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setOffsetSemanas((s) => s - 1);
                setCeldaActiva(null);
              }}
              aria-label="Semana anterior"
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-[#1E1E22] hover:text-zinc-100"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <span className="px-1 font-mono text-xs font-semibold text-zinc-200">
              {offsetSemanas === 0 ? "Esta semana · " : ""}
              {etiquetaRangoSemana}
            </span>
            <button
              type="button"
              onClick={() => {
                setOffsetSemanas((s) => Math.min(0, s + 1));
                setCeldaActiva(null);
              }}
              disabled={offsetSemanas >= 0}
              aria-label="Semana siguiente"
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-[#1E1E22] hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>

          {offsetSemanas !== 0 && (
            <button
              type="button"
              onClick={() => {
                setOffsetSemanas(0);
                setCeldaActiva(null);
              }}
              className="min-h-8 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
            >
              Volver a hoy
            </button>
          )}
        </div>
      )}

      {/* ================= VISTA 1: HABIT TRACKER SEMANAL ================= */}
      {vista === "tracker" && (
        <div className="flex flex-col gap-2">
          {/* Cabecera de columnas en Desktop */}
          {habitosActivos.length > 0 && (
            <div className="hidden grid-cols-[minmax(0,1fr)_repeat(7,44px)_52px] items-center gap-1.5 px-3 text-center sm:grid">
              <span className="text-left text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                Hábito
              </span>
              {diasSemana.map((dia, i) => {
                const esHoy = dia === hoy;
                return (
                  <div
                    key={dia}
                    className={`flex flex-col items-center rounded-md py-0.5 ${
                      esHoy
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "text-zinc-500"
                    }`}
                  >
                    <span className="text-[10px] font-bold">
                      {LETRAS_LUN_DOM[i]}
                    </span>
                    <span className="font-mono text-[10px]">
                      {numeroDeDia(dia)}
                    </span>
                  </div>
                );
              })}
              <span className="text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                Sem
              </span>
            </div>
          )}

          {habitosActivos.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#2A2A2E] bg-[#111113] p-5 text-center text-xs text-zinc-500">
              Todavía no tenés hábitos activos. Creá el primero abajo para
              empezar a marcar tu semana.
            </p>
          ) : (
            habitosActivos.map((habito) => {
              const porDia =
                registrosPorHabito.get(habito.id) ??
                new Map<string, HabitoRegistro>();
              const regHoy = porDia.get(hoy);
              const regAyer = porDia.get(ayer);
              const bloqueadoHoy =
                !regHoy && requiereMinimoObligatorio(habito, regAyer, ayer);
              const resumen = calcularResumenSemanalHabito(
                habito,
                porDia,
                diasSemana,
                hoy
              );
              const racha = calcularRachaHabito(habito, porDia, hoy);
              const aplicaParaHoy = aplicaHoy(habito, hoy);
              const cumplidoHoy = esCumplidoHabito(regHoy?.nivelEjecutado);
              const seleccionEnEstaFila =
                celdaActiva?.habitoId === habito.id ? celdaActiva.dia : null;
              const regSeleccionado = seleccionEnEstaFila
                ? porDia.get(seleccionEnEstaFila)
                : undefined;

              return (
                <div
                  key={habito.id}
                  className={`flex flex-col gap-2.5 rounded-xl border bg-[#0D0D0F] p-3 ${
                    bloqueadoHoy ? "border-red-500/40" : "border-[#2A2A2E]"
                  }`}
                >
                  <div className="flex flex-col gap-2.5 sm:grid sm:grid-cols-[minmax(0,1fr)_repeat(7,44px)_52px] sm:items-center sm:gap-1.5">
                    {/* Info del hábito + check rápido de hoy */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        {aplicaParaHoy && (
                          <button
                            type="button"
                            onClick={() => void toggleRapidoHoy(habito)}
                            title={
                              cumplidoHoy
                                ? "Cumplido hoy (tocar para limpiar)"
                                : "Marcar hoy cumplido rápido (MED)"
                            }
                            aria-label={`Marcar hoy ${habito.nombre}`}
                            className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                              cumplidoHoy
                                ? "border-emerald-400 bg-emerald-500 text-zinc-950"
                                : "border-[#323238] bg-[#141417] text-zinc-500 hover:border-emerald-500/60 hover:text-emerald-400"
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" strokeWidth={2.25} />
                          </button>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-zinc-100">
                              {habito.nombre}
                            </span>
                            {racha > 0 && (
                              <span
                                title={`Racha actual: ${racha} día(s) aplicable(s)`}
                                className="inline-flex items-center gap-0.5 rounded bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-400"
                              >
                                <Flame
                                  className="h-2.5 w-2.5"
                                  strokeWidth={2}
                                />
                                {racha}d
                              </span>
                            )}
                            {bloqueadoHoy && (
                              <span className="rounded border border-red-500/30 bg-red-500/10 px-1.5 py-0.5 text-[9px] font-bold text-red-400 uppercase">
                                No fallar 2 veces
                              </span>
                            )}
                          </div>
                          {habito.etiquetaArea && (
                            <span className="text-[10px] text-zinc-500">
                              {habito.etiquetaArea}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* % en mobile + botón archivar discreto */}
                      <div className="flex shrink-0 items-center gap-1.5 sm:hidden">
                        <span className="font-mono text-xs font-bold text-zinc-300">
                          {resumen.cumplidos}/{resumen.aplicables}
                        </span>
                        {confirmandoArchivarId === habito.id ? (
                          <button
                            type="button"
                            onClick={() => void handleArchivarHabito(habito.id)}
                            className="rounded bg-red-500/20 px-2 py-1 text-[10px] font-bold text-red-300"
                          >
                            Archivar
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmandoArchivarId(habito.id)}
                            aria-label={`Archivar ${habito.nombre}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-600 hover:text-red-400"
                          >
                            <Trash2
                              className="h-3.5 w-3.5"
                              strokeWidth={1.75}
                            />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 7 Celdas de días (Lun → Dom) */}
                    <div className="grid grid-cols-7 gap-1 sm:contents">
                      {diasSemana.map((dia, i) => {
                        const aplica = aplicaHoy(habito, dia);
                        const esFuturo = dia > hoy;
                        const esHoy = dia === hoy;
                        const reg = porDia.get(dia);
                        const nivel = reg?.nivelEjecutado;
                        const seleccionada = seleccionEnEstaFila === dia;

                        if (!aplica) {
                          return (
                            <div
                              key={dia}
                              title={`${NOMBRES_LUN_DOM[i]} ${formatearDiaCorto(dia)} · No aplica`}
                              className="flex min-h-11 flex-col items-center justify-center rounded-lg border border-transparent bg-[#141417]/50 text-zinc-700 sm:min-h-10"
                            >
                              <span className="text-[9px] font-semibold sm:hidden">
                                {LETRAS_LUN_DOM[i]}
                              </span>
                              <span className="font-mono text-xs">—</span>
                            </div>
                          );
                        }

                        if (esFuturo) {
                          return (
                            <div
                              key={dia}
                              title={`${NOMBRES_LUN_DOM[i]} ${formatearDiaCorto(dia)} · Próximo`}
                              className="flex min-h-11 flex-col items-center justify-center rounded-lg border border-[#1E1E22] bg-[#111113]/40 text-zinc-700 sm:min-h-10"
                            >
                              <span className="text-[9px] font-semibold sm:hidden">
                                {LETRAS_LUN_DOM[i]}
                              </span>
                              <span className="font-mono text-[10px]">
                                {numeroDeDia(dia)}
                              </span>
                            </div>
                          );
                        }

                        return (
                          <button
                            key={dia}
                            type="button"
                            onClick={() =>
                              setCeldaActiva(
                                seleccionada
                                  ? null
                                  : { habitoId: habito.id, dia }
                              )
                            }
                            title={`${NOMBRES_LUN_DOM[i]} ${formatearDiaCorto(dia)} · ${nivel ?? "Sin registrar"}`}
                            className={`flex min-h-11 flex-col items-center justify-center rounded-lg border text-[10px] transition-all sm:min-h-10 ${estiloCeldaNivel(
                              nivel,
                              esHoy && bloqueadoHoy
                            )} ${
                              seleccionada
                                ? "ring-2 ring-emerald-400/80 ring-offset-1 ring-offset-[#0D0D0F]"
                                : esHoy && !nivel
                                  ? "ring-1 ring-emerald-500/35"
                                  : ""
                            }`}
                          >
                            <span className="text-[9px] leading-none opacity-75 sm:hidden">
                              {LETRAS_LUN_DOM[i]} {numeroDeDia(dia)}
                            </span>
                            <span className="mt-0.5 font-mono text-[10px] leading-none sm:mt-0">
                              {nivel === "NO_CUMPLIDO" ? (
                                <X className="h-3.5 w-3.5" strokeWidth={2.25} />
                              ) : nivel ? (
                                nivel
                              ) : (
                                "·"
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Resumen semanal + archivar en Desktop */}
                    <div className="hidden flex-col items-center justify-center sm:flex">
                      <span
                        className={`font-mono text-xs font-bold ${
                          resumen.porcentaje !== null &&
                          resumen.porcentaje >= 80
                            ? "text-emerald-400"
                            : "text-zinc-300"
                        }`}
                      >
                        {resumen.cumplidos}/{resumen.aplicables}
                      </span>
                      {confirmandoArchivarId === habito.id ? (
                        <button
                          type="button"
                          onClick={() => void handleArchivarHabito(habito.id)}
                          className="mt-0.5 text-[9px] font-bold text-red-400 hover:underline"
                        >
                          Archivar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmandoArchivarId(habito.id)}
                          title="Archivar hábito"
                          className="text-[9px] text-zinc-600 hover:text-red-400"
                        >
                          {resumen.porcentaje !== null
                            ? `${resumen.porcentaje}%`
                            : "—"}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Barra contextual inline al tocar cualquier día del hábito */}
                  {seleccionEnEstaFila && (
                    <div className="flex flex-col gap-2 rounded-xl border border-emerald-500/25 bg-[#141417] p-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-zinc-200">
                          {habito.nombre} ·{" "}
                          <span className="font-mono text-emerald-300">
                            {formatearDiaCorto(seleccionEnEstaFila)}
                            {seleccionEnEstaFila === hoy ? " (hoy)" : ""}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setCeldaActiva(null)}
                          aria-label="Cerrar selector"
                          className="text-zinc-500 hover:text-zinc-200"
                        >
                          <X className="h-4 w-4" strokeWidth={1.75} />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                        {NIVELES_CUMPLIDOS.map((niv) => {
                          const activo =
                            regSeleccionado?.nivelEjecutado === niv;
                          return (
                            <button
                              key={niv}
                              type="button"
                              onClick={() =>
                                void registrarNivelDia(
                                  habito.id,
                                  seleccionEnEstaFila,
                                  niv
                                )
                              }
                              className={`flex min-h-11 flex-col items-start justify-center rounded-lg border px-2.5 py-1.5 text-left transition-all ${
                                activo
                                  ? "border-emerald-400 bg-emerald-500 text-zinc-950"
                                  : "border-[#2A2A2E] bg-[#111113] text-zinc-200 hover:border-emerald-500/50"
                              }`}
                            >
                              <span className="font-mono text-[11px] font-bold uppercase">
                                {niv}
                              </span>
                              <span
                                className={`line-clamp-1 text-[10px] ${
                                  activo ? "text-zinc-900" : "text-zinc-400"
                                }`}
                              >
                                {DESCRIPCION_NIVEL[niv](habito)}
                              </span>
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() =>
                            void registrarNivelDia(
                              habito.id,
                              seleccionEnEstaFila,
                              "NO_CUMPLIDO"
                            )
                          }
                          className={`flex min-h-11 flex-col items-start justify-center rounded-lg border px-2.5 py-1.5 text-left transition-all ${
                            regSeleccionado?.nivelEjecutado === "NO_CUMPLIDO"
                              ? "border-rose-400 bg-rose-500/25 text-rose-200"
                              : "border-[#2A2A2E] bg-[#111113] text-rose-300 hover:border-rose-500/50"
                          }`}
                        >
                          <span className="font-mono text-[11px] font-bold uppercase">
                            No hice
                          </span>
                          <span className="text-[10px] text-zinc-500">
                            Marcar día en 0
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={!regSeleccionado}
                          onClick={() =>
                            void limpiarDia(habito.id, seleccionEnEstaFila)
                          }
                          className="col-span-2 flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-[#2A2A2E] bg-[#111113] px-2.5 text-xs font-semibold text-zinc-400 transition-colors hover:border-zinc-500 hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-40 sm:col-span-1"
                        >
                          <Eraser className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>Limpiar</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* Leyenda discreta */}
          {habitosActivos.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 pt-0.5 text-[10px] text-zinc-500">
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded border border-emerald-500/45 bg-emerald-500/20" />
                MIN
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded border border-emerald-500/70 bg-emerald-500/45" />
                MED
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded bg-emerald-400" />
                MAX
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded border border-rose-500/40 bg-rose-500/10" />
                No hice
              </span>
              <span>· Tocá cualquier día para elegir nivel o limpiar</span>
            </div>
          )}
        </div>
      )}

      {/* ================= VISTA 2: SOLO HOY (Acordeón clásico) ================= */}
      {vista === "hoy" && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {habitosDeHoy.length === 0 ? (
            <p className="col-span-full rounded-xl border border-dashed border-[#2A2A2E] bg-[#111113] p-5 text-center text-xs text-zinc-500">
              No hay hábitos programados para hoy.
            </p>
          ) : (
            habitosDeHoy.map((habito) => {
              const porDia =
                registrosPorHabito.get(habito.id) ??
                new Map<string, HabitoRegistro>();
              const regHoy = porDia.get(hoy);
              const regAyer = porDia.get(ayer);
              const bloqueado =
                !regHoy && requiereMinimoObligatorio(habito, regAyer, ayer);

              return (
                <div
                  key={habito.id}
                  className={`flex flex-col gap-2 rounded-xl border bg-[#0D0D0F] p-3 ${
                    bloqueado ? "border-red-500/40" : "border-[#2A2A2E]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-zinc-200">
                      {habito.nombre}
                    </span>
                    {bloqueado && (
                      <span className="rounded border border-red-500/30 bg-red-500/10 px-1.5 py-0.5 text-[9px] font-bold text-red-400 uppercase">
                        No fallar dos veces
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {NIVELES_CUMPLIDOS.map((nivel) => {
                      const activo = regHoy?.nivelEjecutado === nivel;
                      const esMinBloqueado = bloqueado && nivel === "MIN";
                      return (
                        <button
                          key={nivel}
                          type="button"
                          onClick={() =>
                            activo
                              ? void limpiarDia(habito.id, hoy)
                              : void registrarNivelDia(habito.id, hoy, nivel)
                          }
                          title={DESCRIPCION_NIVEL[nivel](habito)}
                          className={`flex min-h-11 flex-col items-center justify-center rounded-lg border px-1.5 py-1 font-mono text-xs font-bold uppercase transition-all ${
                            activo
                              ? "border-emerald-500/40 bg-emerald-500 text-zinc-950"
                              : esMinBloqueado
                                ? "animate-pulse border-red-500/50 bg-red-500/10 text-red-400"
                                : "border-[#2A2A2E] text-zinc-400 hover:bg-[#18181B]"
                          }`}
                        >
                          <span>{nivel}</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() =>
                        regHoy?.nivelEjecutado === "NO_CUMPLIDO"
                          ? void limpiarDia(habito.id, hoy)
                          : void registrarNivelDia(
                              habito.id,
                              hoy,
                              "NO_CUMPLIDO"
                            )
                      }
                      className={`min-h-11 rounded-lg border px-1.5 font-mono text-[11px] font-bold uppercase transition-all ${
                        regHoy?.nivelEjecutado === "NO_CUMPLIDO"
                          ? "border-rose-400 bg-rose-500/25 text-rose-200"
                          : "border-[#2A2A2E] text-zinc-500 hover:border-rose-500/40 hover:text-rose-300"
                      }`}
                    >
                      No
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      <FormularioNuevoHabito />
    </div>
  );
};
