"use client";

import React, { useState } from "react";
import { CloudDownload, CloudUpload } from "lucide-react";
import { useOffline } from "../../../offline/hooks/useOffline";
import { useSync } from "../../../offline/hooks/useSync";
import { useQueue } from "../../../offline/hooks/useQueue";
import { useToast } from "../../../presentation/hooks/useToast";
import { SyncService } from "../../../offline/services/sync.service";

export const SyncIndicator: React.FC = () => {
  const { online } = useOffline();
  const { sincronizando, descargando, bajarDesdeSupabase } = useSync();
  const { cantidadPendientes } = useQueue();
  const { mostrarToast } = useToast();
  const [respaldando, setRespaldando] = useState(false);

  const ocupado = respaldando || descargando;

  const handleRespaldarCompleto = async () => {
    if (ocupado) return;
    if (!online) {
      mostrarToast("No hay conexión a internet para respaldar.", "error");
      return;
    }

    setRespaldando(true);
    try {
      await SyncService.respaldarTodoEnSupabase((msg) => {
        mostrarToast(msg, "info");
      });
      mostrarToast(
        "Respaldo completo guardado en Supabase con éxito.",
        "exito"
      );
    } catch (err: unknown) {
      console.error(err);
      const message = err instanceof Error ? err.message : String(err);
      mostrarToast(`Error al respaldar en Supabase: ${message}`, "error");
    } finally {
      setRespaldando(false);
    }
  };

  const handleTraerDeNube = async () => {
    if (ocupado) return;
    await bajarDesdeSupabase({ silencioso: false });
  };

  return (
    <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap select-none sm:gap-3">
      <div className="flex items-center gap-2">
        <div
          className={`h-2.5 w-2.5 shrink-0 rounded-full transition-all duration-300 ${
            sincronizando || descargando || respaldando
              ? "animate-pulse bg-amber-400 shadow-md shadow-amber-500/50"
              : !online
                ? "bg-red-500"
                : "bg-emerald-500 shadow-md shadow-emerald-500/50"
          }`}
        />
        <span className="hidden font-mono text-xs font-bold text-zinc-400 sm:inline">
          {descargando
            ? "Descargando..."
            : respaldando
              ? "Respaldando..."
              : sincronizando
                ? "Sincronizando..."
                : !online
                  ? "Sin conexión"
                  : cantidadPendientes > 0
                    ? `${cantidadPendientes} pendiente${
                        cantidadPendientes > 1 ? "s" : ""
                      }`
                    : "Conectado"}
        </span>
      </div>

      {online && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void handleTraerDeNube()}
            disabled={ocupado}
            aria-label="Traer datos desde Supabase"
            className={`inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold whitespace-nowrap text-zinc-300 transition-all duration-200 hover:bg-zinc-800 hover:text-white ${
              ocupado
                ? "animate-pulse cursor-not-allowed opacity-50"
                : "cursor-pointer"
            }`}
            title="Descargar últimos datos desde Supabase a este dispositivo"
          >
            <CloudDownload
              className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5"
              strokeWidth={1.75}
            />
            <span className="hidden md:inline">
              {descargando ? "Trayendo..." : "Traer Nube"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleRespaldarCompleto()}
            disabled={ocupado}
            aria-label="Respaldar datos locales en Supabase"
            className={`inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold whitespace-nowrap text-zinc-300 transition-all duration-200 hover:bg-zinc-800 hover:text-white ${
              ocupado
                ? "animate-pulse cursor-not-allowed opacity-50"
                : "cursor-pointer"
            }`}
            title="Respaldar todos los datos locales en Supabase"
          >
            <CloudUpload
              className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5"
              strokeWidth={1.75}
            />
            <span className="hidden md:inline">
              {respaldando ? "Respaldando..." : "Respaldar Nube"}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
