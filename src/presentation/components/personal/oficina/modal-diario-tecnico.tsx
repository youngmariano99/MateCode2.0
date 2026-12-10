"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  BookMarked,
  CheckCircle2,
  Download,
  FileBarChart2,
  Radio,
  RefreshCw,
  Rss,
  Search,
  Undo2,
  Wrench,
  X,
} from "lucide-react";
import { db } from "../../../../offline/dexie/db";
import {
  EJES_TEMATICOS_RADAR,
  normalizarTextoBusquedaRadar,
  type EjeTematico,
  type RadarCapsula,
  type RadarFuente,
} from "../../../../domain/entidades/radar.entity";
import {
  actualizarTagsCapsula,
  alternarGuardadaEnBanco,
  inicializarFuentesRadarSiVacia,
  marcarCapsulaVista,
  necesitaAutoSyncRadar,
  obtenerUltimaSyncRadar,
  sincronizarRadarDesdeServidor,
} from "../../../../application/servicios/radar-memoria.service";
import { useToast } from "../../../hooks/useToast";
import {
  TarjetaCapsulaRadar,
  tiempoRelativoCorto,
} from "./radar/tarjeta-capsula-radar";
import { PanelFuentesRadar } from "./radar/panel-fuentes-radar";
import { PanelInformesRadar } from "./radar/panel-informes-radar";
import {
  descargarArchivoTexto,
  generarDigestSemanalMarkdown,
} from "../../../../application/servicios/radar-export.service";
import { enviarCapsulaABacklogContenido } from "../../../../application/servicios/radar-contenido-puente.service";

interface ModalDiarioTecnicoProps {
  abierto: boolean;
  onCerrar: () => void;
}

type PestanaRadar = "hoy" | "banco" | "informes" | "fuentes";
type FiltroBancoEstado = "todas" | "guardadas" | "herramientas";
type RangoBancoDias = "7" | "30" | "365" | "todo";

const SIN_CAPSULAS: RadarCapsula[] = [];
const SIN_FUENTES: RadarFuente[] = [];
const MS_POR_DIA = 86_400_000;

/**
 * Radar Técnico y Base de Conocimiento Viva (Fase 3 — PWA Mobile-First):
 * - Carga en 0ms desde Dexie; sincroniza en segundo plano solo si pasaron >12h
 *   o el usuario pulsa Actualizar.
 * - Mobile (<640px): full-screen 100dvh, header sticky, chips con scroll
 *   horizontal y botones táctiles >=44px.
 * - Desktop (>=640px): modal editorial max-w-5xl h-[88dvh].
 */
