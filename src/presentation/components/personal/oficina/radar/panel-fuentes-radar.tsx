"use client";

import React, { useState } from "react";
import { Plus, Rss, Trash2 } from "lucide-react";
import {
  EJES_TEMATICOS_RADAR,
  type EjeTematico,
  type RadarFuente,
  type TipoFuenteRadar,
} from "../../../../../domain/entidades/radar.entity";
import {
  alternarFuenteActiva,
  crearFuenteRadar,
  eliminarFuenteRadar,
} from "../../../../../application/servicios/radar-memoria.service";
import { useToast } from "../../../../hooks/useToast";
import { tiempoRelativoCorto } from "./tarjeta-capsula-radar";

interface PanelFuentesRadarProps {
  fuentes: RadarFuente[];
  ahoraMs: number;
}

const ETIQUETA_TIPO_FUENTE: Record<TipoFuenteRadar, string> = {
  rss: "Feed RSS",
  google_news_rss: "Google News",
  hn_algolia: "HN Algolia",
};

/**
 * Gestión minimalista de fuentes del Radar: switch On/Off persistente
 * (Dexie + Supabase vía QueueService) y formulario compacto para agregar
 * feeds RSS o búsquedas de Google News.
 */
export const PanelFuentesRadar: React.FC<PanelFuentesRadarProps> = ({
  fuentes,
  ahoraMs,
}) => {
  const { mostrarToast } = useToast();
  const [nombre, setNombre] = useState("");
  const [tipo, setTipo] = useState<TipoFuenteRadar>("rss");
  const [urlOQuery, setUrlOQuery] = useState("");
  const [ejeSugerido, setEjeSugerido] =
    useState<EjeTematico>("Dev, IDEs y Datos");
  const [guardando, setGuardando] = useState(false);

  const activasCount = fuentes.filter((f) => f.activa).length;

  const handleAgregar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim() || !urlOQuery.trim()) {
      mostrarToast("Completá el nombre y la URL o búsqueda.", "error");
      return;
    }
    if (tipo === "rss" && !/^https?:\/\/.+/i.test(urlOQuery.trim())) {
      mostrarToast(
        "Una fuente RSS debe comenzar con http:// o https://.",
        "error"
      );
      return;
    }

    setGuardando(true);
    try {
      await crearFuenteRadar({
        nombre: nombre.trim(),
        tipo,
        urlOQuery: urlOQuery.trim(),
        ejeSugerido,
        activa: true,
      });
      setNombre("");
      setUrlOQuery("");
      mostrarToast("Fuente agregada al Radar.", "exito");
    } catch (err: unknown) {
      mostrarToast(
        err instanceof Error ? err.message : "No se pudo agregar la fuente.",
        "error"
      );
    } finally {
      setGuardando(false);
    }
  };

  const handleToggle = async (id: string) => {
    await alternarFuenteActiva(id);
  };

  const handleEliminar = async (fuente: RadarFuente) => {
    await eliminarFuenteRadar(fuente.id);
    mostrarToast(`Fuente "${fuente.nombre}" eliminada.`, "info");
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      {/* Formulario compacto de alta */}
      <form
        onSubmit={(e) => void handleAgregar(e)}
        className="flex flex-col gap-3 rounded-2xl border border-[#2A2A2E] bg-[#141417] p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-xs font-bold tracking-wider text-zinc-200 uppercase">
            <Rss className="h-4 w-4 text-emerald-400" strokeWidth={1.75} />
            Agregar fuente personalizada
          </span>
          <span className="font-mono text-xs text-zinc-500">
            {activasCount}/{fuentes.length} activas
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <input
            type="text"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Nombre (ej. Blog Cloudflare)"
            className="min-h-11 rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500/50 sm:min-h-10"
          />

          <div className="grid grid-cols-2 gap-2">
            <select
              value={tipo}
              onChange={(e) => setTipo(e.target.value as TipoFuenteRadar)}
              aria-label="Tipo de fuente"
              className="min-h-11 rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] px-2.5 py-2 text-xs text-zinc-200 outline-none focus:border-emerald-500/50 sm:min-h-10"
            >
              <option value="rss">Feed RSS / Atom</option>
              <option value="google_news_rss">Google News Query</option>
              <option value="hn_algolia">HN Algolia</option>
            </select>

            <select
              value={ejeSugerido}
              onChange={(e) => setEjeSugerido(e.target.value as EjeTematico)}
              aria-label="Eje temático sugerido"
              className="min-h-11 rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] px-2.5 py-2 text-xs text-zinc-200 outline-none focus:border-emerald-500/50 sm:min-h-10"
            >
              {EJES_TEMATICOS_RADAR.map((eje) => (
                <option key={eje} value={eje}>
                  {eje}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={urlOQuery}
            onChange={(e) => setUrlOQuery(e.target.value)}
            placeholder={
              tipo === "google_news_rss"
                ? 'Query (ej. ("Mercado Libre" OR "ARCA") API)'
                : tipo === "hn_algolia"
                  ? "tags=(story,show_hn)&numericFilters=points>=100"
                  : "https://ejemplo.com/rss.xml"
            }
            className="min-h-11 flex-1 rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500/50 sm:min-h-10"
          />
          <button
            type="submit"
            disabled={guardando}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50 sm:min-h-10"
          >
            <Plus className="h-4 w-4" strokeWidth={2} />
            Agregar
          </button>
        </div>
      </form>

      {/* Listado de fuentes configuradas */}
      <div className="flex flex-col gap-2">
        {fuentes.map((f) => (
          <div
            key={f.id}
            className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 transition-colors ${
              f.activa
                ? "border-[#2A2A2E] bg-[#141417]"
                : "border-[#222226] bg-[#101013] opacity-65"
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-sm font-semibold text-zinc-100">
                  {f.nombre}
                </span>
                <span className="rounded-md border border-zinc-700 bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                  {ETIQUETA_TIPO_FUENTE[f.tipo]}
                </span>
                <span className="rounded-md border border-[#2A2A2E] bg-[#0D0D0F] px-1.5 py-0.5 text-[10px] text-zinc-400">
                  {f.ejeSugerido}
                </span>
              </div>
              <p className="mt-1 truncate font-mono text-[11px] text-zinc-500">
                {f.urlOQuery}
              </p>
              {f.ultimaSincronizacion && (
                <span className="mt-0.5 block text-[10px] text-zinc-500">
                  Última sync:{" "}
                  {tiempoRelativoCorto(f.ultimaSincronizacion, ahoraMs)}
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={f.activa}
                aria-label={`${f.activa ? "Desactivar" : "Activar"} ${f.nombre}`}
                onClick={() => void handleToggle(f.id)}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                  f.activa
                    ? "border-emerald-500/50 bg-emerald-500/25"
                    : "border-[#2A2A2E] bg-[#0D0D0F]"
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                    f.activa
                      ? "translate-x-6 bg-emerald-400"
                      : "translate-x-1 bg-zinc-500"
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={() => void handleEliminar(f)}
                aria-label={`Eliminar ${f.nombre}`}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-transparent text-zinc-500 transition-colors hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-400"
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
