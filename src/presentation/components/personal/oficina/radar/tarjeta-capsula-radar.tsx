"use client";

import React, { useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  Check,
  ExternalLink,
  Lightbulb,
  Plus,
  RefreshCw,
  RotateCcw,
  Wrench,
  X,
} from "lucide-react";
import type {
  EjeTematico,
  RadarCapsula,
} from "../../../../../domain/entidades/radar.entity";

const ESTILO_EJE: Record<EjeTematico, string> = {
  "IA Comercios": "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  "Dev, IDEs y Datos": "border-sky-500/30 bg-sky-500/10 text-sky-300",
  "ERP y Benchmarking": "border-violet-500/30 bg-violet-500/10 text-violet-300",
  "Normativa y ARCA": "border-amber-500/30 bg-amber-500/10 text-amber-300",
  Ciberseguridad: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  "Servicios PyME": "border-teal-500/30 bg-teal-500/10 text-teal-300",
  "Algoritmo Redes": "border-indigo-500/30 bg-indigo-500/10 text-indigo-300",
  Otros: "border-zinc-700 bg-zinc-800/60 text-zinc-300",
};

export function tiempoRelativoCorto(iso: string, ahoraMs: number): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const diffMin = Math.max(0, Math.floor((ahoraMs - ms) / 60_000));
  if (diffMin < 60) return `hace ${Math.max(1, diffMin)}m`;
  const diffHoras = Math.floor(diffMin / 60);
  if (diffHoras < 24) return `hace ${diffHoras}h`;
  const diffDias = Math.floor(diffHoras / 24);
  if (diffDias === 1) return "ayer";
  if (diffDias < 30) return `hace ${diffDias}d`;
  const diffMeses = Math.floor(diffDias / 30);
  return `hace ${diffMeses} mes${diffMeses > 1 ? "es" : ""}`;
}

interface TarjetaCapsulaRadarProps {
  capsula: RadarCapsula;
  ahoraMs: number;
  modo: "hoy" | "banco";
  seleccionada?: boolean;
  onToggleSeleccion?: (id: string) => void;
  onAlternarGuardar: (id: string) => void;
  onMarcarVista: (id: string, vista: boolean) => void;
  onEnviarAIdea: (capsula: RadarCapsula) => void;
  onActualizarTags?: (id: string, tags: string[]) => void;
}

/**
 * Tarjeta editorial de lectura rápida (8 segundos) sin emojis ni ruido visual.
 * Cumple targets táctiles >= 44px en móvil y contraste sobrio.
 */
