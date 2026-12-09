/* eslint-disable react-hooks/purity, @typescript-eslint/no-explicit-any */
"use client";

import React, { useState } from "react";
import { db } from "../../../offline/dexie/db";
import { QueueService } from "../../../offline/services/queue.service";
import { useLiveQuery } from "dexie-react-hooks";
import { Icono } from "../icons";

interface Epica {
  id: string;
  proyectoId: string;
  nombre: string;
  descripcion?: string;
}

interface Historia {
  id: string;
  proyectoId: string;
  epicaId: string;
  sprintId?: string;
  titulo: string;
  descripcion?: string;
  prioridad?: string;
  estimacion?: number;
  estado?: string;
}

interface Tarea {
  id: string;
  proyectoId: string;
  historiaId: string;
  titulo: string;
  estado: string; // "todo" | "doing" | "review" | "testing" | "blocked" | "done"
  creadoEn?: number;
  actualizadoEn?: number;
}

interface PlanoGeneralBacklogProps {
  proyectoId: string;
}

export const PlanoGeneralBacklog: React.FC<PlanoGeneralBacklogProps> = ({
  proyectoId,
}) => {
  // Query epics, stories and tasks reactively
  const epicas = (useLiveQuery(
    () => db.epicas.where("proyectoId").equals(proyectoId).toArray(),
    [proyectoId]
  ) || []) as unknown as Epica[];
  const historias = (useLiveQuery(
    () => db.historias.where("proyectoId").equals(proyectoId).toArray(),
    [proyectoId]
  ) || []) as unknown as Historia[];
  const tareas = (useLiveQuery(
    () => db.tareas.where("proyectoId").equals(proyectoId).toArray(),
    [proyectoId]
  ) || []) as unknown as Tarea[];

  // Local state for Epic CRUD
  const [mostrarCrearEpicForm, setMostrarCrearEpicForm] = useState(false);
  const [nuevoEpicNombre, setNuevoEpicNombre] = useState("");
  const [nuevoEpicDesc, setNuevoEpicDesc] = useState("");

  const [epicEditandoId, setEpicEditandoId] = useState<string | null>(null);
  const [epicEditandoNombre, setEpicEditandoNombre] = useState("");
  const [epicEditandoDesc, setEpicEditandoDesc] = useState("");

  // Local state for User Story CRUD
  const [nuevaHistoriaEpicId, setNuevaHistoriaEpicId] = useState<string | null>(
    null
  );
  const [nuevaHistTitulo, setNuevaHistTitulo] = useState("");
  const [nuevaHistDesc, setNuevaHistDesc] = useState("");
  const [nuevaHistPrio, setNuevaHistPrio] = useState("Media");
  const [nuevaHistEst, setNuevaHistEst] = useState(3);

  const [historiaEditandoId, setHistoriaEditandoId] = useState<string | null>(
    null
  );
  const [historiaEditandoTitulo, setHistoriaEditandoTitulo] = useState("");
  const [historiaEditandoDesc, setHistoriaEditandoDesc] = useState("");
  const [historiaEditandoPrio, setHistoriaEditandoPrio] = useState("Media");
  const [historiaEditandoEst, setHistoriaEditandoEst] = useState(3);

  // Local state for Tasks
  const [nuevaActividadTexto, setNuevaActividadTexto] = useState<
    Record<string, string>
  >({});
  const [actividadEditandoId, setActividadEditandoId] = useState<string | null>(
    null
  );
  const [actividadEditandoTexto, setActividadEditandoTexto] = useState("");

  // View states
  const [vistaCompacta, setVistaCompacta] = useState(false);
  const [collapsedEpics, setCollapsedEpics] = useState<Record<string, boolean>>(
    {}
  );

  const toggleEpicCollapse = (epicId: string) => {
    setCollapsedEpics((prev) => ({
      ...prev,
      [epicId]: !prev[epicId],
    }));
  };

  const collapseAllEpics = () => {
    const collapsed: Record<string, boolean> = {};
    epicas.forEach((ep) => {
      collapsed[ep.id] = true;
    });
    setCollapsedEpics(collapsed);
  };

  const expandAllEpics = () => {
    setCollapsedEpics({});
  };

  // Epic Actions
  const crearEpic = async () => {
    if (!nuevoEpicNombre.trim()) return;
    const newId = `epi_${Date.now()}`;
    try {
      const payload = {
        id: newId,
        proyectoId,
        nombre: nuevoEpicNombre,
        descripcion: nuevoEpicDesc,
        creadoEn: Date.now(),
      };
      await db.transaction("rw", [db.epicas, db.cola_eventos], async () => {
        await db.epicas.add(payload);
        await QueueService.encolar("epicas", "crear", newId, payload);
      });
      setNuevoEpicNombre("");
      setNuevoEpicDesc("");
      setMostrarCrearEpicForm(false);
    } catch {}
  };

  const guardarEdicionEpic = async (epicId: string) => {
    if (!epicEditandoNombre.trim()) return;
    try {
      const cambios = {
        nombre: epicEditandoNombre,
        descripcion: epicEditandoDesc,
      };
      await db.transaction("rw", [db.epicas, db.cola_eventos], async () => {
        await db.epicas.update(epicId, cambios);
        await QueueService.encolar("epicas", "editar", epicId, {
          id: epicId,
          ...cambios,
        });
      });
      setEpicEditandoId(null);
    } catch {}
  };

  const eliminarEpic = async (epicId: string) => {
    if (
      confirm(
        "¿Estás seguro de que deseas eliminar esta épica y todas sus historias y tareas asociadas en cascada?"
      )
    ) {
      try {
        await db.transaction(
          "rw",
          [db.epicas, db.historias, db.tareas, db.cola_eventos],
          async () => {
            await db.epicas.delete(epicId);
            await QueueService.encolar("epicas", "eliminar", epicId, {});
            const hist = (await db.historias
              .where("epicaId")
              .equals(epicId)
              .toArray()) as unknown as Historia[];
            const histIds = hist.map((h) => h.id);
            await db.historias.where("epicaId").equals(epicId).delete();
            for (const hId of histIds) {
              await QueueService.encolar("historias", "eliminar", hId, {});
              const tareasDeHistoria = (await db.tareas
                .where("historiaId")
                .equals(hId)
                .toArray()) as unknown as Tarea[];
              await db.tareas.where("historiaId").equals(hId).delete();
              for (const t of tareasDeHistoria) {
                await QueueService.encolar("tareas", "eliminar", t.id, {});
              }
            }
          }
        );
      } catch {}
    }
  };

  // Story Actions
  const crearHistoria = async (epicId: string) => {
    if (!nuevaHistTitulo.trim()) return;
    const newId = `his_${Date.now()}`;
    try {
      const payload = {
        id: newId,
        proyectoId,
        epicaId: epicId,
        sprintId: "",
        titulo: nuevaHistTitulo,
        descripcion: nuevaHistDesc,
        prioridad: nuevaHistPrio,
        estimacion: nuevaHistEst,
        estado: "Todo",
        creadoEn: Date.now(),
      };
      await db.transaction("rw", [db.historias, db.cola_eventos], async () => {
        await db.historias.add(payload);
        await QueueService.encolar("historias", "crear", newId, payload);
      });
      setNuevaHistTitulo("");
      setNuevaHistDesc("");
      setNuevaHistPrio("Media");
      setNuevaHistEst(3);
      setNuevaHistoriaEpicId(null);
    } catch {}
  };

  const guardarEdicionHistoria = async (historiaId: string) => {
    if (!historiaEditandoTitulo.trim()) return;
    try {
      const cambios = {
        titulo: historiaEditandoTitulo,
        descripcion: historiaEditandoDesc,
        prioridad: historiaEditandoPrio,
        estimacion: historiaEditandoEst,
      };
      await db.transaction("rw", [db.historias, db.cola_eventos], async () => {
        await db.historias.update(historiaId, cambios);
        await QueueService.encolar("historias", "editar", historiaId, {
          id: historiaId,
          ...cambios,
        });
      });
      setHistoriaEditandoId(null);
    } catch {}
  };

  const eliminarHistoria = async (historiaId: string) => {
    if (
      confirm(
        "¿Estás seguro de que deseas eliminar esta historia y todas sus actividades asociadas?"
      )
    ) {
      try {
        await db.transaction(
          "rw",
          [db.historias, db.tareas, db.cola_eventos],
          async () => {
            await db.historias.delete(historiaId);
            await QueueService.encolar("historias", "eliminar", historiaId, {});
            const tareasDeHistoria = (await db.tareas
              .where("historiaId")
              .equals(historiaId)
              .toArray()) as unknown as Tarea[];
            await db.tareas.where("historiaId").equals(historiaId).delete();
            for (const t of tareasDeHistoria) {
              await QueueService.encolar("tareas", "eliminar", t.id, {});
            }
          }
        );
      } catch {}
    }
  };

  // Toggle/cycle story status in IndexedDB
  const alternarEstadoHistoria = async (
    historiaId: string,
    estadoActual: string
  ) => {
    let proximoEstado = "Todo";
    if (estadoActual === "Todo") proximoEstado = "InProgress";
    else if (estadoActual === "InProgress") proximoEstado = "Done";

    try {
      await db.transaction("rw", [db.historias, db.cola_eventos], async () => {
        await db.historias.update(historiaId, { estado: proximoEstado });
        await QueueService.encolar("historias", "editar", historiaId, {
          id: historiaId,
          estado: proximoEstado,
        });
      });
    } catch {}
  };

  // CRUD actions for nested tasks
  const crearActividad = async (historiaId: string) => {
    const texto = nuevaActividadTexto[historiaId]?.trim();
    if (!texto) return;

    const newId = `tar_${Math.random().toString(36).substring(2, 9)}`;
    try {
      const payload = {
        id: newId,
        proyectoId,
        historiaId,
        titulo: texto,
        estado: "todo",
        creadoEn: Date.now(),
        actualizadoEn: Date.now(),
      };
      await db.transaction("rw", [db.tareas, db.cola_eventos], async () => {
        await db.tareas.add(payload);
        await QueueService.encolar("tareas", "crear", newId, payload);
      });
      setNuevaActividadTexto((prev) => ({ ...prev, [historiaId]: "" }));
    } catch {}
  };

  const alternarEstadoActividad = async (
    tareaId: string,
    estadoActual: string
  ) => {
    const proximo = estadoActual === "done" ? "todo" : "done";
    try {
      const cambios = { estado: proximo, actualizadoEn: Date.now() };
      await db.transaction("rw", [db.tareas, db.cola_eventos], async () => {
        await db.tareas.update(tareaId, cambios);
        await QueueService.encolar("tareas", "editar", tareaId, {
          id: tareaId,
          ...cambios,
        });
      });
    } catch {}
  };

  const guardarEdicionActividad = async (tareaId: string) => {
    const texto = actividadEditandoTexto.trim();
    if (!texto) return;

    try {
      const cambios = { titulo: texto, actualizadoEn: Date.now() };
      await db.transaction("rw", [db.tareas, db.cola_eventos], async () => {
        await db.tareas.update(tareaId, cambios);
        await QueueService.encolar("tareas", "editar", tareaId, {
          id: tareaId,
          ...cambios,
        });
      });
      setActividadEditandoId(null);
    } catch {}
  };

  const borrarActividad = async (tareaId: string) => {
    if (confirm("¿Estás seguro de que deseas eliminar esta actividad?")) {
      try {
        await db.transaction("rw", [db.tareas, db.cola_eventos], async () => {
          await db.tareas.delete(tareaId);
          await QueueService.encolar("tareas", "eliminar", tareaId, {});
        });
      } catch {}
    }
  };

  // Overall calculations
  const totalHistorias = historias.length;
  const completadasHistorias = historias.filter(
    (h) => h.estado === "Done" || h.estado === "done"
  ).length;
  const progresoGlobal =
    totalHistorias > 0
      ? Math.round((completadasHistorias / totalHistorias) * 100)
      : 0;

  return (
    <div className="flex flex-col gap-6 text-zinc-300">
      {/* Global progress header summary */}
      <div className="rounded-2xl border border-[#2A2A2E] bg-zinc-950/60 p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h4 className="font-mono text-sm font-bold text-white uppercase">
              Progreso General de Entregables
            </h4>
            <p className="mt-1 font-mono text-[10px] text-zinc-500">
              {completadasHistorias} de {totalHistorias} historias técnicas
              implementadas con éxito.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMostrarCrearEpicForm(!mostrarCrearEpicForm)}
              className="rounded-lg bg-emerald-500 px-3 py-1.5 font-mono text-xs font-bold text-zinc-950 transition-all hover:bg-emerald-600 active:scale-95"
            >
              Nueva Épica
            </button>
            <span className="pl-2 font-mono text-xl font-black text-emerald-400">
              {progresoGlobal}%
            </span>
          </div>
        </div>

        {/* Global Progress Bar */}
        <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full border border-zinc-800/40 bg-zinc-900">
          <div
            className="h-full bg-emerald-500 transition-all duration-500"
            style={{ width: `${progresoGlobal}%` }}
          />
        </div>
      </div>

      {/* Epic Creation Form */}
      {mostrarCrearEpicForm && (
        <div className="flex flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-950/40 p-5 font-mono text-xs">
          <h4 className="font-bold text-white uppercase">
            Crear Nueva Épica (Módulo de Negocio)
          </h4>
          <div className="flex flex-col gap-1">
            <span className="text-[10px] text-zinc-500">
              Nombre de la Épica
            </span>
            <input
              type="text"
              value={nuevoEpicNombre}
              onChange={(e) => setNuevoEpicNombre(e.target.value)}
              placeholder="Ej: CRM Comercial y Facturación"
              className="rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-zinc-200 outline-none focus:border-emerald-500"
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[10px] text-zinc-500">Descripción</span>
            <textarea
              value={nuevoEpicDesc}
              onChange={(e) => setNuevoEpicDesc(e.target.value)}
              placeholder="Ej: Contratos, cobros y flujos comerciales offline..."
              rows={2}
              className="resize-none rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-zinc-200 outline-none focus:border-emerald-500"
            />
          </div>
          <div className="mt-1 flex justify-end gap-2">
            <button
              onClick={() => setMostrarCrearEpicForm(false)}
              className="rounded-lg border border-zinc-800 px-3.5 py-1.5 hover:bg-zinc-900"
            >
              Cancelar
            </button>
            <button
              onClick={crearEpic}
              className="rounded-lg bg-emerald-500 px-4 py-1.5 font-bold text-zinc-950 hover:bg-emerald-600"
            >
              Crear Épica
            </button>
          </div>
        </div>
      )}

      {/* Visual Controls for Compact / Simplified View */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-900 bg-zinc-950 p-4 font-mono text-xs">
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-zinc-500 uppercase">
            Modo de visualización:
          </span>
          <div className="flex rounded-lg border border-zinc-800 bg-zinc-900 p-0.5">
            <button
              onClick={() => setVistaCompacta(false)}
              className={`rounded px-3 py-1 text-[10px] font-bold uppercase transition-all ${
                !vistaCompacta
                  ? "bg-zinc-800 font-extrabold text-emerald-400"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              Gestión Completa
            </button>
            <button
              onClick={() => setVistaCompacta(true)}
              className={`rounded px-3 py-1 text-[10px] font-bold uppercase transition-all ${
                vistaCompacta
                  ? "bg-zinc-800 font-extrabold text-emerald-400"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              Avance Simplificado
            </button>
          </div>
        </div>

        {/* Collapsing utilities in Compact Mode */}
        {vistaCompacta && (
          <div className="flex gap-2">
            <button
              onClick={collapseAllEpics}
              className="rounded border border-zinc-800 bg-zinc-900/60 px-2 py-1 text-[9px] text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
            >
              Colapsar Épicas
            </button>
            <button
              onClick={expandAllEpics}
              className="rounded border border-zinc-800 bg-zinc-900/60 px-2 py-1 text-[9px] text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
            >
              Expandir Épicas
            </button>
          </div>
        )}
      </div>

      {/* Epics layout grid */}
      <div className="flex flex-col gap-5">
        {epicas.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-800 p-8 text-center font-mono text-xs text-zinc-500 italic">
            No hay épicas ni backlog registrado para este proyecto. Puedes
            pulsar &quot;Nueva Épica&quot; arriba o importarlo.
          </div>
        ) : (
          epicas.map((ep) => {
            const historiasEpica = historias.filter((h) => h.epicaId === ep.id);
            const totalEp = historiasEpica.length;
            const doneEp = historiasEpica.filter(
              (h) => h.estado === "Done" || h.estado === "done"
            ).length;
            const progresoEp =
              totalEp > 0 ? Math.round((doneEp / totalEp) * 100) : 0;
            const isEpicEditing = epicEditandoId === ep.id;

            if (vistaCompacta) {
              const isCollapsed = collapsedEpics[ep.id];
              return (
                <div
                  key={ep.id}
                  className="rounded-xl border border-zinc-900 bg-zinc-950 p-4 transition-colors hover:border-[#2A2A2E]"
                >
                  {/* Compact Epic Header */}
                  <div
                    onClick={() => toggleEpicCollapse(ep.id)}
                    className="flex cursor-pointer items-center justify-between gap-4 font-mono select-none"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-zinc-500">
                        {isCollapsed ? "▶" : "▼"}
                      </span>
                      <span className="text-xs font-bold text-white uppercase">
                        {ep.nombre}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      {totalEp > 0 && (
                        <span className="text-[9px] font-bold text-zinc-400">
                          {doneEp}/{totalEp} HUs
                        </span>
                      )}
                      <span className="text-[10px] font-black text-emerald-400">
                        {progresoEp}%
                      </span>
                    </div>
                  </div>

                  {/* Epic Progress Bar */}
                  <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-zinc-900">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-300"
                      style={{ width: `${progresoEp}%` }}
                    />
                  </div>

                  {/* Stories inside Epic */}
                  {!isCollapsed && historiasEpica.length > 0 && (
                    <div className="mt-3.5 flex flex-col gap-3.5 border-l border-zinc-900 pl-3">
                      {historiasEpica.map((h) => {
                        const actividadesStory = tareas.filter(
                          (t) => t.historiaId === h.id
                        );
                        const totalAct = actividadesStory.length;
                        const doneAct = actividadesStory.filter(
                          (t) => t.estado === "done"
                        ).length;
                        const progresoStory =
                          totalAct > 0
                            ? Math.round((doneAct / totalAct) * 100)
                            : 0;

                        return (
                          <div
                            key={h.id}
                            className="flex flex-col gap-1.5 font-mono"
                          >
                            {/* HU Header */}
                            <div className="flex items-center justify-between gap-3 text-[11px]">
                              <span className="font-bold text-zinc-300">
                                HU: {h.titulo}
                              </span>
                              <div className="flex items-center gap-2">
                                {totalAct > 0 && (
                                  <span className="text-[9px] text-zinc-500">
                                    {doneAct}/{totalAct} Tareas
                                  </span>
                                )}
                                <span className="text-[9px] font-bold text-emerald-500/80">
                                  {progresoStory}%
                                </span>
                              </div>
                            </div>

                            {/* HU Progress Line */}
                            <div className="h-0.5 w-full overflow-hidden rounded bg-zinc-900/60">
                              <div
                                className="h-full bg-emerald-500/60"
                                style={{ width: `${progresoStory}%` }}
                              />
                            </div>

                            {/* Activities in HU */}
                            {actividadesStory.length > 0 && (
                              <div className="mt-1 flex flex-col gap-1 border-l border-[#2A2A2E] pl-2.5">
                                {actividadesStory.map((act) => {
                                  let actColor =
                                    "border-zinc-800 bg-zinc-900 text-zinc-400";
                                  let actText = "To Do";

                                  if (act.estado === "done") {
                                    actColor =
                                      "border-emerald-500/20 bg-emerald-500/10 text-emerald-400";
                                    actText = "Done";
                                  } else if (
                                    act.estado === "doing" ||
                                    act.estado === "review" ||
                                    act.estado === "testing" ||
                                    act.estado === "blocked"
                                  ) {
                                    actColor =
                                      "border-amber-500/20 bg-amber-500/10 text-amber-400";
                                    actText = "In Progress";
                                  } else {
                                    actColor =
                                      "border-rose-500/20 bg-rose-500/10 text-rose-400";
                                    actText = "To Do";
                                  }

                                  return (
                                    <div
                                      key={act.id}
                                      className="flex items-center justify-between gap-3 text-[10px]"
                                    >
                                      <div className="flex min-w-0 items-center gap-2">
                                        <input
                                          type="checkbox"
                                          checked={act.estado === "done"}
                                          onChange={() =>
                                            alternarEstadoActividad(
                                              act.id,
                                              act.estado
                                            )
                                          }
                                          className="h-3 w-3 shrink-0 cursor-pointer rounded border-zinc-800 bg-zinc-900 text-emerald-500 focus:ring-emerald-500/20 focus:ring-offset-zinc-950"
                                        />
                                        <span
                                          className={`min-w-0 truncate ${
                                            act.estado === "done"
                                              ? "text-zinc-600 line-through select-none"
                                              : "text-zinc-400 select-none"
                                          }`}
                                        >
                                          {act.titulo}
                                        </span>
                                      </div>
                                      <span
                                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[8px] font-bold whitespace-nowrap uppercase ${actColor}`}
                                      >
                                        {actText}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div
                key={ep.id}
                className="rounded-2xl border border-[#2A2A2E] bg-zinc-950/20 p-5 transition-colors hover:border-zinc-800"
              >
                {/* Epic Header with Epic Progress bar and CRUD triggers */}
                <div className="flex flex-col flex-wrap justify-between gap-3 border-b border-zinc-900 pb-3 md:flex-row md:items-center">
                  <div className="min-w-0 flex-1">
                    {isEpicEditing ? (
                      <div className="mt-1 flex max-w-lg flex-col gap-2 font-mono text-xs">
                        <input
                          type="text"
                          value={epicEditandoNombre}
                          onChange={(e) =>
                            setEpicEditandoNombre(e.target.value)
                          }
                          className="rounded border border-[#2A2A2E] bg-zinc-900 p-1 text-zinc-200 outline-none"
                        />
                        <input
                          type="text"
                          value={epicEditandoDesc}
                          onChange={(e) => setEpicEditandoDesc(e.target.value)}
                          className="rounded border border-[#2A2A2E] bg-zinc-900 p-1 text-zinc-200 outline-none"
                        />
                        <div className="mt-1 flex gap-2">
                          <button
                            onClick={() => guardarEdicionEpic(ep.id)}
                            className="rounded bg-emerald-500 px-2 py-0.5 font-bold text-zinc-950"
                          >
                            Guardar
                          </button>
                          <button
                            onClick={() => setEpicEditandoId(null)}
                            className="rounded border border-zinc-800 px-2 py-0.5"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="group/epicHead flex flex-wrap items-center gap-3">
                        <div className="min-w-0">
                          <h5 className="font-mono text-xs font-bold text-white uppercase">
                            {ep.nombre}
                          </h5>
                          <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                            {ep.descripcion || "Sin descripción."}
                          </p>
                        </div>
                        <div className="flex gap-1 opacity-100 transition-opacity md:opacity-0 md:group-hover/epicHead:opacity-100">
                          <button
                            onClick={() => {
                              setEpicEditandoId(ep.id);
                              setEpicEditandoNombre(ep.nombre);
                              setEpicEditandoDesc(ep.descripcion || "");
                            }}
                            className="flex min-h-11 min-w-11 items-center justify-center text-zinc-500 hover:text-zinc-300"
                            title="Editar Épica"
                          >
                            <Icono.Edit className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => eliminarEpic(ep.id)}
                            className="flex min-h-11 min-w-11 items-center justify-center text-zinc-600 hover:text-rose-400"
                            title="Eliminar Épica"
                          >
                            <Icono.Trash className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-3">
                    <span className="font-mono text-[10px] text-zinc-400">
                      {doneEp}/{totalEp} Historias ({progresoEp})%
                    </span>
                    <div className="h-2 w-24 overflow-hidden rounded-full border border-[#2A2A2E] bg-zinc-900">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${progresoEp}%` }}
                      />
                    </div>
                    <button
                      onClick={() =>
                        setNuevaHistoriaEpicId(
                          nuevaHistoriaEpicId === ep.id ? null : ep.id
                        )
                      }
                      className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 font-mono text-[9px] font-bold text-emerald-400 transition-all select-none hover:bg-[#18181B] active:scale-95"
                    >
                      ＋ Historia
                    </button>
                  </div>
                </div>

                {/* Form to create user story under this epic */}
                {nuevaHistoriaEpicId === ep.id && (
                  <div className="mt-4 flex flex-col gap-3 rounded-xl border border-[#2A2A2E] bg-zinc-950/60 p-4 font-mono text-xs">
                    <span className="font-bold text-white uppercase">
                      ＋ Nueva Historia de Usuario
                    </span>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="flex flex-col gap-1 sm:col-span-2">
                        <span className="text-[9px] text-zinc-500">
                          Título de la Historia
                        </span>
                        <input
                          type="text"
                          value={nuevaHistTitulo}
                          onChange={(e) => setNuevaHistTitulo(e.target.value)}
                          placeholder="Ej: Registro de contratos de clientes"
                          className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-200 outline-none focus:border-emerald-500"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="text-[9px] text-zinc-500">
                          Prioridad
                        </span>
                        <select
                          value={nuevaHistPrio}
                          onChange={(e) => setNuevaHistPrio(e.target.value)}
                          className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-200 outline-none"
                        >
                          <option value="Alta">Alta</option>
                          <option value="Media">Media</option>
                          <option value="Baja">Baja</option>
                        </select>
                      </div>
                      <div className="flex flex-col gap-1 sm:col-span-2">
                        <span className="text-[9px] text-zinc-500">
                          Descripción
                        </span>
                        <input
                          type="text"
                          value={nuevaHistDesc}
                          onChange={(e) => setNuevaHistDesc(e.target.value)}
                          placeholder="Como preventista quiero adjuntar un contrato firmado al cliente..."
                          className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-200 outline-none focus:border-emerald-500"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="text-[9px] text-zinc-500">
                          Estimación (SP)
                        </span>
                        <input
                          type="number"
                          value={nuevaHistEst}
                          onChange={(e) =>
                            setNuevaHistEst(Number(e.target.value))
                          }
                          className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-200 outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>
                    <div className="mt-1 flex justify-end gap-2">
                      <button
                        onClick={() => setNuevaHistoriaEpicId(null)}
                        className="rounded border border-zinc-800 px-2.5 py-1 hover:bg-zinc-900"
                      >
                        Cancelar
                      </button>
                      <button
                        onClick={() => crearHistoria(ep.id)}
                        className="rounded bg-emerald-500 px-3 py-1 font-bold text-zinc-950 hover:bg-emerald-600"
                      >
                        Agregar Historia
                      </button>
                    </div>
                  </div>
                )}

                {/* Associated User Stories List */}
                <div className="mt-4 flex flex-col gap-2">
                  {historiasEpica.length === 0 ? (
                    <div className="py-2 text-center font-mono text-[9px] text-zinc-500 italic">
                      No hay historias vinculadas a esta épica.
                    </div>
                  ) : (
                    historiasEpica.map((h) => {
                      let statusBadge =
                        "bg-zinc-900 text-zinc-500 border-[#2A2A2E]";
                      let dotColor = "bg-zinc-600";

                      if (h.estado === "Done" || h.estado === "done") {
                        statusBadge =
                          "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
                        dotColor = "bg-emerald-500";
                      } else if (
                        h.estado === "InProgress" ||
                        h.estado === "doing"
                      ) {
                        statusBadge =
                          "bg-amber-500/10 text-amber-400 border-amber-500/20";
                        dotColor = "bg-amber-500";
                      }

                      let prioColor = "text-zinc-500 border-zinc-800";
                      if (h.prioridad === "Alta")
                        prioColor =
                          "text-rose-400 border-rose-900/20 bg-rose-950/20";
                      else if (h.prioridad === "Media")
                        prioColor =
                          "text-amber-400 border-amber-900/20 bg-amber-950/20";

                      // Calculate nested activities status
                      const actividadesStory = tareas.filter(
                        (t) => t.historiaId === h.id
                      );
                      const totalAct = actividadesStory.length;
                      const doneAct = actividadesStory.filter(
                        (t) => t.estado === "done"
                      ).length;
                      const isStoryEditing = historiaEditandoId === h.id;

                      return (
                        <div
                          key={h.id}
                          className="flex flex-col gap-3 rounded-xl border border-zinc-900 bg-zinc-950/40 px-4 py-3 hover:bg-zinc-950/60"
                        >
                          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                            {isStoryEditing ? (
                              <div className="flex max-w-xl flex-1 flex-col gap-2 font-mono text-xs">
                                <input
                                  type="text"
                                  value={historiaEditandoTitulo}
                                  onChange={(e) =>
                                    setHistoriaEditandoTitulo(e.target.value)
                                  }
                                  className="rounded border border-zinc-800 bg-zinc-900 p-1 text-zinc-200 outline-none"
                                />
                                <input
                                  type="text"
                                  value={historiaEditandoDesc}
                                  onChange={(e) =>
                                    setHistoriaEditandoDesc(e.target.value)
                                  }
                                  className="rounded border border-zinc-800 bg-zinc-900 p-1 text-zinc-200 outline-none"
                                />
                                <div className="flex items-center gap-3">
                                  <div className="flex items-center gap-1">
                                    <span className="text-[9px] text-zinc-500">
                                      Prio:
                                    </span>
                                    <select
                                      value={historiaEditandoPrio}
                                      onChange={(e) =>
                                        setHistoriaEditandoPrio(e.target.value)
                                      }
                                      className="rounded border border-[#2A2A2E] bg-zinc-900 p-0.5 text-zinc-200 outline-none"
                                    >
                                      <option value="Alta">Alta</option>
                                      <option value="Media">Media</option>
                                      <option value="Baja">Baja</option>
                                    </select>
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <span className="text-[9px] text-zinc-500">
                                      SP:
                                    </span>
                                    <input
                                      type="number"
                                      value={historiaEditandoEst}
                                      onChange={(e) =>
                                        setHistoriaEditandoEst(
                                          Number(e.target.value)
                                        )
                                      }
                                      className="w-12 rounded border border-[#2A2A2E] bg-zinc-900 p-0.5 text-zinc-200 outline-none"
                                    />
                                  </div>
                                  <button
                                    onClick={() => guardarEdicionHistoria(h.id)}
                                    className="ml-auto rounded bg-emerald-500 px-2 py-0.5 font-bold text-zinc-950"
                                  >
                                    Guardar
                                  </button>
                                  <button
                                    onClick={() => setHistoriaEditandoId(null)}
                                    className="rounded border border-zinc-800 px-2 py-0.5"
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="group/storyTitle flex min-w-0 flex-1 items-start gap-3">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono text-xs font-bold text-zinc-200">
                                      {h.titulo}
                                    </span>
                                    {totalAct > 0 && (
                                      <span className="rounded-full border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[8px] text-zinc-500">
                                        {doneAct}/{totalAct} Tareas
                                      </span>
                                    )}
                                  </div>
                                  <span className="mt-0.5 block font-mono text-[10px] leading-relaxed text-zinc-500">
                                    {h.descripcion}
                                  </span>
                                </div>
                                <div className="flex gap-1 opacity-100 transition-opacity md:opacity-0 md:group-hover/storyTitle:opacity-100">
                                  <button
                                    onClick={() => {
                                      setHistoriaEditandoId(h.id);
                                      setHistoriaEditandoTitulo(h.titulo);
                                      setHistoriaEditandoDesc(
                                        h.descripcion || ""
                                      );
                                      setHistoriaEditandoPrio(
                                        h.prioridad || "Media"
                                      );
                                      setHistoriaEditandoEst(h.estimacion || 3);
                                    }}
                                    className="flex min-h-11 min-w-11 items-center justify-center text-zinc-500 hover:text-zinc-300"
                                    title="Editar Historia"
                                  >
                                    <Icono.Edit className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => eliminarHistoria(h.id)}
                                    className="flex min-h-11 min-w-11 items-center justify-center text-zinc-600 hover:text-rose-400"
                                    title="Eliminar Historia"
                                  >
                                    <Icono.Trash className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            )}

                            {!isStoryEditing && (
                              <div className="flex shrink-0 items-center gap-2.5 sm:justify-end">
                                {/* Priority Badge */}
                                {h.prioridad && (
                                  <span
                                    className={`rounded-md border px-2 py-0.5 font-mono text-[9px] uppercase ${prioColor}`}
                                  >
                                    {h.prioridad}
                                  </span>
                                )}

                                {/* Estimation points */}
                                {h.estimacion !== undefined && (
                                  <span className="rounded-md border border-zinc-800/80 bg-zinc-900 px-2 py-0.5 font-mono text-[9px] text-zinc-400 select-none">
                                    {h.estimacion} SP
                                  </span>
                                )}

                                {/* Status Cycler Badge */}
                                <button
                                  onClick={() =>
                                    alternarEstadoHistoria(
                                      h.id,
                                      h.estado || "Todo"
                                    )
                                  }
                                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1 font-mono text-[9px] font-bold tracking-wide uppercase transition-all select-none hover:brightness-110 active:scale-95 ${statusBadge}`}
                                  title="Haz clic para cambiar de estado"
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${dotColor}`}
                                  />
                                  {h.estado || "Todo"}
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Nested Activities CRUD Checklist */}
                          <div className="mt-1.5 flex flex-col gap-2 border-l border-zinc-900 pl-3">
                            {actividadesStory.map((act) => {
                              const isEditing = actividadEditandoId === act.id;
                              return (
                                <div
                                  key={act.id}
                                  className="group/act flex items-center justify-between gap-3 py-0.5"
                                >
                                  <div className="flex min-w-0 flex-1 items-center gap-2">
                                    <input
                                      type="checkbox"
                                      checked={act.estado === "done"}
                                      onChange={() =>
                                        alternarEstadoActividad(
                                          act.id,
                                          act.estado
                                        )
                                      }
                                      className="h-3 w-3 cursor-pointer rounded border-zinc-800 bg-zinc-900 text-emerald-500 focus:ring-emerald-500/20 focus:ring-offset-zinc-950"
                                    />
                                    {isEditing ? (
                                      <input
                                        type="text"
                                        value={actividadEditandoTexto}
                                        onChange={(e) =>
                                          setActividadEditandoTexto(
                                            e.target.value
                                          )
                                        }
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter")
                                            guardarEdicionActividad(act.id);
                                          if (e.key === "Escape")
                                            setActividadEditandoId(null);
                                        }}
                                        onBlur={() =>
                                          guardarEdicionActividad(act.id)
                                        }
                                        autoFocus
                                        className="w-full rounded border border-[#2A2A2E] bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-zinc-200 outline-none"
                                      />
                                    ) : (
                                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <span
                                            onDoubleClick={() => {
                                              setActividadEditandoId(act.id);
                                              setActividadEditandoTexto(
                                                act.titulo
                                              );
                                            }}
                                            className={`cursor-pointer truncate font-mono text-[10px] font-bold select-none ${
                                              act.estado === "done"
                                                ? "text-zinc-500 line-through"
                                                : "text-zinc-400 hover:text-zinc-300"
                                            }`}
                                            title="Doble clic para editar"
                                          >
                                            {act.titulo}
                                          </span>
                                          {Array.isArray(
                                            (act as any).etiquetas
                                          ) &&
                                            (act as any).etiquetas.length >
                                              0 && (
                                              <div className="flex flex-wrap gap-1">
                                                {(act as any).etiquetas.map(
                                                  (tag: string) => {
                                                    let colorClass =
                                                      "bg-[#18181B] text-zinc-400 border-zinc-800";
                                                    if (
                                                      tag.toUpperCase() ===
                                                      "FRONTEND"
                                                    )
                                                      colorClass =
                                                        "bg-sky-500/10 text-sky-400 border-sky-500/20";
                                                    if (
                                                      tag.toUpperCase() ===
                                                      "BACKEND"
                                                    )
                                                      colorClass =
                                                        "bg-amber-500/10 text-amber-400 border-amber-500/20";
                                                    if (
                                                      tag.toUpperCase() ===
                                                        "BD" ||
                                                      tag.toUpperCase() ===
                                                        "DATABASE"
                                                    )
                                                      colorClass =
                                                        "bg-purple-500/10 text-purple-400 border-purple-500/20";
                                                    if (
                                                      tag.toUpperCase() ===
                                                      "TESTING"
                                                    )
                                                      colorClass =
                                                        "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
                                                    return (
                                                      <span
                                                        key={tag}
                                                        className={`rounded border px-1 py-0.5 font-mono text-[6px] font-bold uppercase ${colorClass}`}
                                                      >
                                                        {tag}
                                                      </span>
                                                    );
                                                  }
                                                )}
                                              </div>
                                            )}
                                        </div>
                                        {((act as any).rol ||
                                          (act as any).componente ||
                                          (act as any).modulo) && (
                                          <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[8px] text-zinc-500">
                                            {(act as any).modulo && (
                                              <span>{(act as any).modulo}</span>
                                            )}
                                            {(act as any).rol && (
                                              <span>{(act as any).rol}</span>
                                            )}
                                            {(act as any).componente && (
                                              <span>
                                                {(act as any).componente}
                                              </span>
                                            )}
                                            {(act as any).pasos &&
                                              (act as any).pasos.length > 0 && (
                                                <span>
                                                  {(act as any).pasos.length}{" "}
                                                  pasos
                                                </span>
                                              )}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-2 opacity-100 transition-opacity md:opacity-0 md:group-hover/act:opacity-100">
                                    {!isEditing && (
                                      <button
                                        onClick={() => {
                                          setActividadEditandoId(act.id);
                                          setActividadEditandoTexto(act.titulo);
                                        }}
                                        className="font-mono text-[9px] text-zinc-600 hover:text-zinc-400"
                                        title="Editar"
                                      >
                                        Editar
                                      </button>
                                    )}
                                    <button
                                      onClick={() => borrarActividad(act.id)}
                                      className="flex min-h-11 min-w-11 items-center justify-center font-mono text-[9px] text-zinc-600 hover:text-rose-400"
                                      title="Borrar"
                                    >
                                      <Icono.Trash className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}

                            {/* Add Activity Input */}
                            <div className="flex items-center gap-2 border-t border-zinc-900/40 pt-1">
                              <input
                                type="text"
                                placeholder="＋ Añadir tarea técnica para el desarrollador..."
                                value={nuevaActividadTexto[h.id] || ""}
                                onChange={(e) =>
                                  setNuevaActividadTexto({
                                    ...nuevaActividadTexto,
                                    [h.id]: e.target.value,
                                  })
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") crearActividad(h.id);
                                }}
                                className="flex-1 border-none bg-transparent font-mono text-[9px] text-zinc-500 placeholder-zinc-600 outline-none focus:text-zinc-400 focus:placeholder-zinc-500"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
