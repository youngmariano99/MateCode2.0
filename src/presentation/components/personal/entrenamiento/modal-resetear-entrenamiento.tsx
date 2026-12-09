"use client";

import React, { useEffect, useState } from "react";
import { Dialog } from "../../dialog";
import { Button } from "../../button";
import { Badge } from "../../badge";
import { Icono } from "../../icons";
import { useToast } from "../../../hooks/useToast";
import {
  ResetearEntrenamientoUseCase,
  type ConteoResetEntrenamiento,
  type ModoResetEntrenamiento,
} from "../../../../application/use-cases/personal/resetear-entrenamiento.use-case";
import {
  CATEGORIAS_RUTINA,
  ETIQUETA_CATEGORIA_RUTINA,
  type CategoriaRutina,
} from "../../../../domain/entidades/rutina.entity";

const useCase = new ResetearEntrenamientoUseCase();

export interface ModalResetearEntrenamientoProps {
  abierto: boolean;
  onClose: () => void;
}

export const ModalResetearEntrenamiento: React.FC<
  ModalResetearEntrenamientoProps
> = ({ abierto, onClose }) => {
  const { mostrarToast } = useToast();
  const [modo, setModo] = useState<ModoResetEntrenamiento>("solo_bloques");
  const [categoriaRutina, setCategoriaRutina] = useState<CategoriaRutina | "">(
    ""
  );
  const [preservarRegistros, setPreservarRegistros] = useState<boolean>(true);
  const [confirmado, setConfirmado] = useState<boolean>(false);
  const [ejecutando, setEjecutando] = useState<boolean>(false);
  const [conteo, setConteo] = useState<ConteoResetEntrenamiento>({
    bloques: 0,
    rutinas: 0,
    niveles: 0,
    registros: 0,
  });

  useEffect(() => {
    if (!abierto) return;
    let activo = true;
    useCase
      .contar({
        modo,
        categoriaRutina: categoriaRutina || undefined,
        preservarRegistros,
      })
      .then((c) => {
        if (activo) setConteo(c);
      })
      .catch((err) => console.error(err));
    return () => {
      activo = false;
    };
  }, [abierto, modo, categoriaRutina, preservarRegistros]);

  const total =
    conteo.bloques + conteo.rutinas + conteo.niveles + conteo.registros;

  const ejecutar = async () => {
    if (!confirmado) return;
    setEjecutando(true);
    const res = await useCase.ejecutar({
      modo,
      categoriaRutina: categoriaRutina || undefined,
      preservarRegistros,
    });
    setEjecutando(false);
    if (!res.ok) {
      mostrarToast(res.error?.mensaje ?? "Error al resetear.", "error");
      return;
    }
    mostrarToast(
      `Entrenamiento limpiado (${res.valor!.bloques} bloques, ${res.valor!.rutinas} rutinas, ${res.valor!.niveles} niveles).`,
      "exito"
    );
    setConfirmado(false);
    onClose();
  };

  return (
    <Dialog
      abierto={abierto}
      onClose={onClose}
      titulo="Resetear Entrenamiento (Bloques, Rutinas o Niveles)"
      maxWidth="2xl"
    >
      <div className="flex flex-col gap-4 text-xs text-zinc-300">
        <div className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-3">
          <Icono.Trash className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <div className="flex flex-col gap-0.5">
            <span className="font-bold text-red-200">
              Limpiá todo o solo la parte que necesitás replanificar
            </span>
            <p className="text-[11px] text-red-300/90">
              Tu catálogo base de ejercicios nunca se borra y todos los cambios
              se sincronizan automáticamente con Supabase.
            </p>
          </div>
        </div>

        {/* 1. Selector de modo */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(
            [
              {
                id: "todo",
                titulo: "🔴 Reinicio Total",
                desc: "Elimina todos los Bloques, Rutinas y Escaleras de Niveles para arrancar de cero.",
                color: "border-red-500 bg-red-500/15",
              },
              {
                id: "solo_bloques",
                titulo: "🟠 Solo Bloques (Conservar Rutinas)",
                desc: "Limpia bloques y niveles de bloque, pero mantiene tus plantillas de rutinas listas.",
                color: "border-amber-500 bg-amber-500/15",
              },
              {
                id: "solo_rutinas",
                titulo: "🟡 Solo Rutinas (Todas o por Tipo)",
                desc: "Elimina rutinas y sus niveles (podés filtrar abajo solo Fuerza, Aeróbico, etc.).",
                color: "border-amber-400 bg-amber-400/15",
              },
              {
                id: "solo_niveles",
                titulo: "🔵 Solo Escaleras de Niveles",
                desc: "Conserva Bloques y Rutinas intactos; solo limpia las configuraciones de Niveles.",
                color: "border-sky-500 bg-sky-500/15",
              },
            ] as const
          ).map((op) => (
            <button
              key={op.id}
              type="button"
              onClick={() => setModo(op.id)}
              className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition-all ${
                modo === op.id
                  ? `${op.color} text-white`
                  : "border-[#2A2A2E] bg-[#141417] text-zinc-400 hover:border-zinc-700"
              }`}
            >
              <span className="font-bold">{op.titulo}</span>
              <p className="text-[11px] leading-relaxed">{op.desc}</p>
            </button>
          ))}
        </div>

        {/* 2. Filtro por tipo de rutina (cuando aplica) */}
        {(modo === "todo" || modo === "solo_rutinas") && (
          <div className="flex flex-col gap-1.5">
            <label className="font-bold text-zinc-200">
              Tipo de rutinas a eliminar:
            </label>
            <select
              value={categoriaRutina}
              onChange={(e) =>
                setCategoriaRutina(e.target.value as CategoriaRutina | "")
              }
              className="rounded-xl border border-[#2A2A2E] bg-[#141417] px-3 py-2 text-xs text-zinc-200"
            >
              <option value="">
                Todas las categorías (Fuerza, Aeróbico, Pausa Activa...)
              </option>
              {CATEGORIAS_RUTINA.map((c) => (
                <option key={c} value={c}>
                  Solo: {ETIQUETA_CATEGORIA_RUTINA[c]}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* 3. Seguridad: preservar registros históricos */}
        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#2A2A2E] bg-[#141417] p-3">
          <input
            type="checkbox"
            checked={preservarRegistros}
            onChange={(e) => setPreservarRegistros(e.target.checked)}
            className="rounded border-zinc-700 bg-zinc-900 text-emerald-500"
          />
          <span>
            <strong className="text-emerald-400">
              Preservar historial de sesiones ya entrenadas:
            </strong>{" "}
            conserva tus estadísticas pasadas (recomendado).
          </span>
        </label>

        {/* 4. Conteo en vivo */}
        <div className="flex flex-col gap-2 rounded-xl border border-zinc-800 bg-[#0E0E10] p-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-zinc-200">
              Resumen de lo que se eliminará:
            </span>
            <Badge color={total > 0 ? "red" : "zinc"}>{total} en total</Badge>
          </div>
          <div className="grid grid-cols-2 gap-2 text-center font-mono text-[11px] sm:grid-cols-4">
            <div className="rounded-lg border border-[#2A2A2E] bg-[#18181B] p-2">
              <span className="block text-zinc-500">Bloques</span>
              <strong className="text-sm text-zinc-100">
                {conteo.bloques}
              </strong>
            </div>
            <div className="rounded-lg border border-[#2A2A2E] bg-[#18181B] p-2">
              <span className="block text-zinc-500">Rutinas</span>
              <strong className="text-sm text-zinc-100">
                {conteo.rutinas}
              </strong>
            </div>
            <div className="rounded-lg border border-[#2A2A2E] bg-[#18181B] p-2">
              <span className="block text-zinc-500">Niveles</span>
              <strong className="text-sm text-zinc-100">
                {conteo.niveles}
              </strong>
            </div>
            <div className="rounded-lg border border-[#2A2A2E] bg-[#18181B] p-2">
              <span className="block text-zinc-500">Historial</span>
              <strong className="text-sm text-zinc-100">
                {conteo.registros}
              </strong>
            </div>
          </div>
        </div>

        {/* 5. Confirmación */}
        <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-red-500/40 bg-red-950/20 p-3">
          <input
            type="checkbox"
            checked={confirmado}
            onChange={(e) => setConfirmado(e.target.checked)}
            className="mt-0.5 rounded border-red-600 bg-zinc-900 text-red-600"
          />
          <span className="font-semibold text-red-200">
            Confirmo que quiero limpiar estos elementos de Entrenamiento.
          </span>
        </label>

        <div className="flex justify-end gap-2 border-t border-[#2A2A2E] pt-3">
          <Button variant="ghost" onClick={onClose} disabled={ejecutando}>
            Cancelar
          </Button>
          <Button
            onClick={ejecutar}
            disabled={!confirmado || ejecutando || total === 0}
            className="bg-red-600 font-bold text-white hover:bg-red-700 disabled:opacity-50"
            icono={<Icono.Trash className="h-4 w-4" />}
          >
            {ejecutando ? "Limpiando..." : "Confirmar y Resetear"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
};