export const ModalDiarioTecnico: React.FC<ModalDiarioTecnicoProps> = ({
  abierto,
  onCerrar,
}) => {
  const { mostrarToast } = useToast();
  const [pestana, setPestana] = useState<PestanaRadar>("hoy");
  const [sincronizando, setSincronizando] = useState(false);
  const [soloModoAhorro, setSoloModoAhorro] = useState(false);
  const [avisoSync, setAvisoSync] = useState<string | null>(null);
  const [ultimaSyncIso, setUltimaSyncIso] = useState<string | null>(() =>
    obtenerUltimaSyncRadar()
  );
  const [ahoraMs] = useState(() => Date.now());

  // Estado Hoy: incluir baja relevancia + deshacer 5s
  const [mostrarBajaRelevancia, setMostrarBajaRelevancia] = useState(false);
  const [ultimoDeshacer, setUltimoDeshacer] = useState<{
    id: string;
    titulo: string;
  } | null>(null);
  const timerDeshacerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSyncEjecutadoRef = useRef(false);

  // Estado Banco: buscador 0 tokens, filtros y selección para Informes
  const [busquedaBanco, setBusquedaBanco] = useState("");
  const [filtroEstadoBanco, setFiltroEstadoBanco] =
    useState<FiltroBancoEstado>("todas");
  const [filtroEjeBanco, setFiltroEjeBanco] = useState<EjeTematico | "Todos">(
    "Todos"
  );
  const [rangoBanco, setRangoBanco] = useState<RangoBancoDias>("todo");
  const [seleccionInformesIds, setSeleccionInformesIds] = useState<string[]>(
    []
  );

  // Lectura instantánea desde Dexie (0ms)
  const capsulas =
    useLiveQuery(() => db.radar_capsula.toArray(), []) ?? SIN_CAPSULAS;
  const fuentes =
    useLiveQuery(() => db.radar_fuente.toArray(), []) ?? SIN_FUENTES;

  // Bloqueo de scroll del body mientras el modal está abierto
  useEffect(() => {
    if (!abierto) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "unset";
    };
  }, [abierto]);

  const ejecutarSincronizacion = useCallback(
    async (forzarRefresh: boolean, ahorroOverride?: boolean) => {
      setSincronizando(true);
      setAvisoSync(null);
      try {
        const res = await sincronizarRadarDesdeServidor({
          soloModoAhorro: ahorroOverride ?? soloModoAhorro,
          forzarRefresh,
        });
        setUltimaSyncIso(res.sincronizadoEn);
        if (res.aviso) setAvisoSync(res.aviso);
        if (forzarRefresh) {
          if (res.sinNovedades) {
            mostrarToast("Radar al día: sin novedades nuevas.", "info");
          } else {
            const partes: string[] = [];
            if (res.creadas > 0) partes.push(`${res.creadas} nueva(s)`);
            if (res.actualizadas > 0)
              partes.push(`${res.actualizadas} actualizada(s)`);
            mostrarToast(
              `Radar actualizado: ${partes.join(" · ") || "al día"}.`,
              "exito"
            );
          }
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : "No se pudo actualizar el Radar.";
        setAvisoSync(msg);
        if (forzarRefresh) mostrarToast(msg, "error");
      } finally {
        setSincronizando(false);
      }
    },
    [soloModoAhorro, mostrarToast]
  );

  // Al abrir: garantiza seed de fuentes y sincroniza en segundo plano SOLO si >12h
  useEffect(() => {
    if (!abierto) {
      autoSyncEjecutadoRef.current = false;
      return;
    }
    if (autoSyncEjecutadoRef.current) return;
    autoSyncEjecutadoRef.current = true;

    void inicializarFuentesRadarSiVacia().then(() => {
      if (necesitaAutoSyncRadar()) {
        void ejecutarSincronizacion(false);
      }
    });
  }, [abierto, ejecutarSincronizacion]);

  useEffect(() => {
    return () => {
      if (timerDeshacerRef.current) clearTimeout(timerDeshacerRef.current);
    };
  }, []);

  // ============================================================================
  // Derivaciones para Pestaña HOY (Feed de decisión)
  // ============================================================================
  const { pendientesHoy, bajaRelevanciaPendientes, revisadasRecientes } =
    useMemo(() => {
      const hace36h = ahoraMs - 36 * 3600 * 1000;
      const pendientesAlto: RadarCapsula[] = [];
      const pendientesBajo: RadarCapsula[] = [];
      let revisadasHoyCount = 0;

      for (const c of capsulas) {
        if (!c.vista) {
          if (c.relevancia >= 7) pendientesAlto.push(c);
          else pendientesBajo.push(c);
        } else {
          const actMs = Date.parse(c.fechaActualizacion);
          if (!Number.isNaN(actMs) && actMs >= hace36h && c.relevancia >= 7) {
            revisadasHoyCount++;
          }
        }
      }

      const ordenar = (a: RadarCapsula, b: RadarCapsula) => {
        if (b.relevancia !== a.relevancia) return b.relevancia - a.relevancia;
        return b.fechaActualizacion.localeCompare(a.fechaActualizacion);
      };

      pendientesAlto.sort(ordenar);
      pendientesBajo.sort(ordenar);

      return {
        pendientesHoy: pendientesAlto,
        bajaRelevanciaPendientes: pendientesBajo,
        revisadasRecientes: revisadasHoyCount,
      };
    }, [capsulas, ahoraMs]);

  const listaHoyVisible = useMemo(
    () =>
      mostrarBajaRelevancia
        ? [...pendientesHoy, ...bajaRelevanciaPendientes]
        : pendientesHoy,
    [mostrarBajaRelevancia, pendientesHoy, bajaRelevanciaPendientes]
  );

  const totalLoteHoy = pendientesHoy.length + revisadasRecientes;
  const progresoHoyPct =
    totalLoteHoy > 0
      ? Math.min(100, Math.round((revisadasRecientes / totalLoteHoy) * 100))
      : 100;

  // ============================================================================
  // Derivaciones para Pestaña BANCO (Búsqueda 100% local, 0 tokens)
  // ============================================================================
  const capsulasBanco = useMemo(() => {
    const tokens = normalizarTextoBusquedaRadar(busquedaBanco)
      .split(" ")
      .filter((t) => t.length > 0);
    const dias = rangoBanco === "todo" ? null : Number(rangoBanco);
    const corteMs = dias ? ahoraMs - dias * MS_POR_DIA : null;

    const filtradas: { capsula: RadarCapsula; puntaje: number }[] = [];

    for (const c of capsulas) {
      if (filtroEstadoBanco === "guardadas" && !c.guardadaEnBanco) continue;
      if (filtroEstadoBanco === "herramientas" && !c.esHerramienta) continue;
      if (filtroEjeBanco !== "Todos" && c.eje !== filtroEjeBanco) continue;
      if (corteMs !== null) {
        const ms = Date.parse(c.fechaActualizacion);
        if (Number.isNaN(ms) || ms < corteMs) continue;
      }

      if (tokens.length === 0) {
        filtradas.push({ capsula: c, puntaje: c.relevancia });
        continue;
      }

      const pProblema = normalizarTextoBusquedaRadar(c.problemaQueResuelve);
      const pTitulo = normalizarTextoBusquedaRadar(c.titulo);
      const pQueEs = normalizarTextoBusquedaRadar(c.queEs);
      const pAplicacion = normalizarTextoBusquedaRadar(c.aplicacionComercial);
      const pTags = normalizarTextoBusquedaRadar(c.tags.join(" "));
      const pEntidad = normalizarTextoBusquedaRadar(c.entidadClave);
      const todo = `${pProblema} ${pTitulo} ${pQueEs} ${pAplicacion} ${pTags} ${pEntidad}`;

      if (!tokens.every((tk) => todo.includes(tk))) continue;

      let puntaje = c.relevancia;
      for (const tk of tokens) {
        if (pProblema.includes(tk)) puntaje += 4;
        if (pTitulo.includes(tk)) puntaje += 3;
        if (pTags.includes(tk) || pEntidad.includes(tk)) puntaje += 2;
      }
      filtradas.push({ capsula: c, puntaje });
    }

    filtradas.sort((a, b) => {
      if (b.puntaje !== a.puntaje) return b.puntaje - a.puntaje;
      return b.capsula.fechaActualizacion.localeCompare(
        a.capsula.fechaActualizacion
      );
    });

    return filtradas.map((f) => f.capsula);
  }, [
    capsulas,
    busquedaBanco,
    filtroEstadoBanco,
    filtroEjeBanco,
    rangoBanco,
    ahoraMs,
  ]);

  // ============================================================================
  // Handlers de acciones sobre cápsulas
  // ============================================================================
  const handleMarcarVista = async (id: string, vista: boolean) => {
    const target = capsulas.find((c) => c.id === id);
    await marcarCapsulaVista(id, vista);

    if (vista && target) {
      setUltimoDeshacer({ id, titulo: target.titulo });
      if (timerDeshacerRef.current) clearTimeout(timerDeshacerRef.current);
      timerDeshacerRef.current = setTimeout(() => {
        setUltimoDeshacer(null);
      }, 5000);
    }
  };

  const handleDeshacerVista = async () => {
    if (!ultimoDeshacer) return;
    const { id } = ultimoDeshacer;
    setUltimoDeshacer(null);
    if (timerDeshacerRef.current) clearTimeout(timerDeshacerRef.current);
    await marcarCapsulaVista(id, false);
  };

  const handleAlternarGuardar = async (id: string) => {
    const res = await alternarGuardadaEnBanco(id);
    if (res) {
      mostrarToast(
        res.guardadaEnBanco
          ? "Guardada en tu Banco (protegida contra poda)."
          : "Quitada del Banco guardado.",
        "info"
      );
    }
  };

  const handleActualizarTags = async (id: string, tags: string[]) => {
    await actualizarTagsCapsula(id, tags);
  };

  const handleEnviarAIdea = async (capsula: RadarCapsula) => {
    const res = await enviarCapsulaABacklogContenido(capsula.id);
    if (!res.ok) {
      mostrarToast(
        res.error || "No se pudo enviar la cápsula al backlog.",
        "error"
      );
      return;
    }
    if (res.yaEnviada) {
      mostrarToast(
        `Ya está en el backlog de Contenido (${res.pilar} · ${res.persona}).`,
        "info"
      );
      return;
    }
    mostrarToast(
      `Enviada al backlog de Contenido (${res.pilar} · ${res.persona}).`,
      "exito"
    );
  };

  const toggleSeleccionInforme = (id: string) => {
    setSeleccionInformesIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  if (!abierto) return null;

  const tabs: {
    id: PestanaRadar;
    label: string;
    icono: React.ReactNode;
    badge?: number;
  }[] = [
    {
      id: "hoy",
      label: "Hoy",
      icono: <Radio className="h-4 w-4" strokeWidth={1.75} />,
      badge: pendientesHoy.length > 0 ? pendientesHoy.length : undefined,
    },
    {
      id: "banco",
      label: "Banco",
      icono: <BookMarked className="h-4 w-4" strokeWidth={1.75} />,
      badge: capsulas.length > 0 ? capsulas.length : undefined,
    },
    {
      id: "informes",
      label: "Informes",
      icono: <FileBarChart2 className="h-4 w-4" strokeWidth={1.75} />,
      badge:
        seleccionInformesIds.length > 0
          ? seleccionInformesIds.length
          : undefined,
    },
    {
      id: "fuentes",
      label: "Fuentes",
      icono: <Rss className="h-4 w-4" strokeWidth={1.75} />,
      badge: fuentes.filter((f) => f.activa).length || undefined,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-0 backdrop-blur-sm sm:p-4">
      <div className="absolute inset-0" onClick={onCerrar} />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Radar Técnico"
        className="relative z-10 flex h-dvh w-screen flex-col overflow-hidden rounded-none border-0 bg-[#0D0D0F] shadow-2xl sm:h-[88dvh] sm:w-full sm:max-w-5xl sm:rounded-3xl sm:border sm:border-[#2A2A2E]"
      >
        {/* Header sticky editorial */}
        <header className="pt-safe shrink-0 border-b border-[#2A2A2E] bg-[#111113]/95 backdrop-blur-md">
          <div className="flex items-center justify-between gap-2 px-4 py-3 sm:px-6">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Radio
                  className="h-4 w-4 shrink-0 text-emerald-400"
                  strokeWidth={1.75}
                />
                <h2 className="truncate text-base font-bold tracking-tight text-zinc-100 sm:text-lg">
                  Radar Técnico
                </h2>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                {sincronizando
                  ? "Sincronizando fuentes activas..."
                  : ultimaSyncIso
                    ? `Última actualización ${tiempoRelativoCorto(ultimaSyncIso, ahoraMs)}`
                    : "Base local lista · sin sincronizar aún"}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => {
                  const md = generarDigestSemanalMarkdown(capsulas, ahoraMs);
                  const fecha = new Date(ahoraMs).toISOString().slice(0, 10);
                  descargarArchivoTexto(
                    md,
                    `digest-radar-${fecha}.md`,
                    "text/markdown;charset=utf-8"
                  );
                  mostrarToast("Digest Semanal (.md) descargado.", "exito");
                }}
                title="Descargar Digest Semanal (.md, 0 tokens)"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#2A2A2E] bg-[#18181B] px-2.5 text-xs font-semibold text-zinc-300 transition-colors hover:border-sky-500/40 hover:text-sky-300 sm:px-3"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span className="hidden md:inline">Digest Semanal</span>
              </button>

              <button
                type="button"
                onClick={() => setSoloModoAhorro((v) => !v)}
                title="Alternar entre resumen con IA y clasificador local sin tokens"
                className={`inline-flex min-h-10 items-center rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
                  soloModoAhorro
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                    : "border-[#2A2A2E] bg-[#18181B] text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {soloModoAhorro ? "Ahorro" : "IA"}
              </button>

              <button
                type="button"
                disabled={sincronizando}
                onClick={() => void ejecutarSincronizacion(true)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#2A2A2E] bg-[#18181B] px-3 text-xs font-semibold text-zinc-200 transition-colors hover:border-emerald-500/40 hover:text-emerald-300 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${sincronizando ? "animate-spin text-emerald-400" : ""}`}
                  strokeWidth={1.75}
                />
                <span className="hidden sm:inline">Actualizar</span>
              </button>

              <button
                type="button"
                onClick={onCerrar}
                aria-label="Cerrar Radar Técnico"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
              >
                <X className="h-5 w-5" strokeWidth={1.75} />
              </button>
            </div>
          </div>

          {/* 4 Pestañas con scroll horizontal suave en móvil */}
          <div
            role="tablist"
            aria-label="Secciones del Radar"
            className="no-scrollbar flex gap-1 overflow-x-auto px-4 pb-2.5 sm:px-6"
          >
            {tabs.map((tab) => {
              const activa = pestana === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activa}
                  onClick={() => setPestana(tab.id)}
                  className={`inline-flex min-h-11 shrink-0 snap-start items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors sm:min-h-10 ${
                    activa
                      ? "bg-emerald-500 text-zinc-950"
                      : "border border-[#2A2A2E] bg-[#18181B] text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {tab.icono}
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                        activa
                          ? "bg-zinc-950/20 text-zinc-950"
                          : "bg-[#2A2A2E] text-zinc-300"
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </header>

        {/* Aviso discreto de modo/sync si existe */}
        {avisoSync && (
          <div className="flex items-center justify-between gap-2 border-b border-amber-500/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-200 sm:px-6">
            <span>{avisoSync}</span>
            <button
              type="button"
              onClick={() => setAvisoSync(null)}
              className="text-amber-300 hover:text-white"
              aria-label="Ocultar aviso"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        )}

        {/* Contenido scrolleable */}
        <div className="pb-safe min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
          {/* ================= PESTAÑA 1: HOY ================= */}
          {pestana === "hoy" && (
            <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
              {/* Encabezado de progreso finito + barra de 2px */}
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-zinc-300">
                    {pendientesHoy.length} novedades de alto impacto hoy ·{" "}
                    <span className="text-zinc-500">
                      {revisadasRecientes} revisada
                      {revisadasRecientes === 1 ? "" : "s"}
                    </span>
                  </span>

                  {bajaRelevanciaPendientes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMostrarBajaRelevancia((v) => !v)}
                      className="text-[11px] font-medium text-zinc-500 transition-colors hover:text-zinc-300"
                    >
                      {mostrarBajaRelevancia
                        ? "Ocultar baja relevancia"
                        : `Ver ${bajaRelevanciaPendientes.length} de baja relevancia`}
                    </button>
                  )}
                </div>
                <div className="h-0.5 w-full overflow-hidden rounded-full bg-[#222226]">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-300"
                    style={{ width: `${progresoHoyPct}%` }}
                  />
                </div>
              </div>

              {listaHoyVisible.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-[#2A2A2E] bg-[#141417] px-6 py-12 text-center">
                  <CheckCircle2
                    className="h-9 w-9 text-emerald-400"
                    strokeWidth={1.75}
                  />
                  <div className="space-y-1">
                    <p className="text-base font-semibold text-zinc-100">
                      Estás al día. Sin ruido pendiente.
                    </p>
                    <p className="text-xs text-zinc-500">
                      {ultimaSyncIso
                        ? `Última sincronización: ${new Date(ultimaSyncIso).toLocaleString("es-AR")}`
                        : "Tocá Actualizar para recolectar novedades de tus fuentes activas."}
                    </p>
                  </div>
                  <div className="mt-1 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      disabled={sincronizando}
                      onClick={() => void ejecutarSincronizacion(true)}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${sincronizando ? "animate-spin" : ""}`}
                        strokeWidth={2}
                      />
                      Buscar novedades
                    </button>
                    <button
                      type="button"
                      onClick={() => setPestana("banco")}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] px-4 text-xs font-semibold text-zinc-300 hover:border-zinc-600"
                    >
                      Explorar Banco ({capsulas.length})
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3.5">
                  {listaHoyVisible.map((cap) => (
                    <TarjetaCapsulaRadar
                      key={cap.id}
                      capsula={cap}
                      ahoraMs={ahoraMs}
                      modo="hoy"
                      onAlternarGuardar={(id) => void handleAlternarGuardar(id)}
                      onMarcarVista={(id, v) => void handleMarcarVista(id, v)}
                      onEnviarAIdea={(c) => void handleEnviarAIdea(c)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= PESTAÑA 2: BANCO ================= */}
          {pestana === "banco" && (
            <div className="flex flex-col gap-4">
              {/* Buscador local instantáneo (0 tokens) */}
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  value={busquedaBanco}
                  onChange={(e) => setBusquedaBanco(e.target.value)}
                  placeholder="Buscar herramienta o solución (ej: quitar fondo imagen, webservice ARCA, OCR)..."
                  className="min-h-11 w-full rounded-2xl border border-[#2A2A2E] bg-[#141417] py-2.5 pr-9 pl-10 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500/50"
                />
                {busquedaBanco && (
                  <button
                    type="button"
                    onClick={() => setBusquedaBanco("")}
                    aria-label="Limpiar búsqueda"
                    className="absolute top-1/2 right-2.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-200"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                )}
              </div>

              {/* Filtros horizontales táctiles */}
              <div className="flex flex-col gap-2">
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {(
                    [
                      ["todas", "Todas"],
                      ["guardadas", "Guardadas"],
                      ["herramientas", "Solo Herramientas"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setFiltroEstadoBanco(val)}
                      className={`inline-flex min-h-10 shrink-0 snap-start items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                        filtroEstadoBanco === val
                          ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                          : "border-[#2A2A2E] bg-[#141417] text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {val === "herramientas" && (
                        <Wrench className="h-3.5 w-3.5" strokeWidth={1.75} />
                      )}
                      {label}
                    </button>
                  ))}

                  <span className="mx-1 h-4 w-px shrink-0 bg-[#2A2A2E]" />

                  {(
                    [
                      ["7", "Semana"],
                      ["30", "Mes"],
                      ["365", "Año"],
                      ["todo", "Todo"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setRangoBanco(val)}
                      className={`inline-flex min-h-10 shrink-0 snap-start items-center rounded-xl border px-3 text-xs font-semibold transition-colors ${
                        rangoBanco === val
                          ? "border-sky-500/50 bg-sky-500/15 text-sky-300"
                          : "border-[#2A2A2E] bg-[#141417] text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Filtro por Eje */}
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <button
                    type="button"
                    onClick={() => setFiltroEjeBanco("Todos")}
                    className={`min-h-9 shrink-0 snap-start rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                      filtroEjeBanco === "Todos"
                        ? "border-zinc-500 bg-zinc-800 text-zinc-100"
                        : "border-[#2A2A2E] bg-[#141417] text-zinc-500 hover:text-zinc-300"
                    }`}
                  >
                    Todos los ejes
                  </button>
                  {EJES_TEMATICOS_RADAR.map((eje) => (
                    <button
                      key={eje}
                      type="button"
                      onClick={() =>
                        setFiltroEjeBanco(
                          filtroEjeBanco === eje ? "Todos" : eje
                        )
                      }
                      className={`min-h-9 shrink-0 snap-start rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                        filtroEjeBanco === eje
                          ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                          : "border-[#2A2A2E] bg-[#141417] text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {eje}
                    </button>
                  ))}
                </div>
              </div>

              {/* Grilla 2 columnas en desktop, 1 en mobile */}
              {capsulasBanco.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#2A2A2E] bg-[#141417] px-6 py-12 text-center text-xs text-zinc-500">
                  No se encontraron cápsulas en tu banco local con esos filtros.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                  {capsulasBanco.map((cap) => (
                    <TarjetaCapsulaRadar
                      key={cap.id}
                      capsula={cap}
                      ahoraMs={ahoraMs}
                      modo="banco"
                      seleccionada={seleccionInformesIds.includes(cap.id)}
                      onToggleSeleccion={toggleSeleccionInforme}
                      onAlternarGuardar={(id) => void handleAlternarGuardar(id)}
                      onMarcarVista={(id, v) => void handleMarcarVista(id, v)}
                      onEnviarAIdea={(c) => void handleEnviarAIdea(c)}
                      onActualizarTags={(id, tags) =>
                        void handleActualizarTags(id, tags)
                      }
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= PESTAÑA 3: INFORMES (Fase 4) ================= */}
          {pestana === "informes" && (
            <PanelInformesRadar
              todasCapsulas={capsulas}
              seleccionManualIds={seleccionInformesIds}
              onLimpiarSeleccionManual={() => setSeleccionInformesIds([])}
              onIrABanco={() => setPestana("banco")}
              ahoraMs={ahoraMs}
            />
          )}

          {/* ================= PESTAÑA 4: FUENTES ================= */}
          {pestana === "fuentes" && (
            <PanelFuentesRadar fuentes={fuentes} ahoraMs={ahoraMs} />
          )}
        </div>

        {/* Barra flotante de Deshacer (5s) al marcar Listo en Hoy */}
        {ultimoDeshacer && (
          <div className="pb-safe shrink-0 border-t border-[#2A2A2E] bg-[#141417] px-4 py-2.5 sm:px-6">
            <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 text-xs">
              <span className="truncate text-zinc-300">
                Marcada como revisada:{" "}
                <strong className="text-zinc-100">
                  {ultimoDeshacer.titulo}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => void handleDeshacerVista()}
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 font-semibold text-emerald-300 hover:bg-emerald-500/25"
              >
                <Undo2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                Deshacer
              </button>
            </div>
          </div>
        )}

        {/* Barra inferior de selección en Banco para enviar a Informes */}
        {pestana === "banco" &&
          seleccionInformesIds.length > 0 &&
          !ultimoDeshacer && (
            <div className="pb-safe shrink-0 border-t border-[#2A2A2E] bg-[#141417] px-4 py-2.5 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-zinc-200">
                  {seleccionInformesIds.length} cápsula(s) seleccionada(s)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSeleccionInformesIds([])}
                    className="min-h-10 rounded-xl border border-[#2A2A2E] px-3 text-zinc-400 hover:text-zinc-200"
                  >
                    Limpiar
                  </button>
                  <button
                    type="button"
                    onClick={() => setPestana("informes")}
                    className="min-h-10 rounded-xl bg-emerald-500 px-3.5 font-bold text-zinc-950 hover:bg-emerald-400"
                  >
                    Ir a Informes
                  </button>
                </div>
              </div>
            </div>
          )}
      </div>
    </div>
  );
};
