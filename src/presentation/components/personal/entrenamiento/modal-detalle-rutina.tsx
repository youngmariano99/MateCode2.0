"use client";

import React, { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../../../offline/dexie/db";
import { Dialog } from "../../dialog";
import { Badge, type BadgeColor } from "../../badge";
import { Button } from "../../button";
import { Icono } from "../../icons";
import { useToast } from "../../../hooks/useToast";
import { GestionarPlantillasRutinaUseCase } from "../../../../application/use-cases/personal/gestionar-plantillas-rutina.use-case";
import { GestionarRegistroActividadUseCase } from "../../../../application/use-cases/personal/gestionar-registro-actividad.use-case";
import {
  categoriaEfectivaRutina,
  CATEGORIAS_RUTINA,
  ETIQUETA_CATEGORIA_RUTINA,
  type CategoriaRutina,
  type EstructuraSeries,
  type EstructuraTiempo,
} from "../../../../domain/entidades/rutina.entity";
import {
  aplicarNivelARutina,
  ordenarNiveles,
} from "../../../../domain/entidades/progresion-niveles.entity";
import { ListaCalentamiento } from "./ejecucion-sesion";

const plantillasUseCase = new GestionarPlantillasRutinaUseCase();
const registroUseCase = new GestionarRegistroActividadUseCase();
const SIN_EJERCICIOS: never[] = [];

export const COLOR_CATEGORIA_BADGE: Record<CategoriaRutina, BadgeColor> = {
  fuerza: "emerald",
  aerobico: "sky",
  pausa_activa: "violet",
  movilidad: "amber",
};

export interface ModalDetalleRutinaProps {
  plantillaId: string | null;
  onCerrar: () => void;
  /** Opcional: si se abrió desde el calendario para un día concreto, permite marcar hecha ahí mismo. */
  diaContexto?: string;
  bloqueId?: string;
  yaHechaEnDia?: boolean;
}

/**
 * Modal reutilizable para inspeccionar una rutina al hacer clic en su nombre
 * desde cualquier pantalla (Calendario, Bloques, Niveles o listado de Rutinas):
 * muestra categoría editable en 1 clic, calentamiento, todos los ejercicios con
 * series/reps/kg/dificultad, vista previa por nivel (Nv. 0..N) y acción rápida.
 */
export const ModalDetalleRutina: React.FC<ModalDetalleRutinaProps> = ({
  plantillaId,
  onCerrar,
  diaContexto,
  bloqueId,
  yaHechaEnDia,
}) => {
  const { mostrarToast } = useToast();
  const [nivelPreview, setNivelPreview] = useState<number | null>(null);
  const [registrando, setRegistrando] = useState(false);

  const plantilla = useLiveQuery(
    () => (plantillaId ? db.plantilla_rutina.get(plantillaId) : undefined),
    [plantillaId]
  );

  const ejercicios =
    useLiveQuery(() => db.catalogo_ejercicio.toArray()) ?? SIN_EJERCICIOS;
  const ejercicioPorId = useMemo(
    () => new Map(ejercicios.map((e) => [e.id, e])),
    [ejercicios]
  );
  const nombrePorId = useMemo(
    () => new Map(ejercicios.map((e) => [e.id, e.nombre])),
    [ejercicios]
  );

  const progRutina = useLiveQuery(
    () =>
      plantillaId
        ? db.progresion_niveles
            .where("entidadId")
            .equals(plantillaId)
            .and((p) => p.entidadTipo === "rutina" && p.activo)
            .first()
        : undefined,
    [plantillaId]
  );

  const niveles = useMemo(
    () => (progRutina ? ordenarNiveles(progRutina.niveles) : []),
    [progRutina]
  );

  const nivelActivo =
    nivelPreview !== null ? nivelPreview : (progRutina?.nivelActual ?? null);

  const defNivel =
    nivelActivo !== null
      ? niveles.find((n) => n.nivel === nivelActivo)
      : undefined;

  const estructuraEfectiva = useMemo(() => {
    if (!plantilla) return undefined;
    if (defNivel) {
      return aplicarNivelARutina(plantilla, defNivel, nombrePorId);
    }
    return plantilla.estructura;
  }, [plantilla, defNivel, nombrePorId]);

  const cambiarCategoria = async (cat: CategoriaRutina) => {
    if (!plantilla) return;
    const res = await plantillasUseCase.ajustarPlantilla({
      id: plantilla.id,
      categoria: cat,
    });
    if (res.ok) {
      mostrarToast(
        `Categoría actualizada a ${ETIQUETA_CATEGORIA_RUTINA[cat]}.`,
        "exito"
      );
    } else {
      mostrarToast(res.error?.mensaje ?? "No se pudo cambiar.", "error");
    }
  };

  const marcarHecha = async () => {
    if (!plantilla || !diaContexto) return;
    setRegistrando(true);
    const res = await registroUseCase.registrarComoPlanificado(
      plantilla.id,
      diaContexto,
      bloqueId,
      progRutina && nivelActivo !== null
        ? {
            nivelRutinaUsado: nivelActivo,
            nivelRutinaPlanificado: progRutina.nivelActual,
          }
        : undefined
    );
    setRegistrando(false);
    if (res.ok) {
      mostrarToast(
        `"${plantilla.nombre}" registrada el ${diaContexto}.`,
        "exito"
      );
      onCerrar();
    } else {
      mostrarToast(res.error?.mensaje ?? "Error al registrar.", "error");
    }
  };

  if (!plantillaId) return null;

  const categoria = plantilla ? categoriaEfectivaRutina(plantilla) : "fuerza";

  return (
    <Dialog
      abierto={Boolean(plantillaId)}
      onClose={() => {
        setNivelPreview(null);
        onCerrar();
      }}
      titulo={plantilla ? `Rutina: ${plantilla.nombre}` : "Detalle de rutina"}
      maxWidth="2xl"
    >
      {!plantilla ? (
        <p className="text-xs text-zinc-400">Cargando rutina...</p>
      ) : (
        <div className="flex flex-col gap-4 text-xs text-zinc-300">
          {/* Tipo / Categoría + Formato */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2A2A2E] bg-[#0E0E10] p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge color={COLOR_CATEGORIA_BADGE[categoria]}>
                {ETIQUETA_CATEGORIA_RUTINA[categoria]}
              </Badge>
              <Badge color="zinc">{plantilla.formato.replace("_", " ")}</Badge>
              {diaContexto && (
                <Badge color={yaHechaEnDia ? "emerald" : "amber"}>
                  {yaHechaEnDia
                    ? `✓ Hecha (${diaContexto})`
                    : `Día: ${diaContexto}`}
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-1">
              <span className="text-[10px] text-zinc-500">Tipo:</span>
              {CATEGORIAS_RUTINA.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => void cambiarCategoria(c)}
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition-all ${
                    categoria === c
                      ? "border border-emerald-500/40 bg-emerald-500/20 text-emerald-300"
                      : "border border-[#2A2A2E] text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {ETIQUETA_CATEGORIA_RUTINA[c].split(" ")[0]}
                </button>
              ))}
            </div>
          </div>

          {/* Selector de Vista por Nivel (si tiene Escalera de Niveles) */}
          {niveles.length > 0 && (
            <div className="flex flex-col gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
              <span className="text-[11px] font-bold text-emerald-300">
                Ver valores según Nivel de la rutina:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {niveles.map((nv) => (
                  <button
                    key={nv.nivel}
                    type="button"
                    onClick={() => setNivelPreview(nv.nivel)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                      nivelActivo === nv.nivel
                        ? nv.esDescarga || nv.nivel === 0
                          ? "border-sky-500 bg-sky-500/20 text-sky-300"
                          : "border-emerald-500 bg-emerald-500/20 text-emerald-300"
                        : "border-[#2A2A2E] bg-[#141417] text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {nv.esDescarga || nv.nivel === 0 ? "🔋 " : ""}
                    Nv. {nv.nivel} · {nv.titulo}
                    {progRutina?.nivelActual === nv.nivel ? " ★" : ""}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Calentamiento */}
          <ListaCalentamiento
            estructura={plantilla.calentamientoEstructura}
            texto={plantilla.calentamiento}
          />

          {/* Desarrollo: Ejercicios detallados */}
          <div className="flex flex-col gap-2 rounded-xl border border-[#2A2A2E] bg-[#0E0E10] p-3">
            <span className="text-[10px] font-bold tracking-wider text-emerald-400 uppercase">
              Ejercicios y Variables{" "}
              {defNivel
                ? `(Nivel ${defNivel.nivel} — ${defNivel.titulo})`
                : "(Base)"}
            </span>

            {plantilla.tipoEstructura === "series" && estructuraEfectiva ? (
              (estructuraEfectiva as EstructuraSeries).bloques.length === 0 ? (
                <p className="text-zinc-500">
                  Esta rutina todavía no tiene ejercicios cargados.
                </p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {(estructuraEfectiva as EstructuraSeries).bloques.map(
                    (b, idx) => {
                      const ej = ejercicioPorId.get(b.ejercicioId);
                      const nombreNivelDif =
                        b.nivel !== undefined
                          ? ej?.niveles.find((n) => n.nivel === b.nivel)?.nombre
                          : undefined;
                      const primerSet = b.sets[0] ?? {};
                      const todosIguales = b.sets.every(
                        (s) =>
                          s.reps === primerSet.reps &&
                          s.pesoKg === primerSet.pesoKg &&
                          s.tiempoSeg === primerSet.tiempoSeg &&
                          s.distanciaM === primerSet.distanciaM
                      );

                      return (
                        <div
                          key={`${b.ejercicioId}-${idx}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2A2A2E] bg-[#141417] px-3 py-2"
                        >
                          <div className="flex flex-col">
                            <span className="font-bold text-zinc-100">
                              {idx + 1}. {ej?.nombre ?? b.ejercicioId}
                            </span>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                              {nombreNivelDif && (
                                <span className="text-violet-300">
                                  Dificultad: {nombreNivelDif}
                                </span>
                              )}
                              {b.descansoSeg !== undefined && (
                                <span>Descanso: {b.descansoSeg}s</span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
                            {todosIguales ? (
                              <Badge color="emerald">
                                {b.sets.length} x{" "}
                                {primerSet.reps ??
                                  (primerSet.tiempoSeg
                                    ? `${primerSet.tiempoSeg}s`
                                    : primerSet.distanciaM
                                      ? `${primerSet.distanciaM}m`
                                      : "—")}
                                {primerSet.pesoKg
                                  ? ` @ ${primerSet.pesoKg} kg`
                                  : ""}
                              </Badge>
                            ) : (
                              b.sets.map((s, si) => (
                                <Badge key={si} color="zinc">
                                  S{si + 1}: {s.reps ?? s.tiempoSeg ?? "—"}
                                  {s.pesoKg ? `/${s.pesoKg}kg` : ""}
                                </Badge>
                              ))
                            )}
                          </div>
                        </div>
                      );
                    }
                  )}
                </div>
              )
            ) : estructuraEfectiva ? (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap gap-2">
                  {(estructuraEfectiva as EstructuraTiempo).numeroRondas && (
                    <Badge color="sky">
                      {(estructuraEfectiva as EstructuraTiempo).numeroRondas}{" "}
                      rondas
                    </Badge>
                  )}
                  {(estructuraEfectiva as EstructuraTiempo)
                    .tiempoTrabajoSeg && (
                    <Badge color="emerald">
                      {
                        (estructuraEfectiva as EstructuraTiempo)
                          .tiempoTrabajoSeg
                      }
                      s trabajo
                    </Badge>
                  )}
                  {(estructuraEfectiva as EstructuraTiempo)
                    .tiempoDescansoSeg && (
                    <Badge color="zinc">
                      {
                        (estructuraEfectiva as EstructuraTiempo)
                          .tiempoDescansoSeg
                      }
                      s descanso
                    </Badge>
                  )}
                  {(estructuraEfectiva as EstructuraTiempo).tiempoLimiteMin && (
                    <Badge color="amber">
                      Límite:{" "}
                      {(estructuraEfectiva as EstructuraTiempo).tiempoLimiteMin}{" "}
                      min
                    </Badge>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  {(estructuraEfectiva as EstructuraTiempo).ejercicioIds.map(
                    (ejId, idx) => (
                      <div
                        key={`${ejId}-${idx}`}
                        className="rounded-lg border border-[#2A2A2E] bg-[#141417] px-3 py-1.5 font-medium text-zinc-200"
                      >
                        {idx + 1}. {nombrePorId.get(ejId) ?? ejId}
                      </div>
                    )
                  )}
                </div>
              </div>
            ) : null}
          </div>

          {/* Footer de acciones */}
          <div className="flex items-center justify-end gap-2 border-t border-[#2A2A2E] pt-3">
            {diaContexto && !yaHechaEnDia && (
              <Button
                onClick={marcarHecha}
                cargando={registrando}
                icono={<Icono.Check className="h-4 w-4" />}
              >
                Marcar hecha ({diaContexto})
              </Button>
            )}
            <Button variant="ghost" onClick={onCerrar}>
              Cerrar
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
};
