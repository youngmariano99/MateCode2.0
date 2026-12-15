"use client";

import React, { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../../../offline/dexie/db";
import { Icono } from "../../icons";
import { Button } from "../../button";
import { Badge } from "../../badge";
import { useToast } from "../../../hooks/useToast";
import { GestionarRegistroActividadUseCase } from "../../../../application/use-cases/personal/gestionar-registro-actividad.use-case";
import { GestionarProgresionBloqueUseCase } from "../../../../application/use-cases/personal/gestionar-progresion-bloque.use-case";
import { obtenerDiaTareaHoy } from "../../../../domain/entidades/personal.entity";
import { rutinasDelDia } from "../../../../domain/entidades/progresion-entrenamiento.entity";
import {
  categoriaEfectivaRutina,
  CATEGORIAS_RUTINA,
  ETIQUETA_CATEGORIA_RUTINA,
  type CategoriaRutina,
  type PlantillaRutina,
} from "../../../../domain/entidades/rutina.entity";
import type { RegistroActividad } from "../../../../domain/entidades/registro-actividad.entity";
import {
  lunesDeLaSemana,
  sumarDias,
  NOMBRES_DIA,
  formatoDiaCorto,
} from "../calendario-utils";
import {
  COLOR_CATEGORIA_BADGE,
  ModalDetalleRutina,
} from "./modal-detalle-rutina";

const registroUseCase = new GestionarRegistroActividadUseCase();
const progresionUseCase = new GestionarProgresionBloqueUseCase();
const SIN_RUTINAS: PlantillaRutina[] = [];
const SIN_REGISTROS: RegistroActividad[] = [];

const BORDE_POR_CATEGORIA: Record<CategoriaRutina, string> = {
  fuerza: "border-emerald-500/60",
  aerobico: "border-sky-500/60",
  pausa_activa: "border-violet-500/60",
  movilidad: "border-amber-500/60",
};

/**
 * Calendario semanal flexible de Entrenamiento:
 * - Cada día muestra la rutina recomendada (con tipo/color) — clic en el nombre
 *   abre ModalDetalleRutina con todos los ejercicios, reps, kg y niveles.
 * - En cualquier día (tenga o no recomendada) podés elegir y registrar CUALQUIER
 *   rutina que hayas decidido hacer ese día.
 * - Si un día pasado de esta semana quedó sin hacer (ej. hoy es martes y quedó
 *   pendiente la del lunes), aparece un atajo en 1 clic para moverla a cualquier
 *   día restante de esta semana sin tocar las semanas siguientes.
 * - También permite mover la fecha o deshacer una sesión ya registrada.
 */
export const CalendarioEntrenamiento: React.FC = () => {
  const { mostrarToast } = useToast();
  const hoy = obtenerDiaTareaHoy();
  const [ancla, setAncla] = useState(lunesDeLaSemana(hoy));
  const [filtroCategoria, setFiltroCategoria] = useState<
    CategoriaRutina | "todas"
  >("todas");

  const [registrando, setRegistrando] = useState<string | null>(null);
  const [moviendoClave, setMoviendoClave] = useState<string | null>(null);
  const [eligiendoDia, setEligiendoDia] = useState<string | null>(null);
  const [rutinaElegidaLibre, setRutinaElegidaLibre] = useState<string>("");
  const [cambiandoFechaRegId, setCambiandoFechaRegId] = useState<string | null>(
    null
  );
  const [diaMovilManual, setDiaMovilManual] = useState<string | null>(null);
  const [verSemanaCompletaMovil, setVerSemanaCompletaMovil] = useState(false);
  const [detalleModal, setDetalleModal] = useState<{
    plantillaId: string;
    dia: string;
    yaHecha: boolean;
  } | null>(null);

  const diasSemana = useMemo(
    () => Array.from({ length: 7 }, (_, i) => sumarDias(ancla, i)),
    [ancla]
  );
  const fin = diasSemana[6];

  const diaMovilActivo = useMemo(() => {
    if (diaMovilManual && diasSemana.includes(diaMovilManual)) {
      return diaMovilManual;
    }
    if (diasSemana.includes(hoy)) return hoy;
    return diasSemana[0];
  }, [diaMovilManual, diasSemana, hoy]);

  const bloqueActivo = useLiveQuery(
    () =>
      db.bloque_entrenamiento
        .where("estado")
        .equals("activo")
        .and((b) => !b.eliminado)
        .first(),
    []
  );

  const plantillas =
    useLiveQuery(
      () => db.plantilla_rutina.filter((p) => !p.eliminado).toArray(),
      []
    ) ?? SIN_RUTINAS;

  const plantillaPorId = useMemo(
    () => new Map(plantillas.map((p) => [p.id, p])),
    [plantillas]
  );

  const registros =
    useLiveQuery(
      () =>
        db.registro_actividad
          .where("diaTarea")
          .between(ancla, fin, true, true)
          .toArray(),
      [ancla, fin]
    ) ?? SIN_REGISTROS;

  // Detectar rutinas recomendadas en días pasados de ESTA semana que no se hicieron
  const pendientesPasadas = useMemo(() => {
    if (!bloqueActivo) return [];
    const lista: { dia: string; plantillaId: string; nombre: string }[] = [];
    for (const dia of diasSemana) {
      if (dia >= hoy) continue;
      const ruts = rutinasDelDia(bloqueActivo, dia);
      for (const r of ruts) {
        const hecha = registros.some(
          (reg) => reg.plantillaId === r.plantillaId && reg.diaTarea === dia
        );
        if (!hecha) {
          lista.push({
            dia,
            plantillaId: r.plantillaId,
            nombre: plantillaPorId.get(r.plantillaId)?.nombre ?? r.plantillaId,
          });
        }
      }
    }
    return lista;
  }, [bloqueActivo, diasSemana, hoy, registros, plantillaPorId]);

  const diasRestantesSemana = useMemo(
    () => diasSemana.filter((d) => d >= hoy),
    [diasSemana, hoy]
  );

  const etiquetaDiaCorto = (diaISO: string) => {
    const nom = NOMBRES_DIA[new Date(`${diaISO}T00:00:00Z`).getUTCDay()].slice(
      0,
      3
    );
    return diaISO === hoy ? `Hoy (${nom})` : nom;
  };

  const marcarHecha = async (plantillaId: string, dia: string) => {
    const clave = `${plantillaId}_${dia}`;
    setRegistrando(clave);
    const res = await registroUseCase.registrarComoPlanificado(
      plantillaId,
      dia,
      bloqueActivo?.id
    );
    setRegistrando(null);
    if (!res.ok) mostrarToast(res.error!.mensaje, "error");
    else mostrarToast("Sesión registrada.", "exito");
  };

  const marcarNoHecha = async (plantillaId: string, dia: string) => {
    const clave = `no_${plantillaId}_${dia}`;
    setRegistrando(clave);
    const res = await registroUseCase.registrarNoRealizada(
      plantillaId,
      dia,
      bloqueActivo?.id
    );
    setRegistrando(null);
    if (!res.ok) mostrarToast(res.error!.mensaje, "error");
    else mostrarToast("Marcada como no realizada.", "info");
  };

  const registrarLibreEnDia = async (dia: string) => {
    if (!rutinaElegidaLibre) return;
    setRegistrando(`libre_${dia}`);
    const res = await registroUseCase.registrarComoPlanificado(
      rutinaElegidaLibre,
      dia,
      bloqueActivo?.id
    );
    setRegistrando(null);
    if (!res.ok) {
      mostrarToast(res.error!.mensaje, "error");
      return;
    }
    mostrarToast(
      `Registraste "${plantillaPorId.get(rutinaElegidaLibre)?.nombre ?? "rutina"}" el ${formatoDiaCorto(dia)}.`,
      "exito"
    );
    setEligiendoDia(null);
    setRutinaElegidaLibre("");
  };

  const mover = async (plantillaId: string, dia: string, aDia: string) => {
    if (!bloqueActivo || !aDia || aDia === dia) return;
    const res = await progresionUseCase.moverRutina(
      bloqueActivo.id,
      plantillaId,
      dia,
      aDia
    );
    setMoviendoClave(null);
    if (!res.ok) mostrarToast(res.error!.mensaje, "error");
    else
      mostrarToast(
        `Rutina reprogramada del ${formatoDiaCorto(dia)} al ${formatoDiaCorto(aDia)} (solo por esta semana).`,
        "exito"
      );
  };

  const moverYMarcarHoy = async (
    plantillaId: string,
    diaOriginal: string,
    diaDestino: string
  ) => {
    if (bloqueActivo && diaOriginal !== diaDestino) {
      await progresionUseCase.moverRutina(
        bloqueActivo.id,
        plantillaId,
        diaOriginal,
        diaDestino
      );
    }
    await marcarHecha(plantillaId, diaDestino);
  };

  const cambiarFechaRegistro = async (regId: string, nuevoDia: string) => {
    if (!nuevoDia) return;
    const res = await registroUseCase.cambiarFechaRegistro(regId, nuevoDia);
    setCambiandoFechaRegId(null);
    if (res.ok)
      mostrarToast(`Fecha corregida al ${formatoDiaCorto(nuevoDia)}.`, "exito");
    else mostrarToast(res.error?.mensaje ?? "No se pudo cambiar.", "error");
  };

  const deshacerRegistro = async (regId: string) => {
    const res = await registroUseCase.eliminarRegistro(regId);
    if (res.ok) mostrarToast("Registro deshecho.", "info");
    else mostrarToast(res.error?.mensaje ?? "No se pudo deshacer.", "error");
  };

  const pasaFiltro = (plantillaId: string): boolean => {
    if (filtroCategoria === "todas") return true;
    const p = plantillaPorId.get(plantillaId);
    if (!p) return true;
    return categoriaEfectivaRutina(p) === filtroCategoria;
  };

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[#2A2A2E] bg-[#141417] p-4">
      {/* Cabecera: navegación semanal + filtro por tipo */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setAncla(sumarDias(ancla, -7))}
            className="rounded-lg border border-[#2A2A2E] p-1.5 text-zinc-500 hover:text-zinc-300"
          >
            <Icono.ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={() => setAncla(lunesDeLaSemana(hoy))}
            className="rounded-lg border border-[#2A2A2E] px-2.5 py-1.5 text-[10px] font-bold text-zinc-400 uppercase hover:text-zinc-200"
          >
            Esta semana
          </button>
          <button
            onClick={() => setAncla(sumarDias(ancla, 7))}
            className="rounded-lg border border-[#2A2A2E] p-1.5 text-zinc-500 hover:text-zinc-300"
          >
            <Icono.ChevronRight className="h-4 w-4" />
          </button>
          <span className="ml-2 text-xs font-semibold text-zinc-400">
            {formatoDiaCorto(ancla)} — {formatoDiaCorto(fin)}
          </span>
        </div>

        {/* Filtro rápido por tipo de rutina */}
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setFiltroCategoria("todas")}
            className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
              filtroCategoria === "todas"
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                : "border-[#2A2A2E] text-zinc-400"
            }`}
          >
            Todas
          </button>
          {CATEGORIAS_RUTINA.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() =>
                setFiltroCategoria(filtroCategoria === cat ? "todas" : cat)
              }
              className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                filtroCategoria === cat
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                  : "border-[#2A2A2E] text-zinc-400"
              }`}
            >
              {ETIQUETA_CATEGORIA_RUTINA[cat].split(" ")[0]}
            </button>
          ))}
        </div>
      </div>

      {/* Banner de sesiones de días pasados sin hacer (ej. planificaste Lunes y ya es Martes) */}
      {pendientesPasadas.length > 0 && diasRestantesSemana.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
          <span className="font-bold text-amber-300">
            📅 Tenés {pendientesPasadas.length} sesión(es) pendiente(s) de días
            que ya pasaron esta semana — movela a otro día solo por esta semana:
          </span>
          <div className="flex flex-col gap-1.5">
            {pendientesPasadas.map((item) => (
              <div
                key={`${item.plantillaId}_${item.dia}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#0D0D0F]/80 px-2.5 py-1.5"
              >
                <span className="text-zinc-200">
                  <strong>{item.nombre}</strong>{" "}
                  <span className="text-zinc-400">
                    (era el {etiquetaDiaCorto(item.dia)}{" "}
                    {formatoDiaCorto(item.dia)})
                  </span>
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10px] text-zinc-500">Pasar a:</span>
                  {diasRestantesSemana.map((dest) => (
                    <button
                      key={dest}
                      type="button"
                      onClick={() =>
                        void mover(item.plantillaId, item.dia, dest)
                      }
                      className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-500/30"
                    >
                      {etiquetaDiaCorto(dest)}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      void moverYMarcarHoy(item.plantillaId, item.dia, hoy)
                    }
                    className="rounded-md bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-zinc-950 hover:bg-emerald-400"
                  >
                    ✓ La hice hoy
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void marcarNoHecha(item.plantillaId, item.dia)
                    }
                    className="rounded-md border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-300 hover:bg-rose-500/20"
                  >
                    × No la hice
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Selector táctil por día en celular/tablet (< lg) — muestra Hoy directo sin scrollear */}
      <div className="flex flex-col gap-2 lg:hidden">
        <div className="grid grid-cols-7 gap-1">
          {diasSemana.map((dia) => {
            const esHoy = dia === hoy;
            const activo = !verSemanaCompletaMovil && dia === diaMovilActivo;
            const tieneRecomendada =
              bloqueActivo &&
              rutinasDelDia(bloqueActivo, dia).some((r) =>
                pasaFiltro(r.plantillaId)
              );
            const tieneHecha = registros.some(
              (reg) =>
                reg.diaTarea === dia &&
                !reg.noRealizada &&
                pasaFiltro(reg.plantillaId)
            );
            const tieneNoHecha = registros.some(
              (reg) =>
                reg.diaTarea === dia &&
                Boolean(reg.noRealizada) &&
                pasaFiltro(reg.plantillaId)
            );
            const letra = NOMBRES_DIA[
              new Date(`${dia}T00:00:00Z`).getUTCDay()
            ].slice(0, 1);
            const numDia = dia.slice(8, 10);
            return (
              <button
                key={dia}
                type="button"
                onClick={() => {
                  setDiaMovilManual(dia);
                  setVerSemanaCompletaMovil(false);
                }}
                className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl border py-1.5 text-xs font-bold transition-all ${
                  activo
                    ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                    : esHoy
                      ? "border-emerald-500/40 bg-emerald-500/5 text-emerald-400"
                      : "border-[#2A2A2E] bg-[#18181B] text-zinc-400"
                }`}
              >
                <span className="text-[10px] uppercase">{letra}</span>
                <span>{numDia}</span>
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    tieneHecha
                      ? "bg-emerald-400"
                      : tieneNoHecha
                        ? "bg-rose-400"
                        : tieneRecomendada
                          ? "bg-sky-400"
                          : "bg-transparent"
                  }`}
                />
              </button>
            );
          })}
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setVerSemanaCompletaMovil((v) => !v)}
            className="text-[11px] font-semibold text-zinc-400 hover:text-zinc-200"
          >
            {verSemanaCompletaMovil
              ? "Ver solo el día seleccionado"
              : "Ver los 7 días de la semana"}
          </button>
        </div>
      </div>

      {/* Grilla de los 7 días de la semana (en < lg muestra el día elegido o los 7 apilados) */}
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-7">
        {diasSemana.map((dia) => {
          const ocultoEnMovil =
            !verSemanaCompletaMovil && dia !== diaMovilActivo;
          const esHoy = dia === hoy;
          const esPasado = dia < hoy;
          const recomendadas = (
            bloqueActivo ? rutinasDelDia(bloqueActivo, dia) : []
          ).filter((r) => pasaFiltro(r.plantillaId));
          const registrosDelDia = registros
            .filter((reg) => reg.diaTarea === dia)
            .filter((reg) => pasaFiltro(reg.plantillaId));

          // Registros que se hicieron este día pero NO eran la recomendada del día
          const recomendadasIds = new Set(
            recomendadas.map((r) => r.plantillaId)
          );
          const registrosExtra = registrosDelDia.filter(
            (reg) => !recomendadasIds.has(reg.plantillaId)
          );

          return (
            <div
              key={dia}
              className={`${
                ocultoEnMovil ? "hidden lg:flex" : "flex"
              } min-w-0 flex-col justify-between gap-2 rounded-xl border p-3 lg:p-2.5 ${
                esHoy
                  ? "border-emerald-500/40 bg-emerald-500/5"
                  : "border-[#2A2A2E] bg-[#18181B]"
              }`}
            >
              <div className="flex flex-col gap-2">
                {/* Encabezado del día */}
                <div className="flex items-baseline justify-between border-b border-zinc-800/70 pb-1">
                  <span
                    className={`text-[10px] font-bold uppercase ${
                      esHoy ? "text-emerald-400" : "text-zinc-400"
                    }`}
                  >
                    {NOMBRES_DIA[
                      new Date(`${dia}T00:00:00Z`).getUTCDay()
                    ].slice(0, 3)}
                    {esHoy ? " · Hoy" : ""}
                  </span>
                  <span className="text-[10px] text-zinc-500">
                    {formatoDiaCorto(dia)}
                  </span>
                </div>

                {/* Rutinas recomendadas para este día */}
                {recomendadas.map((r) => {
                  const plantilla = plantillaPorId.get(r.plantillaId);
                  const cat = plantilla
                    ? categoriaEfectivaRutina(plantilla)
                    : "fuerza";
                  const regHecho = registrosDelDia.find(
                    (reg) => reg.plantillaId === r.plantillaId
                  );
                  const noRealizada = Boolean(regHecho?.noRealizada);
                  const hecha = Boolean(regHecho && !regHecho.noRealizada);
                  const conRegistro = Boolean(regHecho);
                  const clave = `${r.plantillaId}_${dia}`;
                  const claveNo = `no_${r.plantillaId}_${dia}`;

                  return (
                    <div
                      key={r.plantillaId}
                      className={`flex flex-col gap-1.5 rounded-lg border-l-2 bg-[#0D0D0F] p-2 ${
                        hecha
                          ? "border-emerald-500/70 opacity-75"
                          : noRealizada
                            ? "border-rose-500/60 opacity-75"
                            : BORDE_POR_CATEGORIA[cat]
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setDetalleModal({
                              plantillaId: r.plantillaId,
                              dia,
                              yaHecha: hecha,
                            })
                          }
                          className={`text-left text-xs font-bold hover:text-emerald-400 ${
                            conRegistro
                              ? "text-zinc-400 line-through"
                              : "text-zinc-100"
                          }`}
                          title="Clic para ver ejercicios, reps y niveles"
                        >
                          {plantilla?.nombre || r.plantillaId}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        <Badge color={COLOR_CATEGORIA_BADGE[cat]}>
                          {ETIQUETA_CATEGORIA_RUTINA[cat].split(" ")[0]}
                        </Badge>
                        {!conRegistro && (
                          <span className="text-[9px] font-semibold text-zinc-500">
                            {esPasado ? "Pendiente" : "Recomendada"}
                          </span>
                        )}
                      </div>

                      {!conRegistro ? (
                        <div className="flex flex-col gap-1 pt-0.5">
                          <div className="flex flex-wrap gap-1">
                            <Button
                              variant="outline"
                              onClick={() =>
                                void marcarHecha(r.plantillaId, dia)
                              }
                              cargando={registrando === clave}
                              className="min-h-8 flex-1 px-1.5 py-0.5 text-[10px]"
                            >
                              ✓ Hecha
                            </Button>
                            <button
                              type="button"
                              disabled={registrando === claveNo}
                              onClick={() =>
                                void marcarNoHecha(r.plantillaId, dia)
                              }
                              className="min-h-8 rounded-lg border border-[#2A2A2E] px-1.5 text-[10px] font-bold text-zinc-400 transition-colors hover:border-rose-500/50 hover:text-rose-300 disabled:opacity-50"
                              title="Marcar sesión como no realizada"
                            >
                              No hecha
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setMoviendoClave(
                                  moviendoClave === clave ? null : clave
                                )
                              }
                              className="min-h-8 rounded-lg border border-[#2A2A2E] px-1.5 text-[10px] font-bold text-zinc-400 hover:text-zinc-200"
                              title="Mover solo por esta semana"
                            >
                              Mover
                            </button>
                          </div>

                          {moviendoClave === clave && (
                            <div className="flex flex-col gap-1 rounded-md border border-zinc-800 bg-[#141417] p-1.5">
                              <span className="text-[9px] text-zinc-500">
                                Mover a otro día esta semana:
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {diasSemana
                                  .filter((d) => d !== dia)
                                  .map((dest) => (
                                    <button
                                      key={dest}
                                      type="button"
                                      onClick={() =>
                                        void mover(r.plantillaId, dia, dest)
                                      }
                                      className="rounded border border-[#2A2A2E] px-1.5 py-0.5 text-[9px] font-bold text-zinc-300 hover:border-emerald-500/50 hover:text-emerald-300"
                                    >
                                      {NOMBRES_DIA[
                                        new Date(
                                          `${dest}T00:00:00Z`
                                        ).getUTCDay()
                                      ].slice(0, 3)}
                                    </button>
                                  ))}
                              </div>
                              <input
                                type="date"
                                defaultValue={sumarDias(dia, 1)}
                                onChange={(e) =>
                                  void mover(r.plantillaId, dia, e.target.value)
                                }
                                className="mt-0.5 rounded border border-[#2A2A2E] bg-[#0D0D0F] px-1 py-0.5 text-[10px] text-zinc-200"
                              />
                            </div>
                          )}
                        </div>
                      ) : (
                        regHecho && (
                          <div className="flex items-center justify-between text-[10px] text-zinc-500">
                            {noRealizada ? (
                              <span className="font-semibold text-rose-400">
                                × No hecha
                              </span>
                            ) : (
                              <span className="font-semibold text-emerald-400">
                                ✓ Hecha
                              </span>
                            )}
                            <div className="flex gap-1.5">
                              {noRealizada ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void marcarHecha(r.plantillaId, dia)
                                  }
                                  className="hover:text-emerald-400"
                                >
                                  Hecha
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCambiandoFechaRegId(
                                      cambiandoFechaRegId === regHecho.id
                                        ? null
                                        : regHecho.id
                                    )
                                  }
                                  className="hover:text-sky-400"
                                >
                                  Día
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  void deshacerRegistro(regHecho.id)
                                }
                                className="hover:text-red-400"
                              >
                                Deshacer
                              </button>
                            </div>
                          </div>
                        )
                      )}

                      {regHecho && cambiandoFechaRegId === regHecho.id && (
                        <input
                          type="date"
                          defaultValue={regHecho.diaTarea}
                          onChange={(e) =>
                            void cambiarFechaRegistro(
                              regHecho.id,
                              e.target.value
                            )
                          }
                          className="rounded border border-[#2A2A2E] bg-[#141417] px-1 py-0.5 text-[10px] text-zinc-200"
                        />
                      )}
                    </div>
                  );
                })}

                {/* Rutinas hechas este día que NO eran la recomendada (elección libre del día) */}
                {registrosExtra.map((reg) => {
                  const plantilla = plantillaPorId.get(reg.plantillaId);
                  const cat = plantilla
                    ? categoriaEfectivaRutina(plantilla)
                    : "fuerza";
                  return (
                    <div
                      key={reg.id}
                      className="flex flex-col gap-1 rounded-lg border-l-2 border-emerald-500/70 bg-[#0D0D0F] p-2"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setDetalleModal({
                            plantillaId: reg.plantillaId,
                            dia,
                            yaHecha: true,
                          })
                        }
                        className="text-left text-xs font-bold text-emerald-300 hover:underline"
                      >
                        ✓ {plantilla?.nombre || reg.plantillaId}
                      </button>
                      <div className="flex items-center justify-between text-[10px]">
                        <Badge color={COLOR_CATEGORIA_BADGE[cat]}>
                          {ETIQUETA_CATEGORIA_RUTINA[cat].split(" ")[0]}
                        </Badge>
                        <div className="flex gap-1.5 text-zinc-500">
                          <button
                            type="button"
                            onClick={() =>
                              setCambiandoFechaRegId(
                                cambiandoFechaRegId === reg.id ? null : reg.id
                              )
                            }
                            className="hover:text-sky-400"
                          >
                            Día
                          </button>
                          <button
                            type="button"
                            onClick={() => void deshacerRegistro(reg.id)}
                            className="hover:text-red-400"
                          >
                            ×
                          </button>
                        </div>
                      </div>
                      {cambiandoFechaRegId === reg.id && (
                        <input
                          type="date"
                          defaultValue={reg.diaTarea}
                          onChange={(e) =>
                            void cambiarFechaRegistro(reg.id, e.target.value)
                          }
                          className="rounded border border-[#2A2A2E] bg-[#141417] px-1 py-0.5 text-[10px] text-zinc-200"
                        />
                      )}
                    </div>
                  );
                })}

                {recomendadas.length === 0 && registrosExtra.length === 0 && (
                  <span className="text-[10px] text-zinc-600">
                    Día libre (podés registrar cualquier rutina)
                  </span>
                )}
              </div>

              {/* Botón en cada día: elegir libremente qué rutina hiciste este día */}
              {plantillas.length > 0 && (
                <div className="border-t border-zinc-800/70 pt-1.5">
                  {eligiendoDia === dia ? (
                    <div className="flex flex-col gap-1.5">
                      <select
                        value={rutinaElegidaLibre}
                        onChange={(e) => setRutinaElegidaLibre(e.target.value)}
                        className="w-full rounded border border-[#2A2A2E] bg-[#0D0D0F] px-1.5 py-1 text-[10px] text-zinc-200"
                      >
                        <option value="">Elegí qué rutina hiciste...</option>
                        {plantillas.map((p) => (
                          <option key={p.id} value={p.id}>
                            [
                            {
                              ETIQUETA_CATEGORIA_RUTINA[
                                categoriaEfectivaRutina(p)
                              ].split(" ")[0]
                            }
                            ] {p.nombre}
                          </option>
                        ))}
                      </select>
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          disabled={!rutinaElegidaLibre}
                          cargando={registrando === `libre_${dia}`}
                          onClick={() => void registrarLibreEnDia(dia)}
                          className="flex-1 py-0.5 text-[10px]"
                        >
                          Registrar
                        </Button>
                        <button
                          type="button"
                          onClick={() => {
                            setEligiendoDia(null);
                            setRutinaElegidaLibre("");
                          }}
                          className="px-1.5 text-[10px] text-zinc-500 hover:text-zinc-300"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEligiendoDia(dia);
                        setRutinaElegidaLibre("");
                      }}
                      className="w-full rounded-lg border border-dashed border-zinc-800 py-1 text-[10px] font-semibold text-zinc-400 transition-colors hover:border-emerald-500/40 hover:text-emerald-300"
                    >
                      + Hacer / elegir otra
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Modal de detalle completo al tocar el nombre de cualquier rutina */}
      <ModalDetalleRutina
        plantillaId={detalleModal?.plantillaId ?? null}
        diaContexto={detalleModal?.dia}
        bloqueId={bloqueActivo?.id}
        yaHechaEnDia={detalleModal?.yaHecha}
        onCerrar={() => setDetalleModal(null)}
      />
    </div>
  );
};
