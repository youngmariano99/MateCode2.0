"use client";

import React, { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../../offline/dexie/db";
import { Button } from "../button";
import { Badge } from "../badge";
import { Icono } from "../icons";
import { useToast } from "../../hooks/useToast";
import { useAreaPorObjetivo } from "./calendario-utils";
import { ConstructorEscaleraNiveles } from "./constructor-escalera-niveles";
import { GestionarProgresionNivelesUseCase } from "../../../application/use-cases/personal/gestionar-progresion-niveles.use-case";
import { QueueService } from "../../../offline/services/queue.service";
import {
  calcularCumplimientoSemanalPonderado,
  calcularSemanaAdaptada,
  evaluarTransicionNivel,
  ordenarNiveles,
  type ProgresionNiveles,
} from "../../../domain/entidades/progresion-niveles.entity";
import {
  lunesDeLaSemana,
  obtenerDiaTareaHoy,
  sumarDias,
} from "../../../domain/entidades/personal.entity";
import type { Actividad } from "../../../domain/entidades/actividad.entity";
import type { Entregable } from "../../../domain/entidades/entregable.entity";

const nivUseCase = new GestionarProgresionNivelesUseCase();
const SIN_PROGS: ProgresionNiveles[] = [];
const SIN_ENTREGABLES: Entregable[] = [];
const SIN_ACTIVIDADES: Actividad[] = [];

function diasHastaDomingo(desdeISO: string): number {
  const lunes = lunesDeLaSemana(desdeISO);
  const domingo = sumarDias(lunes, 6);
  const [a1, m1, d1] = desdeISO.split("-").map(Number);
  const [a2, m2, d2] = domingo.split("-").map(Number);
  return Math.max(
    1,
    Math.min(
      7,
      Math.round(
        (Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86_400_000
      ) + 1
    )
  );
}

/**
 * Tablero Semanal de Progresión por Niveles (Estilo Videojuego RPG — Decisión A3):
 * - Muestra cada frente/entregable con su nivel actual, % ponderado real de la
 *   semana (incluyendo parciales) y recomendación multi-%.
 * - Permite elegir el día de inicio de la semana y cuántos días disponibles
 *   tiene (ej. arrancar el miércoles con 5 días), adaptando automáticamente las
 *   tareas y los % proporcionales.
 * - Permite subir, mantener, bajar o activar Semana de Descarga (individual o global).
 */
export const PanelNivelesSemanal: React.FC<{
  onAbrirImportIA?: (entregableId: string) => void;
}> = ({ onAbrirImportIA }) => {
  const { mostrarToast } = useToast();
  const hoy = obtenerDiaTareaHoy();
  const lunesActual = lunesDeLaSemana(hoy);
  const lunesProximo = sumarDias(lunesActual, 7);
  const areaDe = useAreaPorObjetivo();

  const progresiones =
    useLiveQuery(() =>
      db.progresion_niveles
        .where("entidadTipo")
        .equals("entregable")
        .and((p) => p.activo)
        .toArray()
    ) ?? SIN_PROGS;

  const entregables =
    useLiveQuery(() =>
      db.entregable.where("estado").equals("activo").toArray()
    ) ?? SIN_ENTREGABLES;

  const proyectos = useLiveQuery(() => db.proyecto_personal.toArray()) ?? [];

  const actividadesSemana =
    useLiveQuery(
      () =>
        db.actividad
          .where("diaTarea")
          .between(lunesActual, sumarDias(lunesActual, 6), true, true)
          .and((a) => a.tipo !== "backlog")
          .toArray(),
      [lunesActual]
    ) ?? SIN_ACTIVIDADES;

  // Configuración de semana flexible para la activación
  const [diaInicioReal, setDiaInicioReal] = useState<string>(lunesProximo);
  const [diasDisponibles, setDiasDisponibles] = useState<number>(7);
  const [nivelElegidoPorProg, setNivelElegidoPorProg] = useState<
    Record<string, number>
  >({});
  const [activandoId, setActivandoId] = useState<string | null>(null);
  const [descargaGlobalCargando, setDescargaGlobalCargando] = useState(false);

  // Modal de constructor manual
  const [constructorTarget, setConstructorTarget] = useState<{
    entregable: Entregable;
    existente?: ProgresionNiveles;
  } | null>(null);

  // Alta rápida de frente sin fechas obligatorias
  const [creandoRapido, setCreandoRapido] = useState(false);
  const [tituloRapido, setTituloRapido] = useState("");
  const [unidadRapida, setUnidadRapida] = useState("unidades");

  const entregablesMap = useMemo(
    () => new Map(entregables.map((e) => [e.id, e])),
    [entregables]
  );

  const entregablesSinNiveles = useMemo(() => {
    const conProg = new Set(progresiones.map((p) => p.entidadId));
    return entregables.filter((e) => !conProg.has(e.id));
  }, [entregables, progresiones]);

  const resumenGlobalSemana = useMemo(
    () => calcularCumplimientoSemanalPonderado(actividadesSemana),
    [actividadesSemana]
  );

  const aplicarAtajoInicio = (modo: "lunes_prox" | "hoy" | "lunes_actual") => {
    if (modo === "lunes_prox") {
      setDiaInicioReal(lunesProximo);
      setDiasDisponibles(7);
    } else if (modo === "hoy") {
      setDiaInicioReal(hoy);
      setDiasDisponibles(diasHastaDomingo(hoy));
    } else {
      setDiaInicioReal(lunesActual);
      setDiasDisponibles(7);
    }
  };

  const activarUno = async (
    prog: ProgresionNiveles,
    nivelElegido: number,
    porcentajeActual: number,
    forzado: boolean
  ) => {
    setActivandoId(prog.id);
    const res = await nivUseCase.activarSemana({
      progresionId: prog.id,
      nivelElegido,
      diaInicioReal,
      diasDisponibles,
      porcentajeSemanaPrevia: porcentajeActual,
      forzadoSinCumplir: forzado,
    });
    setActivandoId(null);

    if (!res.ok) {
      mostrarToast(res.error?.mensaje ?? "Error al activar semana.", "error");
      return;
    }

    mostrarToast(
      `"${prog.nombre}" activado en Nivel ${nivelElegido} (${res.valor!.actividadesCreadas} días desde ${diaInicioReal}).`,
      "exito"
    );
  };

  const activarDescargaGlobal = async () => {
    setDescargaGlobalCargando(true);
    const res = await nivUseCase.activarDescargaGlobal({
      diaInicioReal,
      diasDisponibles,
    });
    setDescargaGlobalCargando(false);
    if (!res.ok) {
      mostrarToast(res.error?.mensaje ?? "Error en descarga global.", "error");
      return;
    }
    mostrarToast(
      `Semana de Descarga activada en ${res.valor!.totalFrentes} frente(s) (${res.valor!.totalActividades} actividades livianas generadas).`,
      "exito"
    );
  };

  const crearEntregableRapidoYAbrirConstructor = async () => {
    if (!tituloRapido.trim()) {
      mostrarToast("Escribí un nombre para el frente/hábito.", "error");
      return;
    }
    const ahora = Date.now();
    const primerProy = proyectos[0];
    const nuevoEnt: Entregable = {
      id: `ent_${ahora}`,
      proyectoId: primerProy?.id ?? "proy_niveles",
      objetivoId: primerProy?.objetivoId ?? "obj_niveles",
      titulo: tituloRapido.trim(),
      // Fechas abiertas para compatibilidad: el control real lo lleva la escalera de niveles
      diaInicio: hoy,
      diaLimite: "2099-12-31",
      unidad: unidadRapida.trim() || "unidades",
      progresoActual: 0,
      estado: "activo",
      tieneHijos: true,
      bandaAceptable: 70,
      creadoEn: ahora,
      actualizadoEn: ahora,
    };
    await db.entregable.add(nuevoEnt);
    await QueueService.encolar("entregable", "crear", nuevoEnt.id, {
      ...nuevoEnt,
    });
    setTituloRapido("");
    setCreandoRapido(false);
    setConstructorTarget({ entregable: nuevoEnt });
  };

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-emerald-500/30 bg-[#141417] p-4 shadow-xl">
      {/* Cabecera */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2A2A2E] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <Icono.Trophy className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white">
              Progresión por Niveles (Modo Videojuego)
            </h2>
            <p className="text-[11px] text-zinc-400">
              Cumplimiento real esta semana (con parciales):{" "}
              <strong className="text-emerald-400">
                {resumenGlobalSemana.porcentajePonderado}%
              </strong>{" "}
              ({resumenGlobalSemana.completadas100} al 100% ·{" "}
              {resumenGlobalSemana.parciales} parciales ·{" "}
              {resumenGlobalSemana.sinAvance} sin avance).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {progresiones.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={activarDescargaGlobal}
              cargando={descargaGlobalCargando}
              className="border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20"
            >
              🔋 Descarga Global (Todos Nv. 0)
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={() => setCreandoRapido(!creandoRapido)}
          >
            + Nuevo Frente sin fechas
          </Button>
        </div>
      </div>

      {/* Alta rápida sin fechas */}
      {creandoRapido && (
        <div className="flex flex-wrap items-end gap-2 rounded-xl border border-emerald-500/30 bg-[#0E0E10] p-3 text-xs">
          <label className="flex min-w-[180px] flex-1 flex-col gap-1">
            <span className="text-zinc-400">
              Nombre del frente / actividad progresiva
            </span>
            <input
              type="text"
              value={tituloRapido}
              onChange={(e) => setTituloRapido(e.target.value)}
              placeholder="Ej. Contactos en frío, Estudio inglés..."
              className="rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2.5 py-1.5 text-zinc-100"
            />
          </label>
          <label className="flex w-32 flex-col gap-1">
            <span className="text-zinc-400">Unidad</span>
            <input
              type="text"
              value={unidadRapida}
              onChange={(e) => setUnidadRapida(e.target.value)}
              placeholder="contactos"
              className="rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2.5 py-1.5 text-zinc-100"
            />
          </label>
          <Button size="sm" onClick={crearEntregableRapidoYAbrirConstructor}>
            Armar Niveles →
          </Button>
        </div>
      )}

      {/* Barra de Semana Flexible (Elegir cuándo arranca y cuántos días tiene) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2A2A2E] bg-[#0E0E10] p-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-zinc-200">Ventana a activar:</span>
          <button
            type="button"
            onClick={() => aplicarAtajoInicio("lunes_prox")}
            className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${
              diaInicioReal === lunesProximo && diasDisponibles === 7
                ? "bg-emerald-500 text-zinc-950"
                : "border border-[#2A2A2E] text-zinc-400 hover:text-white"
            }`}
          >
            Próx. Lunes (7d)
          </button>
          <button
            type="button"
            onClick={() => aplicarAtajoInicio("hoy")}
            className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${
              diaInicioReal === hoy
                ? "bg-amber-500 text-zinc-950"
                : "border border-[#2A2A2E] text-zinc-400 hover:text-white"
            }`}
          >
            Desde Hoy ({diasHastaDomingo(hoy)}d)
          </button>
          <button
            type="button"
            onClick={() => aplicarAtajoInicio("lunes_actual")}
            className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${
              diaInicioReal === lunesActual && diasDisponibles === 7
                ? "bg-sky-500 text-zinc-950"
                : "border border-[#2A2A2E] text-zinc-400 hover:text-white"
            }`}
          >
            Esta Semana (7d)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            Inicio:
            <input
              type="date"
              value={diaInicioReal}
              onChange={(e) => {
                if (!e.target.value) return;
                setDiaInicioReal(e.target.value);
                setDiasDisponibles(diasHastaDomingo(e.target.value));
              }}
              className="rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2 py-1 text-zinc-100"
            />
          </label>
          <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            Días activos:
            <select
              value={diasDisponibles}
              onChange={(e) => setDiasDisponibles(Number(e.target.value))}
              className="rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2 py-1 text-zinc-100"
            >
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "día" : "días"}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Lista de Frentes con Escalera */}
      {progresiones.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-[#2A2A2E] p-6 text-center text-xs text-zinc-400">
          <p className="font-semibold text-zinc-300">
            Todavía no configuraste ninguna escalera de niveles.
          </p>
          <p className="max-w-md text-zinc-500">
            Elegí un entregable abajo o creá un frente nuevo sin fechas para
            armar Nivel 0 (Descarga), Nivel 1, Nivel 2… y decidir semana a
            semana según tu % real cumplido.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {progresiones.map((prog) => {
            const ent = entregablesMap.get(prog.entidadId);
            const area = areaDe(ent?.objetivoId);
            const actsFrente = actividadesSemana.filter(
              (a) => a.entregableId === prog.entidadId
            );
            const resumenFrente =
              calcularCumplimientoSemanalPonderado(actsFrente);
            const evalTrans = evaluarTransicionNivel(
              prog,
              resumenFrente.porcentajePonderado
            );
            const nivelesOrdenados = ordenarNiveles(prog.niveles);
            const nivelElegido =
              nivelElegidoPorProg[prog.id] ?? evalTrans.nivelRecomendado;
            const defElegido = nivelesOrdenados.find(
              (n) => n.nivel === nivelElegido
            );

            const previewAdaptada = calcularSemanaAdaptada({
              diasSemanaNivel: defElegido?.diasSemana ?? [1, 2, 3, 4, 5],
              diaInicioReal,
              diasDisponibles,
              cantidadPorDia: defElegido?.cantidadPorDia ?? 1,
            });

            const intentandoSubirConAdvertencia =
              nivelElegido > prog.nivelActual &&
              !evalTrans.cumpleCondicionSubir;

            return (
              <div
                key={prog.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[#2A2A2E] bg-[#18181B] p-3.5 text-xs"
              >
                {/* Header de la tarjeta */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: area.color }}
                      />
                      <span className="text-[10px] text-zinc-400">
                        {area.nombre}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-white">
                      {prog.nombre}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Badge color={evalTrans.bandaAlcanzada.color}>
                      {resumenFrente.porcentajePonderado}% ·{" "}
                      {evalTrans.bandaAlcanzada.nombre}
                    </Badge>
                    <button
                      type="button"
                      onClick={() =>
                        ent &&
                        setConstructorTarget({
                          entregable: ent,
                          existente: prog,
                        })
                      }
                      className="rounded-lg border border-[#2A2A2E] p-1 text-zinc-400 hover:text-white"
                      title="Editar niveles y reglas"
                    >
                      <Icono.Configuracion className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Diagnóstico */}
                <div className="flex flex-col gap-1 rounded-lg bg-[#0E0E10] p-2.5 text-[11px]">
                  <div className="flex items-center justify-between text-zinc-400">
                    <span>
                      Nivel actual:{" "}
                      <strong className="text-zinc-100">
                        Nv. {prog.nivelActual}
                      </strong>{" "}
                      (racha: {prog.rachaSemanasNivelActual}/
                      {prog.reglas.semanasParaSubir} sem)
                    </span>
                    <span className="font-mono text-[10px]">
                      Umbrales: ≥{prog.reglas.umbralSubir}% / ≥
                      {prog.reglas.umbralMantener}% / &lt;
                      {prog.reglas.umbralBajar}%
                    </span>
                  </div>
                  <p className="text-zinc-300">
                    {evalTrans.mensajeDiagnostico}
                  </p>
                </div>

                {/* Selector 1-clic de Nivel a activar */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-semibold text-zinc-400">
                    Elegí el nivel para la semana que arranca el {diaInicioReal}
                    :
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {nivelesOrdenados.map((nv) => {
                      const elegido = nivelElegido === nv.nivel;
                      const esRec = evalTrans.nivelRecomendado === nv.nivel;
                      return (
                        <button
                          key={nv.nivel}
                          type="button"
                          onClick={() =>
                            setNivelElegidoPorProg((prev) => ({
                              ...prev,
                              [prog.id]: nv.nivel,
                            }))
                          }
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-all ${
                            elegido
                              ? nv.esDescarga || nv.nivel === 0
                                ? "border-sky-500 bg-sky-500/20 text-sky-300"
                                : "border-emerald-500 bg-emerald-500/20 text-emerald-300"
                              : "border-[#2A2A2E] bg-[#141417] text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          {nv.esDescarga || nv.nivel === 0 ? "🔋 " : ""}
                          Nv. {nv.nivel}
                          {nv.cantidadPorDia ? ` (${nv.cantidadPorDia}/d)` : ""}
                          {esRec ? " ★" : ""}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Advertencia no bloqueante si intenta subir sin cumplir */}
                {intentandoSubirConAdvertencia &&
                  evalTrans.advertenciaAlSubir && (
                    <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-300">
                      ⚠️ {evalTrans.advertenciaAlSubir}
                    </div>
                  )}

                {/* Preview proporcional y botón Activar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-2.5">
                  <div className="text-[11px] text-zinc-400">
                    Generará{" "}
                    <strong className="text-zinc-200">
                      {previewAdaptada.diasActivos.length} día(s)
                    </strong>{" "}
                    · 100% proporcional:{" "}
                    <strong className="text-emerald-400">
                      {previewAdaptada.metaProporcional}{" "}
                      {defElegido?.unidad ?? ent?.unidad ?? ""}
                    </strong>
                  </div>

                  <Button
                    size="sm"
                    cargando={activandoId === prog.id}
                    onClick={() =>
                      activarUno(
                        prog,
                        nivelElegido,
                        resumenFrente.porcentajePonderado,
                        intentandoSubirConAdvertencia
                      )
                    }
                    className={
                      intentandoSubirConAdvertencia
                        ? "bg-amber-500 text-zinc-950 hover:bg-amber-600"
                        : undefined
                    }
                  >
                    {intentandoSubirConAdvertencia
                      ? `Subir igual a Nv. ${nivelElegido}`
                      : `Activar Nv. ${nivelElegido}`}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Entregables existentes que aún no tienen Escalera de Niveles */}
      {entregablesSinNiveles.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-[#2A2A2E] pt-3">
          <span className="text-[11px] font-bold text-zinc-400">
            Convertir entregables existentes a Modo Niveles (1 clic):
          </span>
          <div className="flex flex-wrap gap-1.5">
            {entregablesSinNiveles.map((e) => (
              <div
                key={e.id}
                className="inline-flex items-center gap-1 rounded-lg border border-[#2A2A2E] bg-[#18181B] px-2.5 py-1 text-[11px] text-zinc-300"
              >
                <span>{e.titulo}</span>
                <button
                  type="button"
                  onClick={() => setConstructorTarget({ entregable: e })}
                  className="ml-1 font-bold text-emerald-400 hover:text-emerald-300"
                >
                  + Niveles
                </button>
                {onAbrirImportIA && (
                  <button
                    type="button"
                    onClick={() => onAbrirImportIA(e.id)}
                    className="ml-1 text-sky-400 hover:text-sky-300"
                    title="Generar niveles con IA (JSON)"
                  >
                    IA
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal Constructor Manual */}
      {constructorTarget && (
        <ConstructorEscaleraNiveles
          abierto={true}
          onCerrar={() => setConstructorTarget(null)}
          entidadTipo="entregable"
          entidadId={constructorTarget.entregable.id}
          nombreEntidad={constructorTarget.entregable.titulo}
          unidadDefault={constructorTarget.entregable.unidad}
          existente={constructorTarget.existente}
        />
      )}
    </div>
  );
};
