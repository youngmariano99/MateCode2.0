import { useSyncContext } from "../providers/SyncProvider";

export function useSync() {
  const {
    sincronizando,
    descargando,
    forzarSincronizacion,
    bajarDesdeSupabase,
  } = useSyncContext();
  return {
    sincronizando,
    descargando,
    forzarSincronizacion,
    bajarDesdeSupabase,
  };
}
