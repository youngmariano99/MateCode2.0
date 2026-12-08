"use client";

import React, { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../../../offline/dexie/db";
import { Button } from "../../button";
import { Badge } from "../../badge";
import { Icono } from "../../icons";
import { useToast } from "../../../hooks/useToast";
import { ConstructorEscaleraNiveles } from "../constructor-escalera-niveles";
import { GestionarProgresionNivelesUseCase } from "../../../../application/use-cases/personal/gestionar-progresion-niveles.use-case";
import {
  calcularCumplimientoEntrenamientoSemanal,
  evaluarTransicionNivel,
  ordenarNiveles,
  type ProgresionNiveles,
} from "../../../../domain/entidades/progresion-niveles.entity";
import {
  lunesDeLaSemana,
  obtenerDiaTareaHoy,
  sumarDias,
} from "../../../../domain/entidades/personal.entity";
import {
  categoriaEfectivaRutina,
  CATEGORIAS_RUTINA,
  ETIQUETA_CATEGORIA_RUTINA,
  type CategoriaRutina,
  type EstructuraSeries,
  type PlantillaRutina,
} from "../../../../domain/entidades/rutina.entity";
import {
  COLOR_CATEGORIA_BADGE,
  ModalDetalleRutina,
} from "./modal-detalle-rutina";

const nivUseCase = new GestionarProgresionNivelesUseCase();
const SIN_EJERCICIOS: never[] = [];
const SIN_PROGS: ProgresionNiveles[] = [];
const SIN_REGISTROS: never[] = [];

/**
 * Panel de Doble Nivel para Entrenamiento:
 * 1) Nivel de Bloque (frecuencia / cantidad de rutinas semanales + parámetros
 *    configurables de evaluación para decidir si subir/mantener/bajar/descarga).
 * 2) Niveles individuales por Rutina (ej. Piernas Nv. 0, 1, 2, 3...) que luego
 *    se pueden cambiar en vivo al momento de entrenar en EjecucionSesion.
 */
export const PanelNivelesEntrenamiento: React.FC = () => {
  const { mostrarToast } = useToast();
  const hoy = obtenerDiaTareaHoy();
  const lunesActual = lunesDeLaSemana(hoy);
  const domingoActual = sumarDias(lunesActual, 6);

  const bloqueActivo = useLiveQuery(() =>
    db.bloque_entrenamiento
      .where("estado")
      .equals("activo")
      .and((b) => !b.eliminado)
      .first()
  );

  const plantillas = (
    useLiveQuery(() => db.plantilla_rutina.toArray()) ?? []
  ).filter((p) => !p.eliminado);

  const ejercicios =
    useLiveQuery(() => db.catalogo_ejercicio.toArray()) ?? SIN_EJERCICIOS;
  const nombreEjercicioMap = useMemo(
    () => new Map(ejercicios.map((e) => [e.id, e.nombre])),
    [ejercicios]
  );

  const progresionesEntrenamiento =
    useLiveQuery(() =>
      db.progresion_niveles
        .filter(
          (p) =>
            p.activo &&
            (p.entidadTipo === "rutina" ||
              p.entidadTipo === "bloque_entrenamiento")
        )
        .toArray()
    ) ?? SIN_PROGS;

  const registrosSemana =
    useLiveQuery(
      () =>
        db.registro_actividad
          .where("diaTarea")
          .between(lunesActual, domingoActual, true, true)
          .toArray(),
      [lunesActual, domingoActual]
    ) ?? SIN_REGISTROS;

  const [editandoBloque, setEditandoBloque] = useState(false);
  const [editandoRutina, setEditandoRutina] = useState<{
    plantilla: PlantillaRutina;
    existente?: ProgresionNiveles;
  } | null>(null);
  const [nivelElegidoBloque, setNivelElegidoBloque] = useState<number | null>(
    null
  );
  const [activando, setActivando] = useState<string | null>(null);
  const [filtroTipoRutina, setFiltroTipoRutina] = useState<
    CategoriaRutina | "todas"
  >("todas");
  const [rutinaDetalleId, setRutinaDetalleId] = useState<string | null>(null);

  const progBloque = bloqueActivo
    ? progresionesEntrenamiento.find(
        (p) =>
          p.entidadTipo === "bloque_entrenamiento" &&
          p.entidadId === bloqueActivo.id
      )
    : undefined;

  const progPorRutinaId = useMemo(() => {
    const map = new Map<string, ProgresionNiveles>();
    for (const p of progresionesEntrenamiento) {
      if (p.entidadTipo === "rutina") map.set(p.entidadId, p);
    }
    return map;
  }, [progresionesEntrenamiento]);

  // Calcular % semanal del bloque según parámetros elegidos
  const sesionesPlanificadasBloque = useMemo(() => {
    if (!bloqueActivo) return 0;
    return bloqueActivo.rutinasProgramadas.reduce(
      (acc, rp) => acc + rp.diasSemana.length,
      0
    );
  }, [bloqueActivo]);

  const cumplimientoBloque = useMemo(() => {
    return calcularCumplimientoEntrenamientoSemanal({
      sesionesPlanificadas: sesionesPlanificadasBloque,
      registrosSemana,
      parametros: progBloque?.reglas.parametrosEvaluacion ?? [
        "sesiones_completadas",
        "series_efectivas",
      ],
    });
  }, [sesionesPlanificadasBloque, registrosSemana, progBloque]);

  const evalBloque = progBloque
    ? evaluarTransicionNivel(progBloque, cumplimientoBloque.porcentajeFinal)
    : undefined;

  const nivelSeleccionadoBloque =
    nivelElegidoBloque ??
    evalBloque?.nivelRecomendado ??
    progBloque?.nivelActual ??
    1;

  const activarNivelBloque = async () => {
    if (!progBloque || !evalBloque) return;
    setActivando(progBloque.id);
    const forzado =
      nivelSeleccionadoBloque > progBloque.nivelActual &&
      !evalBloque.cumpleCondicionSubir;
    const res = await nivUseCase.activarSemana({
      progresionId: progBloque.id,
      nivelElegido: nivelSeleccionadoBloque,
      diaInicioReal: sumarDias(lunesActual, 7),
      porcentajeSemanaPrevia: cumplimientoBloque.porcentajeFinal,
      forzadoSinCumplir: forzado,
    });
    setActivando(null);
    if (!res.ok) {
      mostrarToast(
        res.error?.mensaje ?? "Error al actualizar bloque.",
        "error"
      );
      return;
    }
    mostrarToast(
      `Bloque actualizado a Nivel ${nivelSeleccionadoBloque}.`,
      "exito"
    );
  };

  const cambiarNivelRutinaRapido = async (
    prog: ProgresionNiveles,
    nuevoNivel: number
  ) => {
    setActivando(prog.id);
    const res = await nivUseCase.activarSemana({
      progresionId: prog.id,
      nivelElegido: nuevoNivel,
      diaInicioReal: hoy,
    });
    setActivando(null);
    if (res.ok) {
      mostrarToast(`"${prog.nombre}" pasó a Nivel ${nuevoNivel}.`, "exito");
    } else {
      mostrarToast(
        res.error?.mensaje ?? "No se pudo cambiar de nivel.",
        "error"
      );
    }
  };

  const ejerciciosBaseDe = (plantilla: PlantillaRutina) => {
    if (plantilla.tipoEstructura !== "series") return [];
    const est = plantilla.estructura as EstructuraSeries;
    return est.bloques.map((b) => ({
      ejercicioId: b.ejercicioId,
      nombre: nombreEjercicioMap.get(b.ejercicioId) ?? b.ejercicioId,
      series: b.sets.length,
      reps: b.sets[0]?.reps,
      pesoKg: b.sets[0]?.pesoKg,
      nivel: b.nivel,
      tiempoSeg: b.sets[0]?.tiempoSeg,
    }));
  };

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-emerald-500/30 bg-[#141417] p-4 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2A2E] pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
            <Icono.Trophy className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white">
              Niveles de Entrenamiento (Bloque + Por Rutina)
            </h2>
            <p className="text-[11px] text-zinc-400">
              Subí, mantené, bajá o activá descarga según tu % real. El día que
              entrenás también podés cambiar el nivel de la rutina en vivo.
            </p>
          </div>
        </div>

        <Badge color="emerald">
          Semana: {cumplimientoBloque.porcentajeFinal}% (
          {registrosSemana.length}/{sesionesPlanificadasBloque} sesiones)
        </Badge>
      </div>

      {/* 1. Nivel del Bloque Activo */}
      {bloqueActivo && (
        <div className="flex flex-col gap-2.5 rounded-xl border border-[#2A2A2E] bg-[#18181B] p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[10px] font-bold tracking-wider text-amber-400 uppercase">
                Nivel del Bloque Activo
              </span>
              <h3 className="text-sm font-bold text-zinc-100">
                {bloqueActivo.nombre}
              </h3>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setEditandoBloque(true)}
            >
              {progBloque
                ? "Editar Niveles de Bloque"
                : "+ Configurar Niveles del Bloque"}
            </Button>
          </div>

          {progBloque && evalBloque ? (
            <>
              <div className="rounded-lg bg-[#0E0E10] p-2.5 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Nivel actual:{" "}
                    <strong className="text-white">
                      Nv. {progBloque.nivelActual}
                    </strong>
                  </span>
                  <Badge color={evalBloque.bandaAlcanzada.color}>
                    {cumplimientoBloque.porcentajeFinal}% ·{" "}
                    {evalBloque.bandaAlcanzada.nombre}
                  </Badge>
                </div>
                <p className="mt-1 text-zinc-300">
                  {evalBloque.mensajeDiagnostico}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {ordenarNiveles(progBloque.niveles).map((nv) => (
                  <button
                    key={nv.nivel}
                    type="button"
                    onClick={() => setNivelElegidoBloque(nv.nivel)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                      nivelSeleccionadoBloque === nv.nivel
                        ? nv.esDescarga || nv.nivel === 0
                          ? "border-sky-500 bg-sky-500/20 text-sky-300"
                          : "border-emerald-500 bg-emerald-500/20 text-emerald-300"
                        : "border-[#2A2A2E] bg-[#141417] text-zinc-400"
                    }`}
                  >
                    {nv.esDescarga || nv.nivel === 0 ? "🔋 " : ""}
                    Nv. {nv.nivel} ({nv.titulo})
                    {evalBloque.nivelRecomendado === nv.nivel ? " ★" : ""}
                  </button>
                ))}

                <Button
                  size="sm"
                  className="ml-auto"
                  cargando={activando === progBloque.id}
                  onClick={activarNivelBloque}
                >
                  Aplicar Nv. {nivelSeleccionadoBloque}
                </Button>
              </div>

              {nivelSeleccionadoBloque > progBloque.nivelActual &&
                !evalBloque.cumpleCondicionSubir &&
                evalBloque.advertenciaAlSubir && (
                  <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-300">
                    ⚠️ {evalBloque.advertenciaAlSubir}
                  </p>
                )}
            </>
          ) : (
            <p className="text-[11px] text-zinc-400">
              Configurá niveles en el bloque para escalar cantidad de rutinas
              por semana (ej. Nv. 1 = 2 rutinas, Nv. 2 = 3 rutinas, Nv. 0 =
              Descarga) y elegir qué parámetros definen tu % semanal.
            </p>
          )}
        </div>
      )}

      {/* 2. Niveles Individuales por Rutina (filtrables por tipo y clickeables) */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-zinc-300">
            Niveles por Rutina (tocá el nombre para ver ejercicios)
          </span>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setFiltroTipoRutina("todas")}
              className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                filtroTipoRutina === "todas"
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
                  setFiltroTipoRutina(filtroTipoRutina === cat ? "todas" : cat)
                }
                className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                  filtroTipoRutina === cat
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                    : "border-[#2A2A2E] text-zinc-400"
                }`}
              >
                {ETIQUETA_CATEGORIA_RUTINA[cat].split(" ")[0]}
              </button>
            ))}
          </div>
        </div>
        {plantillas.length === 0 ? (
          <p className="text-xs text-zinc-500">
            Creá al menos una rutina en la pestaña &quot;Rutinas&quot; para
            armar su escalera.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {plantillas
              .filter(
                (p) =>
                  filtroTipoRutina === "todas" ||
                  categoriaEfectivaRutina(p) === filtroTipoRutina
              )
              .map((p) => {
                const prog = progPorRutinaId.get(p.id);
                const niveles = prog ? ordenarNiveles(prog.niveles) : [];
                const cat = categoriaEfectivaRutina(p);
                return (
                  <div
                    key={p.id}
                    className="flex flex-col gap-2 rounded-xl border border-[#2A2A2E] bg-[#18181B] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRutinaDetalleId(p.id)}
                          className="truncate font-bold text-zinc-100 hover:text-emerald-400"
                          title="Clic para ver ejercicios y repeticiones"
                        >
                          {p.nombre}
                        </button>
                        <Badge color={COLOR_CATEGORIA_BADGE[cat]}>
                          {ETIQUETA_CATEGORIA_RUTINA[cat].split(" ")[0]}
                        </Badge>
                      </div>
                      {prog ? (
                        <Badge
                          color={prog.nivelActual === 0 ? "sky" : "emerald"}
                        >
                          Actual: Nv. {prog.nivelActual}
                        </Badge>
                      ) : (
                        <Badge color="zinc">Sin niveles</Badge>
                      )}
                    </div>

                    {prog ? (
                      <div className="flex flex-wrap items-center gap-1">
                        {niveles.map((nv) => (
                          <button
                            key={nv.nivel}
                            type="button"
                            disabled={activando === prog.id}
                            onClick={() =>
                              void cambiarNivelRutinaRapido(prog, nv.nivel)
                            }
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                              prog.nivelActual === nv.nivel
                                ? "border-emerald-500 bg-emerald-500/20 text-emerald-300"
                                : "border-[#2A2A2E] bg-[#141417] text-zinc-400 hover:text-zinc-200"
                            }`}
                          >
                            {nv.esDescarga || nv.nivel === 0 ? "🔋 " : ""}
                            Nv. {nv.nivel}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            setEditandoRutina({ plantilla: p, existente: prog })
                          }
                          className="ml-auto text-[11px] font-semibold text-sky-400 hover:text-sky-300"
                        >
                          Editar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditandoRutina({ plantilla: p })}
                        className="self-start rounded-lg border border-dashed border-zinc-700 px-2.5 py-1 text-[11px] font-semibold text-emerald-400 hover:border-emerald-500/50"
                      >
                        + Armar niveles (Nv. 0, 1, 2, 3...)
                      </button>
                    )}
                  </div>
                );
              })}
          </div>
        )}
      </div>

      {/* Modales de Constructor Manual */}
      {editandoBloque && bloqueActivo && (
        <ConstructorEscaleraNiveles
          abierto={true}
          onCerrar={() => setEditandoBloque(false)}
          entidadTipo="bloque_entrenamiento"
          entidadId={bloqueActivo.id}
          nombreEntidad={bloqueActivo.nombre}
          existente={progBloque}
          plantillasDisponibles={plantillas}
        />
      )}

      {editandoRutina && (
        <ConstructorEscaleraNiveles
          abierto={true}
          onCerrar={() => setEditandoRutina(null)}
          entidadTipo="rutina"
          entidadId={editandoRutina.plantilla.id}
          nombreEntidad={editandoRutina.plantilla.nombre}
          existente={editandoRutina.existente}
          ejerciciosBaseRutina={ejerciciosBaseDe(editandoRutina.plantilla)}
        />
      )}

      <ModalDetalleRutina
        plantillaId={rutinaDetalleId}
        onCerrar={() => setRutinaDetalleId(null)}
        bloqueId={bloqueActivo?.id}
      />
    </div>
  );
};
