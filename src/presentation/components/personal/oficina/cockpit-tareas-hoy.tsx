"use client";

import React, { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../../../offline/dexie/db";
import { Icono } from "../../icons";
import { Badge } from "../../badge";
import { useToast } from "../../../hooks/useToast";
import { GestionarActividadesUseCase } from "../../../../application/use-cases/personal/gestionar-actividades.use-case";
import {
  lunesDeLaSemana,
  obtenerDiaTareaHoy,
  sumarDias,
} from "../../../../domain/entidades/personal.entity";
import {
  calcularCumplimientoSemanalPonderado,
  calcularFraccionActividad,
} from "../../../../domain/entidades/progresion-niveles.entity";
import { useAreaPorObjetivo } from "../calendario-utils";
import { ChipsMotivoDesvio } from "../chips-motivo-desvio";
import { ModalTrazabilidadActividad } from "./modal-trazabilidad-actividad";
import { ProcedimientoActividad } from "../procedimiento-actividad";
import { TarjetaHabitos } from "../tarjeta-habitos";
import type {
  Actividad,
  MotivoDesvio,
} from "../../../../domain/entidades/actividad.entity";

const actividadesUseCase = new GestionarActividadesUseCase();
const SIN_ACTIVIDADES: Actividad[] = [];
const SIN_ENTREGABLES: never[] = [];

type SeccionOficina = "todas" | "niveles" | "puntuales" | "eventos" | "habitos";

export const CockpitTareasHoy: React.FC = () => {
  const { mostrarToast } = useToast();
  const hoy = obtenerDiaTareaHoy();
  const lunesActual = lunesDeLaSemana(hoy);
  const domingoActual = sumarDias(lunesActual, 6);
  const areaDe = useAreaPorObjetivo();

  const [seccion, setSeccion] = useState<SeccionOficina>("todas");
  const [vista, setVista] = useState<"pendientes" | "hechas">("pendientes");
  const [filtroAreaId, setFiltroAreaId] = useState<string>("todas");
  const [filtroNivel, setFiltroNivel] = useState<string>("todos");
  const [filtroPrioridad, setFiltroPrioridad] = useState<string>("todas");

  const [actividadSeleccionada, setActividadSeleccionada] =
    useState<Actividad | null>(null);
  const [actividadDesvio, setActividadDesvio] = useState<{
    id: string;
    accion: "migrar" | "cancelar";
  } | null>(null);
  const [inputAvance, setInputAvance] = useState<{ [id: string]: string }>({});
  const [nuevaPuntual, setNuevaPuntual] = useState("");

  const actividadesHoy =
    useLiveQuery(
      () =>
        db.actividad
          .where("diaTarea")
          .equals(hoy)
          .and((a) => a.tipo !== "backlog")
          .toArray(),
      [hoy]
    ) ?? SIN_ACTIVIDADES;

  const actividadesSemana =
    useLiveQuery(
      () =>
        db.actividad
          .where("diaTarea")
          .between(lunesActual, domingoActual, true, true)
          .and((a) => a.tipo !== "backlog")
          .toArray(),
      [lunesActual, domingoActual]
    ) ?? SIN_ACTIVIDADES;

  const entregables =
    useLiveQuery(() => db.entregable.toArray(), []) ?? SIN_ENTREGABLES;
  const entregablesMap = useMemo(
    () => new Map(entregables.map((e) => [e.id, e])),
    [entregables]
  );

  const hitosEventos =
    useLiveQuery(() =>
      db.recurso_oficina
        .where("tipo")
        .equals("hito_fecha")
        .sortBy("fechaLimite")
    ) ?? [];

  const resumenHoy = useMemo(
    () => calcularCumplimientoSemanalPonderado(actividadesHoy),
    [actividadesHoy]
  );

  const resumenSemana = useMemo(
    () => calcularCumplimientoSemanalPonderado(actividadesSemana),
    [actividadesSemana]
  );

  // Áreas y niveles presentes hoy para los filtros rápidos
  const areasPresentes = useMemo(() => {
    const map = new Map<
      string,
      { id: string; nombre: string; color: string }
    >();
    for (const a of actividadesHoy) {
      const ar = areaDe(a.objetivoId);
      map.set(ar.id, ar);
    }
    return Array.from(map.values());
  }, [actividadesHoy, areaDe]);

  const nivelesPresentes = useMemo(() => {
    const set = new Set<number>();
    for (const a of actividadesHoy) {
      if (a.nivelOrigen !== undefined) set.add(a.nivelOrigen);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [actividadesHoy]);

  const filtradas = useMemo(() => {
    return actividadesHoy.filter((act) => {
      if (seccion === "niveles" && act.nivelOrigen === undefined) return false;
      if (seccion === "puntuales" && act.nivelOrigen !== undefined)
        return false;

      if (filtroAreaId !== "todas") {
        const ar = areaDe(act.objetivoId);
        if (ar.id !== filtroAreaId) return false;
      }

      if (filtroNivel !== "todos") {
        if (filtroNivel === "puntual" && act.nivelOrigen !== undefined)
          return false;
        if (
          filtroNivel !== "puntual" &&
          String(act.nivelOrigen ?? "") !== filtroNivel
        )
          return false;
      }

      if (filtroPrioridad !== "todas") {
        if (filtroPrioridad === "enfoque" && act.tipo !== "enfoque")
          return false;
        if (filtroPrioridad === "mantenimiento" && act.tipo !== "mantenimiento")
          return false;
        if (filtroPrioridad === "urgente" && act.prioridad !== "urgente")
          return false;
      }

      return true;
    });
  }, [
    actividadesHoy,
    seccion,
    filtroAreaId,
    filtroNivel,
    filtroPrioridad,
    areaDe,
  ]);

  const pendientes = filtradas.filter((a) => a.estado === "pendiente");
  const hechas = filtradas.filter((a) => a.estado === "completada");

  const completarTarea = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const res = await actividadesUseCase.completarActividad(id);
    if (res.ok) mostrarToast("Tarea completada al 100%.", "exito");
    else mostrarToast(res.error?.mensaje || "Error al completar.", "error");
  };

  const registrarAvance = async (
    actividad: Actividad,
    cantidadSumar: number,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    if (cantidadSumar === 0) return;
    const res = await actividadesUseCase.registrarAvance(
      actividad.id,
      cantidadSumar
    );
    if (!res.ok)
      mostrarToast(res.error?.mensaje || "Error al registrar avance.", "error");
    else {
      setInputAvance((prev) => ({ ...prev, [actividad.id]: "" }));
    }
  };

  const marcarMinimo = async (
    actividad: Actividad,
    piso: number,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    const res = await actividadesUseCase.registrarParcial(actividad.id, {
      progresoAbsoluto: piso,
    });
    if (res.ok) mostrarToast(`Avance mínimo (${piso}) registrado.`, "exito");
    else mostrarToast(res.error?.mensaje || "Error al marcar mínimo.", "error");
  };

  const marcarParcialPorcentaje = async (
    actividad: Actividad,
    pct: number,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    const res = await actividadesUseCase.registrarParcial(actividad.id, {
      porcentajeParcial: pct,
    });
    if (res.ok) mostrarToast(`Avance parcial (${pct}%) anotado.`, "exito");
    else
      mostrarToast(res.error?.mensaje || "Error al anotar parcial.", "error");
  };

  const crearTareaPuntualRapida = async () => {
    if (!nuevaPuntual.trim()) return;
    const res = await actividadesUseCase.crearActividad({
      tipo: "mantenimiento",
      descripcion: nuevaPuntual.trim(),
      diaTarea: hoy,
      semanaId: lunesActual,
    });
    if (res.ok) {
      setNuevaPuntual("");
      mostrarToast("Tarea puntual agregada a hoy.", "exito");
    } else {
      mostrarToast(res.error?.mensaje || "Error al crear tarea.", "error");
    }
  };

  const resolverDesvio = async (motivo?: MotivoDesvio) => {
    if (!actividadDesvio) return;
    const { id, accion } = actividadDesvio;
    setActividadDesvio(null);

    const res =
      accion === "migrar"
        ? await actividadesUseCase.migrarActividad({
            id,
            nuevoDiaTarea: sumarDias(hoy, 1),
            motivo,
          })
        : await actividadesUseCase.cancelarActividad(id, motivo);

    if (res.ok) {
      mostrarToast(
        accion === "migrar"
          ? "Tarea migrada a mañana."
          : "Tarea cancelada con motivo.",
        "info"
      );
    } else {
      mostrarToast(res.error?.mensaje || "Error en desvío.", "error");
    }
  };

  const puntualesCount = actividadesHoy.filter(
    (a) => a.nivelOrigen === undefined
  ).length;
  const nivelesCount = actividadesHoy.filter(
    (a) => a.nivelOrigen !== undefined
  ).length;

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[#2A2A2E] bg-[#18181B] p-4">
      {/* Cabecera del Cockpit con % Real Diario + Semanal (incluye parciales) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2A2E] pb-3">
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <Icono.Target className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-bold tracking-wide text-zinc-100 uppercase">
              Cockpit del Día ({hoy})
            </h2>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
            <span>
              Hoy:{" "}
              <strong className="text-emerald-400">
                {resumenHoy.porcentajePonderado}%
              </strong>{" "}
              ({resumenHoy.completadas100} completas · {resumenHoy.parciales}{" "}
              parciales)
            </span>
            <span className="text-zinc-600">|</span>
            <span>
              Semana:{" "}
              <strong className="text-sky-400">
                {resumenSemana.porcentajePonderado}%
              </strong>
            </span>
          </div>
        </div>

        {/* Barra de progreso visual ponderada */}
        <div className="flex items-center gap-2">
          <div className="h-2 w-24 overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${resumenHoy.porcentajePonderado}%` }}
            />
          </div>
          <div className="flex rounded-lg border border-[#2A2A2E] bg-[#0D0D0F] p-0.5">
            <button
              onClick={() => setVista("pendientes")}
              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                vista === "pendientes"
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              Pend. ({pendientes.length})
            </button>
            <button
              onClick={() => setVista("hechas")}
              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                vista === "hechas"
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              Hechas ({hechas.length})
            </button>
          </div>
        </div>
      </div>

      {/* Pestañas de Secciones en Oficina: Todas | Niveles | Puntuales | Eventos | Hábitos */}
      <div className="flex flex-wrap gap-1 rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] p-1 text-xs">
        {(
          [
            { id: "todas", label: `Todo (${actividadesHoy.length})` },
            { id: "niveles", label: `Niveles (${nivelesCount})` },
            { id: "puntuales", label: `Puntuales (${puntualesCount})` },
            { id: "eventos", label: `Eventos/Hitos (${hitosEventos.length})` },
            { id: "habitos", label: "Hábitos" },
          ] as { id: SeccionOficina; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSeccion(tab.id)}
            className={`flex-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-all ${
              seccion === tab.id
                ? "bg-emerald-500 text-zinc-950"
                : "text-zinc-400 hover:bg-[#18181B] hover:text-zinc-200"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Vista de Hábitos reciclada directamente en Oficina */}
      {seccion === "habitos" && (
        <div className="pt-1">
          <TarjetaHabitos />
        </div>
      )}

      {/* Vista de Eventos e Hitos del Baúl */}
      {seccion === "eventos" && (
        <div className="flex flex-col gap-2">
          {hitosEventos.length === 0 ? (
            <div className="py-6 text-center text-xs text-zinc-500">
              No tenés eventos ni hitos con fecha cargados en el Baúl de
              Recursos.
            </div>
          ) : (
            hitosEventos.map((h) => (
              <div
                key={h.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/20 bg-[#0D0D0F] p-3 text-xs"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="font-bold text-zinc-100">{h.titulo}</span>
                  {h.descripcion && (
                    <span className="text-[11px] text-zinc-400">
                      {h.descripcion}
                    </span>
                  )}
                </div>
                <Badge color={h.fechaLimite === hoy ? "red" : "amber"}>
                  {h.fechaLimite || "Sin fecha"}
                </Badge>
              </div>
            ))
          )}
        </div>
      )}

      {/* Vista de Tareas (Todas / Niveles / Puntuales) con Filtros por Área, Nivel y Prioridad */}
      {seccion !== "habitos" && seccion !== "eventos" && (
        <>
          {/* Filtros rápidos (Área · Nivel · Prioridad) */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] px-3 py-2 text-[11px]">
            {/* Área */}
            <select
              value={filtroAreaId}
              onChange={(e) => setFiltroAreaId(e.target.value)}
              className="rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2 py-1 text-zinc-200"
              title="Filtrar por Área"
            >
              <option value="todas">Todas las Áreas</option>
              {areasPresentes.map((a) => (
                <option key={a.id} value={a.id}>
                  ● {a.nombre}
                </option>
              ))}
            </select>

            {/* Nivel */}
            <select
              value={filtroNivel}
              onChange={(e) => setFiltroNivel(e.target.value)}
              className="rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2 py-1 text-zinc-200"
              title="Filtrar por Nivel"
            >
              <option value="todos">Todos los Niveles</option>
              {nivelesPresentes.map((n) => (
                <option key={n} value={String(n)}>
                  {n === 0 ? "🔋 Nv. 0 (Descarga)" : `Nv. ${n}`}
                </option>
              ))}
              <option value="puntual">Sin nivel (Puntuales)</option>
            </select>

            {/* Prioridad / Tipo */}
            <select
              value={filtroPrioridad}
              onChange={(e) => setFiltroPrioridad(e.target.value)}
              className="rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2 py-1 text-zinc-200"
              title="Filtrar por Prioridad"
            >
              <option value="todas">Todas las Prioridades</option>
              <option value="enfoque">🔥 Enfoque (Principal)</option>
              <option value="mantenimiento">⚙️ Mantenimiento</option>
              <option value="urgente">⚡ Urgente</option>
            </select>

            {(filtroAreaId !== "todas" ||
              filtroNivel !== "todos" ||
              filtroPrioridad !== "todas") && (
              <button
                type="button"
                onClick={() => {
                  setFiltroAreaId("todas");
                  setFiltroNivel("todos");
                  setFiltroPrioridad("todas");
                }}
                className="ml-auto text-[10px] font-semibold text-zinc-400 hover:text-white"
              >
                Limpiar filtros
              </button>
            )}
          </div>

          {/* Alta rápida de tarea puntual */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={nuevaPuntual}
              onChange={(e) => setNuevaPuntual(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void crearTareaPuntualRapida();
              }}
              placeholder="+ Anotar tarea puntual rápida para hoy..."
              className="flex-1 rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] px-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-500 outline-none focus:border-emerald-500/50"
            />
            {nuevaPuntual.trim() && (
              <button
                type="button"
                onClick={() => void crearTareaPuntualRapida()}
                className="rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
              >
                Agregar
              </button>
            )}
          </div>

          {/* Popover / Selección de motivo de desvío */}
          {actividadDesvio && (
            <div className="flex flex-col gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
              <span className="text-xs font-bold text-amber-300">
                {actividadDesvio.accion === "migrar"
                  ? "¿Por qué pasás esta tarea a mañana?"
                  : "¿Por qué cancelás esta tarea?"}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <ChipsMotivoDesvio onElegir={(m) => void resolverDesvio(m)} />
                <button
                  onClick={() => void resolverDesvio(undefined)}
                  className="rounded px-2 py-1 text-[11px] font-semibold text-zinc-400 hover:text-zinc-200"
                >
                  Sin motivo
                </button>
                <button
                  onClick={() => setActividadDesvio(null)}
                  className="rounded px-2 py-1 text-[11px] font-semibold text-zinc-500 hover:text-zinc-300"
                >
                  Volver
                </button>
              </div>
            </div>
          )}

          {/* Lista de Actividades */}
          <div className="flex flex-col gap-2">
            {vista === "pendientes" ? (
              pendientes.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-500">
                  {actividadesHoy.length === 0
                    ? "No hay tareas programadas para hoy. Activá un nivel en Planificación → Semana o agregá una tarea puntual arriba."
                    : "🎉 ¡No hay tareas pendientes con este filtro!"}
                </div>
              ) : (
                pendientes.map((act) => {
                  const area = areaDe(act.objetivoId);
                  const ent = act.entregableId
                    ? entregablesMap.get(act.entregableId)
                    : undefined;
                  const piso =
                    act.cantidadMinima ??
                    (act.cantidadObjetivo && ent?.bandaAceptable
                      ? Math.round(
                          act.cantidadObjetivo * (ent.bandaAceptable / 100)
                        )
                      : undefined);
                  const pctAct = Math.round(
                    calcularFraccionActividad(act) * 100
                  );

                  return (
                    <div
                      key={act.id}
                      onClick={() => setActividadSeleccionada(act)}
                      className="group flex cursor-pointer flex-col gap-2 rounded-xl border border-l-4 border-[#2A2A2E] bg-[#0D0D0F] p-3 transition-all hover:border-zinc-700"
                      style={{ borderLeftColor: area.color }}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex flex-1 flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-semibold text-zinc-200 group-hover:text-emerald-400">
                              {act.descripcion}
                            </span>
                            {act.nivelOrigen !== undefined && (
                              <Badge
                                color={
                                  act.nivelOrigen === 0 ? "sky" : "emerald"
                                }
                              >
                                {act.nivelOrigen === 0
                                  ? "🔋 Nv. 0"
                                  : `Nv. ${act.nivelOrigen}`}
                              </Badge>
                            )}
                            {act.tipo === "enfoque" && (
                              <Badge color="amber">Enfoque</Badge>
                            )}
                            {pctAct > 0 && pctAct < 100 && (
                              <Badge color="sky">{pctAct}% parcial</Badge>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                            <span className="flex items-center gap-1 text-[10px]">
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: area.color }}
                              />
                              {area.nombre}
                            </span>

                            {act.cantidadObjetivo !== undefined && (
                              <span className="text-zinc-400">
                                ·{" "}
                                <strong>
                                  {act.progresoActual ?? 0}/
                                  {act.cantidadObjetivo} {act.unidad || ""}
                                </strong>
                                {piso !== undefined && (
                                  <span className="ml-1 text-amber-400">
                                    (mín. {piso})
                                  </span>
                                )}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Acciones rápidas en 1 clic */}
                        <div
                          className="flex shrink-0 items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            onClick={(e) => void completarTarea(act.id, e)}
                            title="Hecha 100%"
                            className="flex h-7 items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 text-[11px] font-bold text-emerald-400 hover:bg-emerald-500/20"
                          >
                            <Icono.Check className="h-3.5 w-3.5" />
                            100%
                          </button>

                          {act.cantidadObjetivo === undefined && (
                            <button
                              onClick={(e) =>
                                void marcarParcialPorcentaje(act, 50, e)
                              }
                              title="Marcar avance parcial (50%)"
                              className="h-7 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2 text-[10px] font-bold text-sky-400 hover:bg-sky-500/20"
                            >
                              50%
                            </button>
                          )}

                          <button
                            onClick={() =>
                              setActividadDesvio({
                                id: act.id,
                                accion: "migrar",
                              })
                            }
                            title="Pasar a mañana"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#2A2A2E] bg-[#18181B] text-zinc-500 hover:text-sky-400"
                          >
                            <Icono.ChevronRight className="h-3.5 w-3.5" />
                          </button>

                          <button
                            onClick={() =>
                              setActividadDesvio({
                                id: act.id,
                                accion: "cancelar",
                              })
                            }
                            title="No hecha / Cancelar"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#2A2A2E] bg-[#18181B] text-zinc-500 hover:text-red-400"
                          >
                            <Icono.Close className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Controles rápidos de cantidad parcial (+1 / Mínimo / Cantidad exacta) */}
                      {act.cantidadObjetivo !== undefined && (
                        <div
                          className="flex flex-wrap items-center gap-1.5 border-t border-zinc-900 pt-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            onClick={(e) => void registrarAvance(act, 1, e)}
                            className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                          >
                            +1 {act.unidad || ""}
                          </button>
                          {piso !== undefined &&
                            piso > 0 &&
                            piso < act.cantidadObjetivo && (
                              <button
                                onClick={(e) => void marcarMinimo(act, piso, e)}
                                className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300 hover:bg-amber-500/25"
                              >
                                Mínimo ({piso})
                              </button>
                            )}
                          <input
                            type="number"
                            placeholder="Cant. hecha..."
                            value={inputAvance[act.id] ?? ""}
                            onChange={(e) =>
                              setInputAvance({
                                ...inputAvance,
                                [act.id]: e.target.value,
                              })
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                const val = Number(inputAvance[act.id]);
                                if (val > 0)
                                  void registrarAvance(
                                    act,
                                    val,
                                    e as unknown as React.MouseEvent
                                  );
                              }
                            }}
                            className="w-24 rounded border border-[#2A2A2E] bg-[#18181B] px-2 py-0.5 text-[10px] text-zinc-200 outline-none focus:border-emerald-500/50"
                          />
                          {Boolean(inputAvance[act.id]) && (
                            <button
                              onClick={(e) =>
                                void registrarAvance(
                                  act,
                                  Number(inputAvance[act.id]),
                                  e
                                )
                              }
                              className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-400"
                            >
                              Sumar
                            </button>
                          )}
                        </div>
                      )}

                      {/* SOP / Procedimiento de Trabajo vinculado */}
                      <div
                        className="border-t border-zinc-900/80 pt-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <ProcedimientoActividad actividad={act} />
                      </div>
                    </div>
                  );
                })
              )
            ) : hechas.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500">
                Aún no has completado tareas hoy.
              </div>
            ) : (
              hechas.map((act) => {
                const area = areaDe(act.objetivoId);
                return (
                  <div
                    key={act.id}
                    onClick={() => setActividadSeleccionada(act)}
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-l-4 border-[#2A2A2E] bg-[#0D0D0F] p-3 opacity-60 transition-all hover:opacity-100"
                    style={{ borderLeftColor: area.color }}
                  >
                    <div className="flex flex-col">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm text-zinc-300 line-through">
                          {act.descripcion}
                        </span>
                        {act.nivelOrigen !== undefined && (
                          <Badge color="zinc">Nv. {act.nivelOrigen}</Badge>
                        )}
                      </div>
                      <span className="text-[10px] text-zinc-500">
                        {act.cantidadObjetivo !== undefined &&
                          `${act.progresoActual ?? 0}/${act.cantidadObjetivo} ${act.unidad || ""}`}
                      </span>
                    </div>
                    <Badge color="emerald">100%</Badge>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* Modal de Trazabilidad */}
      <ModalTrazabilidadActividad
        actividad={actividadSeleccionada}
        onCerrar={() => setActividadSeleccionada(null)}
      />
    </div>
  );
};
