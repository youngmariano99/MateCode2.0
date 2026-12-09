"use client";

import React, { useState } from "react";
import { Card } from "../card";
import { Button } from "../button";
import { Select } from "../select";
import { CalcularRecorridoUseCase } from "../../../application/use-cases/territorio/calcular-recorrido.use-case";
import {
  GoogleMapsNavegacionStrategy,
  AppleMapsNavegacionStrategy,
  WazeNavegacionStrategy,
} from "../../../application/services/territorio/navegacion.strategy";
import { useToast } from "../../hooks/useToast";

interface ClienteGeocodificado {
  id: string;
  nombre: string;
  latitud?: number;
  longitud?: number;
  direccion?: string;
  visitado?: boolean;
  visitasCount?: number;
  convertido?: boolean;
  rubro?: string;
  prioridad?: "Alta" | "Media" | "Baja";
}

interface PlanificadorDiarioProps {
  clientes: ClienteGeocodificado[];
  onRutaCalculada: (
    puntos: { id: string; nombre: string }[],
    geometria?: [number, number][]
  ) => void;
  onRegistrarVisitaClick: (c: ClienteGeocodificado) => void;
}

export const PlanificadorDiario: React.FC<PlanificadorDiarioProps> = ({
  clientes,
  onRutaCalculada,
  onRegistrarVisitaClick,
}) => {
  const { mostrarToast } = useToast();
  const routeUC = new CalcularRecorridoUseCase();

  const [seleccionados, setSeleccionados] = useState<string[]>([]);
  const [iniciarDesdeGps, setIniciarDesdeGps] = useState(false);
  const [proveedorRuta, setProveedorRuta] = useState<"GraphHopper" | "OSRM">(
    "GraphHopper"
  );
  const [proveedorGps, setProveedorGps] = useState<"Google" | "Apple" | "Waze">(
    "Google"
  );
  const [perfilTransporte, setPerfilTransporte] = useState<"driving" | "foot">(
    "driving"
  );

  // Grouping and visited filters
  const [rubroSeleccionado, setRubroSeleccionado] = useState("Todos");
  const [soloNoVisitados, setSoloNoVisitados] = useState(false);

  const [rutaResultado, setRutaResultado] = useState<{
    puntos: {
      id: string;
      nombre: string;
      latitud: number;
      longitud: number;
      prioridad?: "Alta" | "Media" | "Baja";
    }[];
    distanciaKm: number;
    duracionMin: number;
    proveedor: string;
    geometriaGeoJson?: [number, number][];
  } | null>(null);

  const toggleSeleccion = (id: string) => {
    if (seleccionados.includes(id)) {
      setSeleccionados(seleccionados.filter((s) => s !== id));
    } else {
      setSeleccionados([...seleccionados, id]);
    }
  };

  const handleCalcularRuta = async () => {
    let seleccionadosInfo = clientes
      .filter((c) => seleccionados.includes(c.id) && c.latitud && c.longitud)
      .map((c) => ({
        id: c.id,
        nombre: c.nombre,
        latitud: c.latitud!,
        longitud: c.longitud!,
        prioridad: c.prioridad,
      }));

    if (iniciarDesdeGps) {
      try {
        const position = await new Promise<GeolocationPosition>(
          (resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: true,
              timeout: 5000,
            });
          }
        );
        const gpsPoint = {
          id: "mi_posicion_actual",
          nombre: "Mi Posición Actual",
          latitud: position.coords.latitude,
          longitud: position.coords.longitude,
          prioridad: "Media" as const,
        };
        seleccionadosInfo = [gpsPoint, ...seleccionadosInfo];
      } catch {
        mostrarToast(
          "No se pudo obtener tu ubicación actual. Asegúrate de dar permisos de GPS.",
          "error"
        );
        return;
      }
    }

    if (seleccionadosInfo.length < 2) {
      mostrarToast(
        "Selecciona al menos 2 prospectos para optimizar recorrido.",
        "error"
      );
      return;
    }

    const res = await routeUC.ejecutar(
      seleccionadosInfo,
      proveedorRuta,
      perfilTransporte
    );
    if (res.ok) {
      const val = res.valor;
      setRutaResultado(val);
      onRutaCalculada(
        val.puntos.map((p) => ({ id: p.id, nombre: p.nombre })),
        val.geometriaGeoJson
      );
      mostrarToast(
        `Ruta optimizada con ${val.proveedor}. Total: ${val.distanciaKm} km.`,
        "exito"
      );
    }
  };

  const openNavigation = (lat: number, lng: number, label: string) => {
    const strategies = {
      Google: new GoogleMapsNavegacionStrategy(),
      Apple: new AppleMapsNavegacionStrategy(),
      Waze: new WazeNavegacionStrategy(),
    };
    const url = strategies[proveedorGps].obtenerUrl(lat, lng, label);
    window.open(url, "_blank");
  };

  const exportarARutaGoogleMaps = () => {
    if (!rutaResultado || rutaResultado.puntos.length < 2) return;

    const puntos = rutaResultado.puntos;

    // Build the slash-based route URL: https://www.google.com/maps/dir/lat1,lng1/lat2,lng2/...
    // This forces Google Maps to treat the coordinates as literal GPS pin stops without reverse-geocoding mismatches.
    const coordsPath = puntos
      .map((p) => `${p.latitud},${p.longitud}`)
      .join("/");

    const travelModeFlag = perfilTransporte === "foot" ? "2" : "0";
    const url = `https://www.google.com/maps/dir/${coordsPath}/data=!4m2!4m1!3e${travelModeFlag}`;

    window.open(url, "_blank");
    mostrarToast("Ruta completa exportada a Google Maps con éxito.", "exito");
  };

  const exportarGPX = () => {
    if (!rutaResultado || rutaResultado.puntos.length === 0) return;

    let gpxContent = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="MateCode" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>Recorrido Optimizado MateCode</name>
    <desc>Generado el ${new Date().toLocaleDateString()}</desc>
  </metadata>
  <trk>
    <name>Recorrido Optimizado</name>
    <trkseg>`;

    rutaResultado.puntos.forEach((p, idx) => {
      const escapedName = p.nombre
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      gpxContent += `
      <trkpt lat="${p.latitud}" lon="${p.longitud}">
        <name>Parada ${idx + 1}: ${escapedName}</name>
      </trkpt>`;
    });

    gpxContent += `
    </trkseg>
  </trk>
</gpx>`;

    const blob = new Blob([gpxContent], { type: "application/gpx+xml" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `recorrido_matecode_${Date.now()}.gpx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    mostrarToast(
      "Archivo GPX descargado con éxito. Impórtalo en apps GPS offline (OsmAnd, Maps.me, etc.)",
      "exito"
    );
  };

  const copiarTextoRuta = () => {
    if (!rutaResultado || rutaResultado.puntos.length === 0) return;

    const transportMode = perfilTransporte === "foot" ? "Caminando" : "En Auto";
    let text = `RECORRIDO OPTIMIZADO - MATECODE\n`;
    text += `----------------------------------\n`;
    text += `Modo: ${transportMode}\n`;
    text += `Distancia: ${rutaResultado.distanciaKm} km | ⏱ Duración: ${rutaResultado.duracionMin} min\n\n`;

    rutaResultado.puntos.forEach((p, idx) => {
      // Find full details to get the actual address
      const prospectInfo = clientes.find((c) => c.id === p.id);
      const addressStr =
        prospectInfo?.direccion ||
        `Lat: ${p.latitud.toFixed(5)}, Lng: ${p.longitud.toFixed(5)}`;
      const rubroStr =
        p.id === "mi_posicion_actual"
          ? ""
          : ` (${prospectInfo?.rubro || "General"})`;

      let priorityIndicator = "";
      if (p.id !== "mi_posicion_actual") {
        const priority = p.prioridad || "Media";
        const emoji = priority === "Alta" ? "" : priority === "Baja" ? "" : "";
        priorityIndicator = `[${emoji} ${priority}] `;
      } else {
        priorityIndicator = `[Inicio] `;
      }

      text += `${idx + 1}. ${priorityIndicator}${p.nombre}${rubroStr}\n`;
      text += `   Dirección: ${addressStr}\n\n`;
    });

    text += `Generado automáticamente por MateCode.`;

    navigator.clipboard
      .writeText(text)
      .then(() => {
        mostrarToast("Ruta copiada al portapapeles con éxito.", "exito");
      })
      .catch(() => {
        mostrarToast("Error al copiar al portapapeles.", "error");
      });
  };

  // Get distinct rubros from list
  const rubrosExistentes = Array.from(
    new Set(clientes.map((c) => c.rubro || "General").filter(Boolean))
  );

  // Filter checklist array
  const clientesChecklist = clientes.filter((c) => {
    if (
      rubroSeleccionado !== "Todos" &&
      (c.rubro || "General") !== rubroSeleccionado
    ) {
      return false;
    }
    if (soloNoVisitados && c.visitado) {
      return false;
    }
    return true;
  });

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Card>
        <div className="mb-3 border-b border-[#2A2A2E] pb-3">
          <h4 className="font-mono text-xs font-bold tracking-wider text-zinc-100 uppercase">
            Planificador: Paradas y Prospectos
          </h4>
          <p className="font-mono text-[10px] text-zinc-500">
            Selecciona los potenciales clientes a visitar en calle
          </p>
        </div>

        {/* Group and visited checklist filters */}
        <div className="mb-4 grid grid-cols-1 gap-3 border-b border-[#2A2A2E]/50 pb-3 sm:grid-cols-2">
          <Select
            label="Filtrar por Rubro"
            options={[
              { value: "Todos", label: "Todos los Rubros" },
              ...rubrosExistentes.map((r) => ({ value: r, label: r })),
            ]}
            value={rubroSeleccionado}
            onChange={(val) => setRubroSeleccionado(val)}
          />
          <div className="flex items-center gap-2 pt-5">
            <input
              type="checkbox"
              id="chkSoloNoVisitados"
              checked={soloNoVisitados}
              onChange={(e) => setSoloNoVisitados(e.target.checked)}
              className="cursor-pointer rounded border-[#2A2A2E] bg-zinc-950 text-emerald-500 focus:ring-emerald-500"
            />
            <label
              htmlFor="chkSoloNoVisitados"
              className="cursor-pointer font-mono text-[10px] font-bold text-zinc-300 select-none"
            >
              No Visitados Aún
            </label>
          </div>
        </div>

        <div className="mb-4 flex max-h-[220px] flex-col gap-2 overflow-y-auto pr-1">
          {clientesChecklist.map((c) => (
            <label
              key={c.id}
              className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#2A2A2E] bg-zinc-950 p-2.5 font-mono text-xs text-zinc-300 transition-all select-none hover:border-zinc-800"
            >
              <input
                type="checkbox"
                checked={seleccionados.includes(c.id)}
                onChange={() => toggleSeleccion(c.id)}
                className="cursor-pointer rounded border-[#2A2A2E] bg-zinc-950 text-emerald-500 focus:ring-emerald-500"
              />
              <div className="flex flex-col gap-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-zinc-100">{c.nombre}</span>
                  <span
                    className={`py-0.2 rounded px-1.5 text-[8px] font-bold uppercase ${
                      c.prioridad === "Alta"
                        ? "border border-red-500/20 bg-red-500/10 text-red-400"
                        : c.prioridad === "Baja"
                          ? "border border-zinc-800 bg-zinc-900 text-zinc-500"
                          : "border border-amber-500/20 bg-amber-500/10 text-amber-400"
                    }`}
                  >
                    {c.prioridad || "Media"}
                  </span>
                  <span className="py-0.2 rounded border border-zinc-800 bg-zinc-900 px-1 font-mono text-[8px] font-bold text-zinc-400 uppercase">
                    {c.rubro || "General"}
                  </span>
                  {c.convertido && (
                    <span className="rounded bg-gray-500/10 px-1 py-0.5 text-[8px] font-bold text-zinc-400 uppercase">
                      Convertido
                    </span>
                  )}
                  {!c.convertido && c.visitado && (
                    <span className="rounded bg-amber-500/10 px-1 py-0.5 text-[8px] font-bold text-amber-400 uppercase">
                      Visitado ({c.visitasCount || 1})
                    </span>
                  )}
                </div>
                {c.latitud && c.longitud ? (
                  <span className="text-[9px] text-emerald-400">
                    Geolocalizado
                  </span>
                ) : (
                  <span className="text-[9px] text-red-400">
                    Sin coordenadas
                  </span>
                )}
              </div>
            </label>
          ))}
          {clientesChecklist.length === 0 && (
            <span className="py-6 text-center font-mono text-xs text-zinc-500 italic">
              Ningún prospecto geolocalizado coincide con los filtros de la
              lista.
            </span>
          )}
        </div>

        {/* Transportation Routing Profile Selector */}
        <div className="mb-4 border-t border-[#2A2A2E]/50 pt-3">
          <Select
            label="Modo de Desplazamiento"
            options={[
              {
                value: "driving",
                label: "En Auto (Respeta sentidos de calles)",
              },
              { value: "foot", label: "Caminando (Ignora sentidos de calles)" },
            ]}
            value={perfilTransporte}
            onChange={(val) => setPerfilTransporte(val as "driving" | "foot")}
          />
        </div>

        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            label="Motor de cálculo"
            options={[
              { value: "GraphHopper", label: "GraphHopper API" },
              { value: "OSRM", label: "OSRM Server" },
            ]}
            value={proveedorRuta}
            onChange={(val) => setProveedorRuta(val as "GraphHopper" | "OSRM")}
          />
          <Select
            label="Aplicación GPS"
            options={[
              { value: "Google", label: "Google Maps" },
              { value: "Apple", label: "Apple Maps" },
              { value: "Waze", label: "Waze app" },
            ]}
            value={proveedorGps}
            onChange={(val) =>
              setProveedorGps(val as "Google" | "Apple" | "Waze")
            }
          />
        </div>

        <div className="mb-4 flex items-center gap-2 rounded-xl border border-[#2A2A2E] bg-[#18181B] p-3">
          <input
            type="checkbox"
            id="chkGpsStart"
            checked={iniciarDesdeGps}
            onChange={(e) => setIniciarDesdeGps(e.target.checked)}
            className="cursor-pointer rounded border-[#2A2A2E] bg-zinc-950 text-emerald-500 focus:ring-emerald-500"
          />
          <label
            htmlFor="chkGpsStart"
            className="cursor-pointer font-mono text-[11px] leading-normal font-bold text-zinc-300 select-none"
          >
            Iniciar recorrido desde mi ubicación actual
          </label>
        </div>

        <Button onClick={handleCalcularRuta} className="w-full">
          Calcular Recorrido Óptimo
        </Button>
      </Card>

      <Card>
        <div className="mb-3 border-b border-[#2A2A2E] pb-3">
          <h4 className="font-mono text-xs font-bold tracking-wider text-zinc-100 uppercase">
            Recorrido Optimizado
          </h4>
          {rutaResultado ? (
            <div className="flex flex-col gap-2">
              <p className="font-mono text-[10px] text-emerald-400">
                Distancia: {rutaResultado.distanciaKm} km • Duración:{" "}
                {rutaResultado.duracionMin} min ({rutaResultado.proveedor})
              </p>
              <div className="mt-1 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={exportarARutaGoogleMaps}
                  className="flex items-center gap-1 rounded-lg border border-emerald-500/20 bg-emerald-600/10 px-2 py-1.5 font-mono text-[10px] font-bold text-emerald-400 transition-all hover:bg-emerald-600 hover:text-black"
                >
                  Google Maps
                </button>
                <button
                  type="button"
                  onClick={exportarGPX}
                  className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 font-mono text-[10px] font-bold text-zinc-300 transition-all hover:bg-zinc-800"
                >
                  Descargar GPX
                </button>
                <button
                  type="button"
                  onClick={copiarTextoRuta}
                  className="flex items-center gap-1 rounded-lg border border-purple-500/20 bg-purple-600/10 px-2 py-1.5 font-mono text-[10px] font-bold text-purple-400 transition-all hover:bg-purple-600 hover:text-black"
                >
                  Copiar Texto (WSP)
                </button>
              </div>
            </div>
          ) : (
            <p className="font-mono text-[10px] text-zinc-500">
              Calcula un recorrido para visualizar las paradas
            </p>
          )}
        </div>

        <div className="flex max-h-[300px] flex-col gap-2.5 overflow-y-auto pr-1">
          {!rutaResultado ? (
            <span className="py-10 text-center font-mono text-xs text-zinc-500 italic">
              Completa el cálculo de ruta en la columna izquierda.
            </span>
          ) : (
            rutaResultado.puntos.map((p, idx) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2A2A2E] bg-zinc-950 p-3 font-mono text-xs transition-all hover:border-zinc-800"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-zinc-100">
                      Parada #{idx + 1}: {p.nombre}
                    </span>
                    {p.prioridad && (
                      <span
                        className={`py-0.2 rounded px-1.5 text-[8px] font-bold uppercase ${
                          p.prioridad === "Alta"
                            ? "border border-red-500/20 bg-red-500/10 text-red-400"
                            : p.prioridad === "Baja"
                              ? "border border-zinc-800 bg-zinc-900 text-zinc-500"
                              : "border border-amber-500/20 bg-amber-500/10 text-amber-400"
                        }`}
                      >
                        {p.prioridad}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-zinc-500">
                    Lat: {p.latitud.toFixed(5)} • Lng: {p.longitud.toFixed(5)}
                  </span>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {p.id !== "mi_posicion_actual" && (
                    <button
                      type="button"
                      onClick={() => onRegistrarVisitaClick(p)}
                      className="min-h-9 rounded-lg border border-emerald-500/30 bg-emerald-600/10 px-3 py-1.5 text-xs font-bold text-emerald-400 transition-all hover:bg-emerald-600 hover:text-black"
                    >
                      Registrar Visita
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      openNavigation(p.latitud, p.longitud, p.nombre)
                    }
                    className="min-h-9 rounded-lg border border-[#2A2A2E] bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-300 transition-all hover:bg-zinc-800"
                  >
                    Navegar ↗
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
};
