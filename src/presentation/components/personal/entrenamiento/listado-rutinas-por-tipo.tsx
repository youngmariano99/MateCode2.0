"use client";

import React, { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../../../offline/dexie/db";
import { Badge } from "../../badge";
import { Icono } from "../../icons";
import {
  categoriaEfectivaRutina,
  CATEGORIAS_RUTINA,
  ETIQUETA_CATEGORIA_RUTINA,
  type CategoriaRutina,
  type EstructuraSeries,
  type EstructuraTiempo,
  type PlantillaRutina,
} from "../../../../domain/entidades/rutina.entity";
import {
  COLOR_CATEGORIA_BADGE,
  ModalDetalleRutina,
} from "./modal-detalle-rutina";

const SIN_RUTINAS: PlantillaRutina[] = [];

function resumenEjerciciosRutina(r: PlantillaRutina): string {
  if (r.tipoEstructura === "series") {
    const est = r.estructura as EstructuraSeries;
    const n = est?.bloques?.length ?? 0;
    return `${n} ${n === 1 ? "ejercicio" : "ejercicios"}`;
  }
  const est = r.estructura as EstructuraTiempo;
  const n = est?.ejercicioIds?.length ?? 0;
  const rondas = est?.numeroRondas ? ` · ${est.numeroRondas} rondas` : "";
  return `${n} ${n === 1 ? "ejercicio" : "ejercicios"}${rondas}`;
}

/**
 * Listado de todas las rutinas activas separadas por categoría funcional
 * (Fuerza, Aeróbico / Cardio, Pausa Activa, Movilidad). Hacer clic en cualquier
 * rutina abre ModalDetalleRutina para ver ejercicios, reps, kg y niveles.
 */
export const ListadoRutinasPorTipo: React.FC = () => {
  const [filtro, setFiltro] = useState<CategoriaRutina | "todas">("todas");
  const [rutinaDetalleId, setRutinaDetalleId] = useState<string | null>(null);

  const todas =
    useLiveQuery(() =>
      db.plantilla_rutina.filter((r) => !r.eliminado).toArray()
    ) ?? SIN_RUTINAS;

  const porCategoria = useMemo(() => {
    const map: Record<CategoriaRutina, PlantillaRutina[]> = {
      fuerza: [],
      aerobico: [],
      pausa_activa: [],
      movilidad: [],
    };
    for (const r of todas) {
      map[categoriaEfectivaRutina(r)].push(r);
    }
    return map;
  }, [todas]);

  const categoriasVisibles =
    filtro === "todas"
      ? CATEGORIAS_RUTINA.filter((c) => porCategoria[c].length > 0)
      : [filtro];

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[#2A2A2E] bg-[#18181B] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Icono.Dumbbell className="h-4 w-4 text-emerald-400" />
          <h3 className="text-xs font-bold tracking-wider text-zinc-200 uppercase">
            Tus Rutinas por Tipo ({todas.length})
          </h3>
        </div>
        <span className="text-[11px] text-zinc-500">
          Tocá cualquier rutina para ver sus ejercicios, reps y niveles.
        </span>
      </div>

      {/* Pills de filtro por categoría */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setFiltro("todas")}
          className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition-all ${
            filtro === "todas"
              ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
              : "border-[#2A2A2E] bg-[#0D0D0F] text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Todas ({todas.length})
        </button>
        {CATEGORIAS_RUTINA.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setFiltro(filtro === cat ? "todas" : cat)}
            className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition-all ${
              filtro === cat
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                : "border-[#2A2A2E] bg-[#0D0D0F] text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {ETIQUETA_CATEGORIA_RUTINA[cat]} ({porCategoria[cat].length})
          </button>
        ))}
      </div>

      {todas.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#2A2A2E] p-6 text-center text-xs text-zinc-500">
          Todavía no tenés rutinas creadas. Creá una abajo o importá desde JSON.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {categoriasVisibles.map((cat) => {
            const lista = porCategoria[cat];
            if (lista.length === 0) {
              return (
                <div
                  key={cat}
                  className="rounded-xl border border-dashed border-[#2A2A2E] p-4 text-center text-xs text-zinc-500"
                >
                  No hay rutinas de tipo {ETIQUETA_CATEGORIA_RUTINA[cat]}.
                </div>
              );
            }
            return (
              <div key={cat} className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <Badge color={COLOR_CATEGORIA_BADGE[cat]}>
                    {ETIQUETA_CATEGORIA_RUTINA[cat]}
                  </Badge>
                  <span className="text-[11px] text-zinc-500">
                    {lista.length} {lista.length === 1 ? "rutina" : "rutinas"}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {lista.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setRutinaDetalleId(r.id)}
                      className="group flex flex-col gap-1 rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] p-3 text-left transition-all hover:border-emerald-500/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-zinc-100 group-hover:text-emerald-400">
                          {r.nombre}
                        </span>
                        <span className="text-[10px] text-zinc-500">Ver →</span>
                      </div>
                      <span className="text-[11px] text-zinc-400">
                        {resumenEjerciciosRutina(r)} ·{" "}
                        {r.formato.replace("_", " ")}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ModalDetalleRutina
        plantillaId={rutinaDetalleId}
        onCerrar={() => setRutinaDetalleId(null)}
      />
    </div>
  );
};
