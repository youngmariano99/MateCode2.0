"use client";

import React, { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Briefcase,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FileText,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { db } from "../../../offline/dexie/db";
import {
  diasDesdeFechaISO,
  esInstanciaAvanzada,
  esPostulacionActiva,
  esYaPostulada,
  ESTADOS_POSTULACION,
  MODALIDADES_POSTULACION,
  PLATAFORMAS_POSTULACION,
  ROLES_POSTULACION_SUGERIDOS,
  type EstadoPostulacion,
  type ModalidadPostulacion,
  type PlataformaPostulacion,
  type PostulacionLaboral,
} from "../../../domain/entidades/postulacion-laboral.entity";
import { obtenerDiaTareaHoy } from "../../../domain/entidades/personal.entity";
import { GestionarPostulacionesUseCase } from "../../../application/use-cases/postulaciones/gestionar-postulaciones.use-case";
import { useToast } from "../../hooks/useToast";
import { PageHeader } from "../ui-layout";
import { Button } from "../button";
import { ModalImportarPostulacionesIA } from "./modal-importar-postulaciones-ia";

const useCase = new GestionarPostulacionesUseCase();
const SIN_POSTULACIONES: PostulacionLaboral[] = [];

type FiltroPostulacion =
  "activas" | "ya_postuladas" | "por_postular" | "cerradas" | "todas";

const ESTILO_ESTADO: Record<EstadoPostulacion, string> = {
  Guardada: "border-zinc-600/50 bg-zinc-800/70 text-zinc-300",
  Postulada: "border-sky-500/40 bg-sky-500/10 text-sky-300",
  "En proceso": "border-amber-500/40 bg-amber-500/10 text-amber-300",
  "Prueba técnica": "border-purple-500/40 bg-purple-500/10 text-purple-300",
  Oferta: "border-emerald-500/50 bg-emerald-500/15 text-emerald-300",
  Cerrada: "border-zinc-700/60 bg-zinc-900/70 text-zinc-500",
};

function formatearTiempoTranscurrido(
  fechaIso: string,
  hoyIso: string,
  esGuardada: boolean
): string {
  const dias = diasDesdeFechaISO(fechaIso, hoyIso);
  const prefijo = esGuardada ? "Guardada" : "Postulada";
  if (dias === 0) return `${prefijo} hoy`;
  if (dias === 1) return `${prefijo} ayer`;
  return `${prefijo} hace ${dias}d`;
}

export const VistaPostulaciones: React.FC = () => {
  const { mostrarToast } = useToast();
  const hoy = obtenerDiaTareaHoy();

  const postulaciones =
    useLiveQuery(
      () =>
        db.postulacion_laboral.orderBy("fechaPostulacion").reverse().toArray(),
      []
    ) ?? SIN_POSTULACIONES;

  // --- Filtros claros: ya postulé / estado / rol / búsqueda
  const [filtroPostulacion, setFiltroPostulacion] =
    useState<FiltroPostulacion>("activas");
  const [filtroEstado, setFiltroEstado] = useState<EstadoPostulacion | "Todos">(
    "Todos"
  );
  const [filtroRol, setFiltroRol] = useState<string>("Todos");
  const [busqueda, setBusqueda] = useState("");

  // --- Alta rápida inline (mínima fricción)
  const [empresa, setEmpresa] = useState("");
  const [puesto, setPuesto] = useState("");
  const [rolInput, setRolInput] = useState("");
  const [estadoInicial, setEstadoInicial] =
    useState<EstadoPostulacion>("Postulada");
  const [mostrarMasCampos, setMostrarMasCampos] = useState(false);
  const [urlOferta, setUrlOferta] = useState("");
  const [plataforma, setPlataforma] = useState<PlataformaPostulacion | "">(
    "LinkedIn"
  );
  const [modalidad, setModalidad] = useState<ModalidadPostulacion | "">(
    "Remoto"
  );
  const [cvUsado, setCvUsado] = useState("");
  const [contacto, setContacto] = useState("");
  const [diaSeguimiento, setDiaSeguimiento] = useState("");
  const [proximoPaso, setProximoPaso] = useState("");
  const [remuneracion, setRemuneracion] = useState("");
  const [notas, setNotas] = useState("");
  const [guardandoAlta, setGuardandoAlta] = useState(false);

  // --- Modal IA + edición inline por tarjeta + confirmación de borrado
  const [modalIAAbierto, setModalIAAbierto] = useState(false);
  const [expandidaId, setExpandidaId] = useState<string | null>(null);
  const [confirmandoEliminarId, setConfirmandoEliminarId] = useState<
    string | null
  >(null);

  // --- Edición inline de detalles dentro de tarjeta expandida
  const [editNotas, setEditNotas] = useState("");
  const [editProximoPaso, setEditProximoPaso] = useState("");
  const [editDiaSeguimiento, setEditDiaSeguimiento] = useState("");
  const [editCvUsado, setEditCvUsado] = useState("");
  const [editContacto, setEditContacto] = useState("");
  const [editRemuneracion, setEditRemuneracion] = useState("");
  const [editUrlOferta, setEditUrlOferta] = useState("");
  const [editRol, setEditRol] = useState("");

  // --- KPIs compactos
  const metricas = useMemo(() => {
    let yaPostuladasActivas = 0;
    let porPostular = 0;
    let enAvanzadas = 0;
    let seguimientosHoyOVencidos = 0;
    let estaSemana = 0;

    for (const p of postulaciones) {
      if (p.estado === "Guardada") porPostular++;
      if (esPostulacionActiva(p.estado) && esYaPostulada(p.estado)) {
        yaPostuladasActivas++;
      }
      if (esInstanciaAvanzada(p.estado)) enAvanzadas++;
      if (
        esPostulacionActiva(p.estado) &&
        p.diaSeguimiento &&
        p.diaSeguimiento <= hoy
      ) {
        seguimientosHoyOVencidos++;
      }
      if (
        esYaPostulada(p.estado) &&
        diasDesdeFechaISO(p.fechaPostulacion, hoy) <= 6
      ) {
        estaSemana++;
      }
    }

    return {
      yaPostuladasActivas,
      porPostular,
      enAvanzadas,
      seguimientosHoyOVencidos,
      estaSemana,
    };
  }, [postulaciones, hoy]);

  // --- Conteo por estado y por rol (dinámico desde las postulaciones cargadas)
  const conteosPorEstado = useMemo(() => {
    const mapa: Record<EstadoPostulacion, number> = {
      Guardada: 0,
      Postulada: 0,
      "En proceso": 0,
      "Prueba técnica": 0,
      Oferta: 0,
      Cerrada: 0,
    };
    for (const p of postulaciones) {
      mapa[p.estado] = (mapa[p.estado] ?? 0) + 1;
    }
    return mapa;
  }, [postulaciones]);

  const rolesDisponibles = useMemo(() => {
    const conteo = new Map<string, number>();
    for (const p of postulaciones) {
      const r = p.rol || "Otro";
      conteo.set(r, (conteo.get(r) ?? 0) + 1);
    }
    return Array.from(conteo.entries()).sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
    );
  }, [postulaciones]);

  // --- Listado filtrado
  const listaFiltrada = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return postulaciones
      .filter((p) => {
        if (filtroPostulacion === "activas" && !esPostulacionActiva(p.estado)) {
          return false;
        }
        if (
          filtroPostulacion === "ya_postuladas" &&
          (!esYaPostulada(p.estado) || !esPostulacionActiva(p.estado))
        ) {
          return false;
        }
        if (filtroPostulacion === "por_postular" && p.estado !== "Guardada") {
          return false;
        }
        if (filtroPostulacion === "cerradas" && p.estado !== "Cerrada") {
          return false;
        }
        if (filtroEstado !== "Todos" && p.estado !== filtroEstado) {
          return false;
        }
        if (filtroRol !== "Todos" && (p.rol || "Otro") !== filtroRol) {
          return false;
        }
        if (q) {
          const texto = [
            p.empresa,
            p.puesto,
            p.rol,
            p.cvUsado,
            p.contacto,
            p.proximoPaso,
            p.notas,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!texto.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Primero por fechaPostulacion DESC, luego actualizadoEn DESC
        const cmpFecha = b.fechaPostulacion.localeCompare(a.fechaPostulacion);
        if (cmpFecha !== 0) return cmpFecha;
        return b.actualizadoEn - a.actualizadoEn;
      });
  }, [postulaciones, filtroPostulacion, filtroEstado, filtroRol, busqueda]);

  const limpiarFormularioAlta = () => {
    setEmpresa("");
    setPuesto("");
    setRolInput("");
    setUrlOferta("");
    setCvUsado("");
    setContacto("");
    setDiaSeguimiento("");
    setProximoPaso("");
    setRemuneracion("");
    setNotas("");
    setMostrarMasCampos(false);
  };

  const handleCrear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empresa.trim() || !puesto.trim()) {
      mostrarToast("Completá empresa y puesto para agregar.", "error");
      return;
    }

    setGuardandoAlta(true);
    try {
      const res = await useCase.crear({
        empresa: empresa.trim(),
        puesto: puesto.trim(),
        rol: rolInput.trim() || undefined,
        estado: estadoInicial,
        fechaPostulacion: hoy,
        urlOferta: urlOferta.trim() || undefined,
        plataforma: plataforma || undefined,
        modalidad: modalidad || undefined,
        cvUsado: cvUsado.trim() || undefined,
        contacto: contacto.trim() || undefined,
        diaSeguimiento: diaSeguimiento || undefined,
        proximoPaso: proximoPaso.trim() || undefined,
        remuneracion: remuneracion.trim() || undefined,
        notas: notas.trim() || undefined,
      });

      if (!res.ok) {
        mostrarToast(res.error!.mensaje, "error");
        return;
      }

      mostrarToast(
        `${res.valor!.empresa} agregada (${res.valor!.estado} · ${res.valor!.rol}).`,
        "exito"
      );
      limpiarFormularioAlta();
    } finally {
      setGuardandoAlta(false);
    }
  };

  const handleCambiarEstado = async (
    id: string,
    nuevoEstado: EstadoPostulacion
  ) => {
    const res = await useCase.cambiarEstado(id, nuevoEstado);
    if (!res.ok) {
      mostrarToast(res.error!.mensaje, "error");
      return;
    }
    mostrarToast(`Estado actualizado a "${nuevoEstado}".`, "info");
  };

  const abrirEdicionInline = (p: PostulacionLaboral) => {
    if (expandidaId === p.id) {
      setExpandidaId(null);
      return;
    }
    setExpandidaId(p.id);
    setEditNotas(p.notas ?? "");
    setEditProximoPaso(p.proximoPaso ?? "");
    setEditDiaSeguimiento(p.diaSeguimiento ?? "");
    setEditCvUsado(p.cvUsado ?? "");
    setEditContacto(p.contacto ?? "");
    setEditRemuneracion(p.remuneracion ?? "");
    setEditUrlOferta(p.urlOferta ?? "");
    setEditRol(p.rol ?? "");
  };

  const handleGuardarDetalles = async (id: string) => {
    const res = await useCase.actualizar(id, {
      rol: editRol.trim() || undefined,
      notas: editNotas.trim(),
      proximoPaso: editProximoPaso.trim(),
      diaSeguimiento: editDiaSeguimiento,
      cvUsado: editCvUsado.trim(),
      contacto: editContacto.trim(),
      remuneracion: editRemuneracion.trim(),
      urlOferta: editUrlOferta.trim(),
    });
    if (!res.ok) {
      mostrarToast(res.error!.mensaje, "error");
      return;
    }
    mostrarToast("Cambios guardados.", "exito");
    setExpandidaId(null);
  };

  const handleEliminar = async (id: string) => {
    const res = await useCase.eliminar(id);
    if (!res.ok) {
      mostrarToast(res.error!.mensaje, "error");
      return;
    }
    setConfirmandoEliminarId(null);
    if (expandidaId === id) setExpandidaId(null);
    mostrarToast("Postulación eliminada.", "info");
  };

  const hayFiltrosActivos =
    filtroPostulacion !== "activas" ||
    filtroEstado !== "Todos" ||
    filtroRol !== "Todos" ||
    busqueda.trim().length > 0;

  return (
    <div className="flex flex-col gap-5 pb-8">
      <PageHeader
        titulo="Postulaciones"
        descripcion="Seguimiento simple de avisos, estado de cada proceso y filtros por rol."
        acciones={
          <Button
            variant="outline"
            onClick={() => setModalIAAbierto(true)}
            className="min-h-10"
          >
            <Sparkles className="h-4 w-4 text-emerald-400" strokeWidth={1.75} />
            Importar con IA
          </Button>
        }
      />

      {/* Resumen compacto (4 métricas limpias) */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setFiltroPostulacion("ya_postuladas");
            setFiltroEstado("Todos");
          }}
          className="flex flex-col rounded-xl border border-[#2A2A2E] bg-[#141417] p-3 text-left transition-colors hover:border-sky-500/40"
        >
          <span className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
            Ya postuladas
          </span>
          <span className="mt-1 text-xl font-extrabold text-sky-300">
            {metricas.yaPostuladasActivas}
          </span>
          <span className="text-[11px] text-zinc-500">
            {metricas.estaSemana} esta semana
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setFiltroPostulacion("por_postular");
            setFiltroEstado("Todos");
          }}
          className="flex flex-col rounded-xl border border-[#2A2A2E] bg-[#141417] p-3 text-left transition-colors hover:border-zinc-500/50"
        >
          <span className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
            Por postular
          </span>
          <span className="mt-1 text-xl font-extrabold text-zinc-200">
            {metricas.porPostular}
          </span>
          <span className="text-[11px] text-zinc-500">En estado Guardada</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setFiltroPostulacion("ya_postuladas");
            setFiltroEstado("En proceso");
          }}
          className="flex flex-col rounded-xl border border-[#2A2A2E] bg-[#141417] p-3 text-left transition-colors hover:border-amber-500/40"
        >
          <span className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
            En entrevista / Prueba
          </span>
          <span className="mt-1 text-xl font-extrabold text-amber-300">
            {metricas.enAvanzadas}
          </span>
          <span className="text-[11px] text-zinc-500">
            Proceso, prueba u oferta
          </span>
        </button>

        <div className="flex flex-col rounded-xl border border-[#2A2A2E] bg-[#141417] p-3">
          <span className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
            Seguimientos
          </span>
          <span
            className={`mt-1 text-xl font-extrabold ${
              metricas.seguimientosHoyOVencidos > 0
                ? "text-emerald-400"
                : "text-zinc-300"
            }`}
          >
            {metricas.seguimientosHoyOVencidos}
          </span>
          <span className="text-[11px] text-zinc-500">
            Para hoy o pendientes
          </span>
        </div>
      </div>

      {/* Carga rápida inline (sin modales obligatorios) */}
      <form
        onSubmit={(e) => void handleCrear(e)}
        className="flex flex-col gap-3 rounded-2xl border border-[#2A2A2E] bg-[#18181B] p-4"
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <input
            type="text"
            value={empresa}
            onChange={(e) => setEmpresa(e.target.value)}
            placeholder="Empresa (ej. Mercado Libre)"
            className="min-h-11 rounded-xl border border-[#2A2A2E] bg-[#111113] px-3 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500/60 sm:col-span-3"
          />
          <input
            type="text"
            value={puesto}
            onChange={(e) => setPuesto(e.target.value)}
            placeholder="Puesto (ej. Frontend Next.js Ssr)"
            className="min-h-11 rounded-xl border border-[#2A2A2E] bg-[#111113] px-3 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500/60 sm:col-span-4"
          />
          <input
            type="text"
            list="roles-sugeridos-postulacion"
            value={rolInput}
            onChange={(e) => setRolInput(e.target.value)}
            placeholder="Rol (Auto / Frontend...)"
            className="min-h-11 rounded-xl border border-[#2A2A2E] bg-[#111113] px-3 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500/60 sm:col-span-2"
          />
          <datalist id="roles-sugeridos-postulacion">
            {ROLES_POSTULACION_SUGERIDOS.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>

          <select
            aria-label="Estado inicial"
            value={estadoInicial}
            onChange={(e) =>
              setEstadoInicial(e.target.value as EstadoPostulacion)
            }
            className="min-h-11 rounded-xl border border-[#2A2A2E] bg-[#111113] px-2.5 text-xs font-semibold text-zinc-200 outline-none focus:border-emerald-500/60 sm:col-span-2"
          >
            {ESTADOS_POSTULACION.map((est) => (
              <option key={est} value={est}>
                {est}
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={guardandoAlta || !empresa.trim() || !puesto.trim()}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-bold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-1"
          >
            <Plus className="h-4 w-4 shrink-0" strokeWidth={2} />
            <span className="sm:hidden">Agregar</span>
          </button>
        </div>

        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMostrarMasCampos((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-400 hover:text-zinc-200"
          >
            {mostrarMasCampos ? (
              <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
            {mostrarMasCampos
              ? "Ocultar campos opcionales"
              : "Más campos (link, CV usado, modalidad, notas, seguimiento)"}
          </button>
        </div>

        {mostrarMasCampos && (
          <div className="grid grid-cols-1 gap-2.5 border-t border-[#242428] pt-3 sm:grid-cols-3">
            <input
              type="url"
              value={urlOferta}
              onChange={(e) => setUrlOferta(e.target.value)}
              placeholder="URL de la oferta (https://...)"
              className="min-h-10 rounded-xl border border-[#2A2A2E] bg-[#111113] px-3 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500/60 sm:col-span-2"
            />
            <input
              type="text"
              value={cvUsado}
              onChange={(e) => setCvUsado(e.target.value)}
              placeholder="CV usado (ej. CV Frontend Next.js)"
              className="min-h-10 rounded-xl border border-[#2A2A2E] bg-[#111113] px-3 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500/60"
            />
            <select
              aria-label="Plataforma"
              value={plataforma}
              onChange={(e) =>
                setPlataforma(e.target.value as PlataformaPostulacion | "")
              }
              className="min-h-10 rounded-xl border border-[#2A2A2E] bg-[#111113] px-3 text-xs text-zinc-200 outline-none focus:border-emerald-500/60"
            >
              <option value="">Plataforma (opcional)</option>
              {PLATAFORMAS_POSTULACION.map((pl) => (
                <option key={pl} value={pl}>
                  {pl}
                </option>
              ))}
            </select>
            <select
              aria-label="Modalidad"
              value={modalidad}
              onChange={(e) =>
                setModalidad(e.target.value as ModalidadPostulacion | "")
              }
              className="min-h-10 rounded-xl border border-[#2A2A2E] bg-[#111113] px-3 text-xs text-zinc-200 outline-none focus:border-emerald-500/60"
            >
              <option value="">Modalidad (opcional)</option>
              {MODALIDADES_POSTULACION.map((mod) => (
                <option key={mod} value={mod}>
                  {mod}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={remuneracion}
              onChange={(e) => setRemuneracion(e.target.value)}
              placeholder="Pretensión / banda (opcional)"
              className="min-h-10 rounded-xl border border-[#2A2A2E] bg-[#111113] px-3 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500/60"
            />
            <input
              type="text"
              value={contacto}
              onChange={(e) => setContacto(e.target.value)}
              placeholder="Recruiter / contacto"
              className="min-h-10 rounded-xl border border-[#2A2A2E] bg-[#111113] px-3 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500/60"
            />
            <input
              type="text"
              value={proximoPaso}
              onChange={(e) => setProximoPaso(e.target.value)}
              placeholder="Próximo paso (ej. Follow-up en 5 días)"
              className="min-h-10 rounded-xl border border-[#2A2A2E] bg-[#111113] px-3 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500/60"
            />
            <input
              type="date"
              aria-label="Fecha de seguimiento"
              value={diaSeguimiento}
              onChange={(e) => setDiaSeguimiento(e.target.value)}
              className="min-h-10 rounded-xl border border-[#2A2A2E] bg-[#111113] px-3 text-xs text-zinc-200 outline-none focus:border-emerald-500/60"
            />
            <textarea
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Notas: stack pedido, idioma, feedback o comentarios..."
              rows={2}
              className="rounded-xl border border-[#2A2A2E] bg-[#111113] px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500/60 sm:col-span-3"
            />
          </div>
        )}
      </form>

      {/* Bloque de filtros claros: Postuladas vs Por postular, Estado, Rol y Buscador */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#2A2A2E] bg-[#141417] p-3.5">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          {/* Fila 1: Filtro rápido Ya postulé vs Por postular */}
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                ["activas", "Activas"],
                ["ya_postuladas", "Ya postulé"],
                ["por_postular", "Por postular"],
                ["cerradas", "Cerradas"],
                ["todas", "Todas"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => {
                  setFiltroPostulacion(val);
                  if (val === "por_postular" || val === "cerradas") {
                    setFiltroEstado("Todos");
                  }
                }}
                className={`min-h-9 shrink-0 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  filtroPostulacion === val
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                    : "border-[#2A2A2E] bg-[#18181B] text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Buscador */}
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500"
              strokeWidth={1.75}
            />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar empresa, puesto o CV..."
              className="min-h-9 w-full rounded-xl border border-[#2A2A2E] bg-[#18181B] py-1.5 pr-8 pl-8 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500/50"
            />
            {busqueda && (
              <button
                type="button"
                onClick={() => setBusqueda("")}
                aria-label="Limpiar búsqueda"
                className="absolute top-1/2 right-2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </div>

        {/* Fila 2: Filtro por Estado exacto */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="shrink-0 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
            Estado:
          </span>
          <button
            type="button"
            onClick={() => setFiltroEstado("Todos")}
            className={`min-h-8 shrink-0 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
              filtroEstado === "Todos"
                ? "border-zinc-500 bg-zinc-800 text-zinc-100"
                : "border-[#2A2A2E] bg-[#18181B] text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Todos
          </button>
          {ESTADOS_POSTULACION.map((est) => {
            const cant = conteosPorEstado[est];
            const activo = filtroEstado === est;
            return (
              <button
                key={est}
                type="button"
                onClick={() => {
                  setFiltroEstado(activo ? "Todos" : est);
                  if (!activo && est === "Cerrada") {
                    setFiltroPostulacion("todas");
                  }
                  if (
                    !activo &&
                    est === "Guardada" &&
                    filtroPostulacion === "ya_postuladas"
                  ) {
                    setFiltroPostulacion("activas");
                  }
                }}
                className={`min-h-8 shrink-0 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                  activo
                    ? ESTILO_ESTADO[est]
                    : "border-[#2A2A2E] bg-[#18181B] text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {est} ({cant})
              </button>
            );
          })}
        </div>

        {/* Fila 3: Filtro por Rol */}
        {rolesDisponibles.length > 0 && (
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="shrink-0 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
              Rol:
            </span>
            <button
              type="button"
              onClick={() => setFiltroRol("Todos")}
              className={`min-h-8 shrink-0 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                filtroRol === "Todos"
                  ? "border-zinc-500 bg-zinc-800 text-zinc-100"
                  : "border-[#2A2A2E] bg-[#18181B] text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Todos los roles
            </button>
            {rolesDisponibles.map(([rolNombre, cant]) => {
              const activo = filtroRol === rolNombre;
              return (
                <button
                  key={rolNombre}
                  type="button"
                  onClick={() => setFiltroRol(activo ? "Todos" : rolNombre)}
                  className={`min-h-8 shrink-0 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                    activo
                      ? "border-sky-500/50 bg-sky-500/15 text-sky-300"
                      : "border-[#2A2A2E] bg-[#18181B] text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {rolNombre} ({cant})
                </button>
              );
            })}
          </div>
        )}

        {hayFiltrosActivos && (
          <div className="flex items-center justify-between border-t border-[#222226] pt-2 text-[11px] text-zinc-500">
            <span>
              Mostrando {listaFiltrada.length} de {postulaciones.length}{" "}
              postulación{postulaciones.length === 1 ? "" : "es"}
            </span>
            <button
              type="button"
              onClick={() => {
                setFiltroPostulacion("activas");
                setFiltroEstado("Todos");
                setFiltroRol("Todos");
                setBusqueda("");
              }}
              className="font-semibold text-zinc-300 hover:text-white"
            >
              Limpiar filtros
            </button>
          </div>
        )}
      </div>

      {/* Listado de Postulaciones */}
      {listaFiltrada.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#2A2A2E] bg-[#141417] px-6 py-12 text-center">
          <Briefcase className="h-7 w-7 text-zinc-600" strokeWidth={1.5} />
          <p className="text-sm font-semibold text-zinc-300">
            {postulaciones.length === 0
              ? "Todavía no cargaste ninguna postulación"
              : "No hay postulaciones con esos filtros"}
          </p>
          <p className="max-w-sm text-xs text-zinc-500">
            {postulaciones.length === 0
              ? "Agregá una arriba en 5 segundos o usá «Importar con IA» para pegar avisos de LinkedIn."
              : "Probá cambiar el filtro de estado, rol o limpiar la búsqueda."}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {listaFiltrada.map((p) => {
            const expandida = expandidaId === p.id;
            const seguimientoVencido =
              esPostulacionActiva(p.estado) &&
              Boolean(p.diaSeguimiento && p.diaSeguimiento <= hoy);
            const esGuardada = p.estado === "Guardada";

            return (
              <article
                key={p.id}
                className="flex flex-col gap-3 rounded-2xl border border-[#2A2A2E] bg-[#18181B] p-4 transition-colors hover:border-[#3A3A40]"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  {/* Info principal */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-zinc-100 sm:text-base">
                        {p.empresa}
                      </h3>
                      <span className="rounded-md border border-[#2A2A2E] bg-[#111113] px-2 py-0.5 text-[11px] font-semibold text-zinc-300">
                        {p.rol}
                      </span>
                      {p.modalidad && (
                        <span className="rounded-md border border-[#2A2A2E] bg-[#111113] px-2 py-0.5 text-[11px] text-zinc-400">
                          {p.modalidad}
                        </span>
                      )}
                      {p.plataforma && (
                        <span className="text-[11px] text-zinc-500">
                          {p.plataforma}
                        </span>
                      )}
                    </div>

                    <p className="mt-0.5 text-sm text-zinc-300">{p.puesto}</p>

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" strokeWidth={1.75} />
                        {formatearTiempoTranscurrido(
                          p.fechaPostulacion,
                          hoy,
                          esGuardada
                        )}{" "}
                        ({p.fechaPostulacion})
                      </span>

                      {p.cvUsado && (
                        <span className="inline-flex items-center gap-1 text-zinc-400">
                          <FileText className="h-3 w-3" strokeWidth={1.75} />
                          {p.cvUsado}
                        </span>
                      )}

                      {p.remuneracion && (
                        <span className="text-zinc-400">{p.remuneracion}</span>
                      )}

                      {p.diaSeguimiento && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium ${
                            seguimientoVencido
                              ? "border border-amber-500/40 bg-amber-500/10 text-amber-300"
                              : "text-zinc-400"
                          }`}
                        >
                          <Calendar className="h-3 w-3" strokeWidth={1.75} />
                          Seguimiento: {p.diaSeguimiento}
                        </span>
                      )}
                    </div>

                    {p.proximoPaso && !expandida && (
                      <p className="mt-1.5 text-xs text-zinc-400">
                        <span className="font-semibold text-zinc-300">
                          Próximo paso:
                        </span>{" "}
                        {p.proximoPaso}
                      </p>
                    )}
                  </div>

                  {/* Controles inline (estado en 1 toque + acciones) */}
                  <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                    <select
                      aria-label={`Cambiar estado de ${p.empresa}`}
                      value={p.estado}
                      onChange={(e) =>
                        void handleCambiarEstado(
                          p.id,
                          e.target.value as EstadoPostulacion
                        )
                      }
                      className={`min-h-10 cursor-pointer rounded-xl border px-2.5 text-xs font-semibold outline-none ${ESTILO_ESTADO[p.estado]}`}
                    >
                      {ESTADOS_POSTULACION.map((est) => (
                        <option
                          key={est}
                          value={est}
                          className="bg-[#18181B] text-zinc-100"
                        >
                          {est}
                        </option>
                      ))}
                    </select>

                    {p.urlOferta && (
                      <a
                        href={p.urlOferta}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Abrir oferta"
                        aria-label={`Abrir oferta de ${p.empresa}`}
                        className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-[#2A2A2E] bg-[#111113] text-zinc-300 transition-colors hover:border-zinc-500 hover:text-white"
                      >
                        <ExternalLink className="h-4 w-4" strokeWidth={1.75} />
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => abrirEdicionInline(p)}
                      aria-label={
                        expandida ? "Cerrar detalles" : "Ver o editar detalles"
                      }
                      className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[#2A2A2E] bg-[#111113] px-2.5 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-500 hover:text-white"
                    >
                      <span>{expandida ? "Cerrar" : "Detalles"}</span>
                      {expandida ? (
                        <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                      ) : (
                        <ChevronDown
                          className="h-3.5 w-3.5"
                          strokeWidth={1.75}
                        />
                      )}
                    </button>

                    {confirmandoEliminarId === p.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleEliminar(p.id)}
                          className="min-h-10 rounded-xl bg-red-500/20 px-2.5 text-xs font-bold text-red-300 hover:bg-red-500/30"
                        >
                          Borrar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmandoEliminarId(null)}
                          className="min-h-10 rounded-xl border border-[#2A2A2E] px-2 text-xs text-zinc-400 hover:text-zinc-200"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmandoEliminarId(p.id)}
                        aria-label={`Eliminar postulación en ${p.empresa}`}
                        className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-[#2A2A2E] bg-[#111113] text-zinc-500 transition-colors hover:border-red-500/40 hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Panel inline expandible para editar notas, CV, seguimiento y link */}
                {expandida && (
                  <div className="flex flex-col gap-2.5 border-t border-[#242428] pt-3">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
                        Rol
                        <input
                          type="text"
                          list="roles-sugeridos-postulacion"
                          value={editRol}
                          onChange={(e) => setEditRol(e.target.value)}
                          className="min-h-9 rounded-lg border border-[#2A2A2E] bg-[#111113] px-2.5 text-xs text-zinc-100 outline-none focus:border-emerald-500/60"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
                        CV usado
                        <input
                          type="text"
                          value={editCvUsado}
                          onChange={(e) => setEditCvUsado(e.target.value)}
                          placeholder="Ej. CV Frontend Next.js"
                          className="min-h-9 rounded-lg border border-[#2A2A2E] bg-[#111113] px-2.5 text-xs text-zinc-100 outline-none focus:border-emerald-500/60"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
                        Pretensión / banda
                        <input
                          type="text"
                          value={editRemuneracion}
                          onChange={(e) => setEditRemuneracion(e.target.value)}
                          className="min-h-9 rounded-lg border border-[#2A2A2E] bg-[#111113] px-2.5 text-xs text-zinc-100 outline-none focus:border-emerald-500/60"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
                        Contacto / Recruiter
                        <input
                          type="text"
                          value={editContacto}
                          onChange={(e) => setEditContacto(e.target.value)}
                          className="min-h-9 rounded-lg border border-[#2A2A2E] bg-[#111113] px-2.5 text-xs text-zinc-100 outline-none focus:border-emerald-500/60"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
                        Próximo paso
                        <input
                          type="text"
                          value={editProximoPaso}
                          onChange={(e) => setEditProximoPaso(e.target.value)}
                          className="min-h-9 rounded-lg border border-[#2A2A2E] bg-[#111113] px-2.5 text-xs text-zinc-100 outline-none focus:border-emerald-500/60"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
                        Fecha de seguimiento
                        <input
                          type="date"
                          value={editDiaSeguimiento}
                          onChange={(e) =>
                            setEditDiaSeguimiento(e.target.value)
                          }
                          className="min-h-9 rounded-lg border border-[#2A2A2E] bg-[#111113] px-2.5 text-xs text-zinc-100 outline-none focus:border-emerald-500/60"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] text-zinc-400 sm:col-span-3">
                        URL de la oferta
                        <input
                          type="url"
                          value={editUrlOferta}
                          onChange={(e) => setEditUrlOferta(e.target.value)}
                          placeholder="https://..."
                          className="min-h-9 rounded-lg border border-[#2A2A2E] bg-[#111113] px-2.5 text-xs text-zinc-100 outline-none focus:border-emerald-500/60"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] text-zinc-400 sm:col-span-3">
                        Notas
                        <textarea
                          value={editNotas}
                          onChange={(e) => setEditNotas(e.target.value)}
                          rows={3}
                          placeholder="Stack, preguntas de entrevista, feedback..."
                          className="rounded-lg border border-[#2A2A2E] bg-[#111113] px-2.5 py-2 text-xs text-zinc-100 outline-none focus:border-emerald-500/60"
                        />
                      </label>
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        onClick={() => setExpandidaId(null)}
                        className="min-h-9"
                      >
                        Cancelar
                      </Button>
                      <Button
                        onClick={() => void handleGuardarDetalles(p.id)}
                        className="min-h-9"
                      >
                        <Check className="h-4 w-4" strokeWidth={1.75} />
                        Guardar cambios
                      </Button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <ModalImportarPostulacionesIA
        abierto={modalIAAbierto}
        onClose={() => setModalIAAbierto(false)}
        existentes={postulaciones}
      />
    </div>
  );
};
