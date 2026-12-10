"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useOfflineContext } from "./OfflineProvider";
import { obtenerUltimoPullNube, SyncService } from "../services/sync.service";
import { QueueService } from "../services/queue.service";
import { useToast } from "../../presentation/hooks/useToast";

const INTERVALO_AUTO_PULL_MS = 5 * 60 * 1000; // 5 minutos

interface SyncContextType {
  sincronizando: boolean;
  descargando: boolean;
  forzarSincronizacion: () => Promise<void>;
  bajarDesdeSupabase: (opciones?: { silencioso?: boolean }) => Promise<void>;
}

const SyncContext = createContext<SyncContextType | undefined>(undefined);

export const SyncProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { online } = useOfflineContext();
  const { mostrarToast } = useToast();
  const [sincronizando, setSincronizando] = useState(false);
  const [descargando, setDescargando] = useState(false);
  const descargandoRef = useRef(false);
  const autoPullEjecutadoRef = useRef(false);

  const cantidadPendientes =
    useLiveQuery(async () => {
      const pendientes = await QueueService.obtenerPendientes();
      return pendientes.length;
    }) ?? 0;

  const sincronizarSilencioso = async () => {
    if (sincronizando) return;
    Promise.resolve().then(() => setSincronizando(true));
    try {
      const { fallidos } = await SyncService.sincronizar();
      if (fallidos > 0) {
        mostrarToast(
          `Sincronización parcial: ${fallidos} evento(s) con error, se reintentarán luego.`,
          "error"
        );
      }
    } catch {
      // Silencioso: es sincronización de fondo, no una acción que el usuario disparó.
      // Si sigue fallando, el indicador de "N pendientes" lo deja ver igual.
    } finally {
      Promise.resolve().then(() => setSincronizando(false));
    }
  };

  const forzarSincronizacion = async () => {
    if (sincronizando) return;
    Promise.resolve().then(() => setSincronizando(true));
    try {
      const { fallidos, exitosos } = await SyncService.sincronizar(undefined, {
        forzarReintentos: true,
      });
      if (fallidos > 0) {
        mostrarToast(
          `Sincronización parcial: ${fallidos} evento(s) con error, se reintentarán luego.`,
          "error"
        );
      } else {
        mostrarToast(
          exitosos > 0
            ? `Sincronización completada: ${exitosos} evento(s) guardados en la nube.`
            : "Sincronización completada con éxito.",
          "exito"
        );
      }
    } catch {
      mostrarToast(
        "Error en la sincronización automática. Se reintentará luego.",
        "error"
      );
    } finally {
      Promise.resolve().then(() => setSincronizando(false));
    }
  };

  const bajarDesdeSupabase = useCallback(
    async (opciones?: { silencioso?: boolean }) => {
      if (descargandoRef.current) return;
      if (!online) {
        if (!opciones?.silencioso) {
          mostrarToast(
            "No hay conexión a internet para descargar datos de la nube.",
            "error"
          );
        }
        return;
      }

      descargandoRef.current = true;
      setDescargando(true);
      try {
        if (!opciones?.silencioso) {
          mostrarToast("Descargando datos desde Supabase...", "info");
        }
        const res = await SyncService.bajarDesdeSupabase();
        const totalCambios = res.nuevos + res.actualizados + res.eliminados;
        if (!opciones?.silencioso) {
          if (res.tablasConError.length > 0) {
            mostrarToast(
              `Descarga parcial: ${res.nuevos} nuevos, ${res.actualizados} actualizados (${res.tablasConError.length} tabla(s) con error).`,
              "error"
            );
          } else if (totalCambios === 0) {
            mostrarToast(
              "Tus datos locales ya estaban al día con la nube.",
              "exito"
            );
          } else {
            mostrarToast(
              `Nube sincronizada: ${res.nuevos} nuevos, ${res.actualizados} actualizados${
                res.eliminados > 0 ? `, ${res.eliminados} eliminados` : ""
              }.`,
              "exito"
            );
          }
        }
      } catch (err: unknown) {
        if (!opciones?.silencioso) {
          const message = err instanceof Error ? err.message : String(err);
          mostrarToast(`Error al descargar de Supabase: ${message}`, "error");
        }
      } finally {
        descargandoRef.current = false;
        setDescargando(false);
      }
    },
    [online, mostrarToast]
  );

  // Al reconectar: sincroniza pendientes hacia Supabase
  useEffect(() => {
    if (online) {
      void forzarSincronizacion();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  // Auto-hidratación inteligente al abrir la app online:
  // 1. Si el dispositivo está vacío (ej. celular recién abierto), descarga
  //    automáticamente todos los datos activos de Supabase.
  // 2. Si el dispositivo ya sincronizó antes y pasaron > 5 min desde el último
  //    pull, trae novedades silenciosamente en segundo plano.
  useEffect(() => {
    if (!online || autoPullEjecutadoRef.current) return;
    autoPullEjecutadoRef.current = true;

    void (async () => {
      try {
        const sinDatos = await SyncService.esDispositivoSinDatosUsuario();
        if (sinDatos) {
          await bajarDesdeSupabase({ silencioso: false });
          return;
        }
        const ultimoPull = obtenerUltimoPullNube();
        if (ultimoPull) {
          const ultimoMs = Date.parse(ultimoPull);
          if (
            Number.isNaN(ultimoMs) ||
            Date.now() - ultimoMs >= INTERVALO_AUTO_PULL_MS
          ) {
            await bajarDesdeSupabase({ silencioso: true });
          }
        }
      } catch {
        // Silencioso en auto-chequeo inicial
      }
    })();
  }, [online, bajarDesdeSupabase]);

  // Toda escritura se encola siempre (online u offline, ver QueueService.encolar
  // en los use-cases) — este efecto es lo que efectivamente la sube sin esperar
  // a que el usuario dispare nada: apenas aparece un evento pendiente estando
  // online, se procesa la cola en silencio.
  useEffect(() => {
    if (online && cantidadPendientes > 0 && !sincronizando) {
      void sincronizarSilencioso();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, cantidadPendientes]);

  return (
    <SyncContext.Provider
      value={{
        sincronizando,
        descargando,
        forzarSincronizacion,
        bajarDesdeSupabase,
      }}
    >
      {children}
    </SyncContext.Provider>
  );
};

export const useSyncContext = () => {
  const context = useContext(SyncContext);
  if (!context) {
    throw new Error("useSyncContext debe usarse dentro de un SyncProvider");
  }
  return context;
};