export const TarjetaCapsulaRadar: React.FC<TarjetaCapsulaRadarProps> = ({
  capsula,
  ahoraMs,
  modo,
  seleccionada = false,
  onToggleSeleccion,
  onAlternarGuardar,
  onMarcarVista,
  onEnviarAIdea,
  onActualizarTags,
}) => {
  const [nuevoTag, setNuevoTag] = useState("");
  const [editandoTags, setEditandoTags] = useState(false);

  const agregarTag = () => {
    const limpio = nuevoTag.trim().replace(/^#+/, "");
    if (!limpio || !onActualizarTags) return;
    onActualizarTags(capsula.id, [...capsula.tags, limpio]);
    setNuevoTag("");
  };

  const quitarTag = (tag: string) => {
    if (!onActualizarTags) return;
    onActualizarTags(
      capsula.id,
      capsula.tags.filter((t) => t !== tag)
    );
  };

  return (
    <article
      className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 transition-colors ${
        seleccionada
          ? "border-emerald-500/50 bg-emerald-500/5"
          : "border-[#2A2A2E] bg-[#141417] hover:border-zinc-700/80"
      }`}
    >
      <div className="flex flex-col gap-2.5">
        {/* Meta superior */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {modo === "banco" && onToggleSeleccion && (
              <label className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-[#2A2A2E] bg-[#0D0D0F]">
                <input
                  type="checkbox"
                  checked={seleccionada}
                  onChange={() => onToggleSeleccion(capsula.id)}
                  aria-label={`Seleccionar ${capsula.titulo} para informes`}
                  className="h-3.5 w-3.5 accent-emerald-500"
                />
              </label>
            )}
            <span
              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${ESTILO_EJE[capsula.eje]}`}
            >
              {capsula.eje}
            </span>
            {capsula.esHerramienta && (
              <span className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800/80 px-1.5 py-0.5 text-[11px] font-medium text-zinc-200">
                <Wrench className="h-3 w-3" strokeWidth={1.75} />
                Herramienta
              </span>
            )}
            <span className="text-zinc-500">{capsula.fuenteNombre}</span>
            <span className="text-zinc-700">·</span>
            <span className="text-zinc-500">
              {tiempoRelativoCorto(capsula.fechaActualizacion, ahoraMs)}
            </span>
          </div>

          <span
            title="Relevancia asignada por el filtro técnico"
            className={`shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-xs font-bold ${
              capsula.relevancia >= 9
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : capsula.relevancia >= 7
                  ? "border-zinc-700 bg-zinc-800/60 text-zinc-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-500"
            }`}
          >
            {capsula.relevancia}/10
          </span>
        </div>

        {/* Etiqueta sobria de actualización por compresión de entidadClave */}
        {capsula.version > 1 && capsula.cambioRespectoAnterior && (
          <div className="flex items-start gap-2 rounded-lg border border-sky-500/25 bg-sky-500/10 px-2.5 py-1.5 text-xs text-sky-200">
            <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-sky-300">
              <RefreshCw className="h-3 w-3" strokeWidth={1.75} />
              Actualizado v{capsula.version}
            </span>
            <span className="line-clamp-2 text-sky-100/90">
              {capsula.cambioRespectoAnterior}
            </span>
          </div>
        )}

        {/* Titular */}
        <h3 className="line-clamp-2 text-base leading-snug font-semibold text-zinc-100">
          {capsula.titulo}
        </h3>

        {/* Qué es */}
        <p className="line-clamp-2 text-xs leading-relaxed text-zinc-400 sm:text-sm">
          {capsula.queEs}
        </p>

        {/* Aplicación comercial / técnica */}
        <div className="rounded-r-lg border-l-2 border-emerald-500/60 bg-[#0E0E11] py-1.5 pr-2.5 pl-3">
          <span className="block text-[10px] font-semibold tracking-wider text-emerald-400/90 uppercase">
            Aplicación
          </span>
          <p className="mt-0.5 text-xs leading-relaxed text-zinc-300">
            {capsula.aplicacionComercial}
          </p>
        </div>

        {/* Tags (editables de forma persistente en Banco) */}
        {(capsula.tags.length > 0 || modo === "banco") && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {capsula.tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 rounded-md border border-[#2A2A2E] bg-[#0D0D0F] px-2 py-0.5 font-mono text-[11px] text-zinc-400"
              >
                {tag}
                {modo === "banco" && editandoTags && onActualizarTags && (
                  <button
                    type="button"
                    onClick={() => quitarTag(tag)}
                    aria-label={`Quitar tag ${tag}`}
                    className="text-zinc-500 hover:text-rose-400"
                  >
                    <X className="h-3 w-3" strokeWidth={1.75} />
                  </button>
                )}
              </span>
            ))}

            {modo === "banco" && onActualizarTags && (
              <>
                {editandoTags ? (
                  <div className="inline-flex items-center gap-1">
                    <input
                      type="text"
                      value={nuevoTag}
                      onChange={(e) => setNuevoTag(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          agregarTag();
                        }
                        if (e.key === "Escape") setEditandoTags(false);
                      }}
                      placeholder="tag..."
                      className="w-24 rounded-md border border-emerald-500/40 bg-[#0D0D0F] px-2 py-0.5 text-xs text-zinc-200 outline-none"
                    />
                    <button
                      type="button"
                      onClick={agregarTag}
                      className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-300"
                    >
                      OK
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditandoTags(false)}
                      className="text-[11px] text-zinc-500 hover:text-zinc-300"
                    >
                      Listo
                    </button>
                  </div>
                ) : (
                  capsula.tags.length < 4 && (
                    <button
                      type="button"
                      onClick={() => setEditandoTags(true)}
                      className="inline-flex items-center gap-0.5 rounded-md border border-dashed border-[#323238] px-2 py-0.5 text-[11px] text-zinc-500 hover:border-zinc-500 hover:text-zinc-300"
                    >
                      <Plus className="h-3 w-3" strokeWidth={1.75} />
                      Editar tags
                    </button>
                  )
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* 4 Acciones táctiles limpias (min-h-11 en móvil) */}
      <div className="grid grid-cols-2 gap-2 border-t border-[#222226] pt-3 sm:flex sm:flex-wrap sm:items-center sm:justify-between">
        <div className="col-span-2 grid grid-cols-3 gap-1.5 sm:flex sm:items-center sm:gap-1.5">
          <button
            type="button"
            onClick={() => onAlternarGuardar(capsula.id)}
            className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors sm:min-h-9 ${
              capsula.guardadaEnBanco
                ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                : "border-[#2A2A2E] bg-[#0D0D0F] text-zinc-300 hover:border-zinc-600 hover:text-white"
            }`}
          >
            {capsula.guardadaEnBanco ? (
              <BookmarkCheck className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            ) : (
              <Bookmark className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            )}
            <span>{capsula.guardadaEnBanco ? "Guardada" : "Guardar"}</span>
          </button>

          <button
            type="button"
            onClick={() => onEnviarAIdea(capsula)}
            className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors sm:min-h-9 ${
              capsula.enviadaAContenido
                ? "border-sky-500/30 bg-sky-500/10 text-sky-300"
                : "border-[#2A2A2E] bg-[#0D0D0F] text-zinc-300 hover:border-zinc-600 hover:text-white"
            }`}
          >
            <Lightbulb className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>{capsula.enviadaAContenido ? "En Backlog" : "+ Idea"}</span>
          </button>

          <a
            href={capsula.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] px-2.5 py-2 text-xs font-semibold text-zinc-300 transition-colors hover:border-zinc-600 hover:text-white sm:min-h-9"
          >
            <ExternalLink className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>Fuente</span>
          </a>
        </div>

        {modo === "hoy" ? (
          <button
            type="button"
            onClick={() => onMarcarVista(capsula.id, true)}
            className="col-span-2 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-zinc-950 transition-colors hover:bg-emerald-400 sm:min-h-9"
          >
            <Check className="h-4 w-4 shrink-0" strokeWidth={2} />
            <span>Listo</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onMarcarVista(capsula.id, !capsula.vista)}
            className="col-span-2 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] px-3 py-2 text-xs font-semibold text-zinc-400 transition-colors hover:border-zinc-600 hover:text-zinc-200 sm:min-h-9"
          >
            {capsula.vista ? (
              <>
                <RotateCcw
                  className="h-3.5 w-3.5 shrink-0"
                  strokeWidth={1.75}
                />
                <span>Volver a Hoy</span>
              </>
            ) : (
              <>
                <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>Marcar vista</span>
              </>
            )}
          </button>
        )}
      </div>
    </article>
  );
};
