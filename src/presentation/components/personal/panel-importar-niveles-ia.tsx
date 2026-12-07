"use client";

import React, { useState } from "react";
import { Button } from "../button";
import { Badge } from "../badge";
import { Icono } from "../icons";
import { useToast } from "../../hooks/useToast";
import {
  generarPromptNivelesBloque,
  generarPromptNivelesEntregable,
  generarPromptNivelesRutina,
  parsearJsonEscaleraNiveles,
  type EscaleraIAParseada,
} from "../../../domain/prompts/generar-prompt-niveles";
import type { EntidadProgresionNiveles } from "../../../domain/entidades/progresion-niveles.entity";

export interface PanelImportarNivelesIAProps {
  entidadTipo: EntidadProgresionNiveles;
  nombreEntidad: string;
  unidadDefault?: string;
  ejerciciosBaseRutina?: {
    nombre: string;
    series: number;
    reps?: number;
    pesoKg?: number;
    nivel?: number;
    tiempoSeg?: number;
  }[];
  rutinasDisponiblesNombres?: string[];
  onAplicarEscalera: (parsed: EscaleraIAParseada) => void;
}

/**
 * Panel compacto e inline dentro del ConstructorEscaleraNiveles para armar la
 * escalera de UN entregable, UNA rutina o UN bloque por partes con IA (JSON),
 * sin saturar a la IA ni recibir respuestas cortadas.
 */
export const PanelImportarNivelesIA: React.FC<PanelImportarNivelesIAProps> = ({
  entidadTipo,
  nombreEntidad,
  unidadDefault,
  ejerciciosBaseRutina,
  rutinasDisponiblesNombres,
  onAplicarEscalera,
}) => {
  const { mostrarToast } = useToast();
  const [contexto, setContexto] = useState("");
  const [jsonTexto, setJsonTexto] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<EscaleraIAParseada | null>(null);

  const copiarPrompt = () => {
    let prompt = "";
    if (entidadTipo === "entregable") {
      prompt = generarPromptNivelesEntregable({
        entregableTitulo: nombreEntidad,
        unidad: unidadDefault,
        contexto: contexto.trim() || undefined,
      });
    } else if (entidadTipo === "rutina") {
      prompt = generarPromptNivelesRutina({
        rutinaNombre: nombreEntidad,
        ejerciciosActuales: ejerciciosBaseRutina ?? [],
        contexto: contexto.trim() || undefined,
      });
    } else {
      prompt = generarPromptNivelesBloque({
        bloqueNombre: nombreEntidad,
        rutinasDisponibles: rutinasDisponiblesNombres ?? [],
        contexto: contexto.trim() || undefined,
      });
    }

    void navigator.clipboard.writeText(prompt);
    mostrarToast(
      `Prompt modular copiado para "${nombreEntidad}". Pegalo en tu IA.`,
      "exito"
    );
  };

  const validarJson = () => {
    setError("");
    const res = parsearJsonEscaleraNiveles(jsonTexto);
    if (!res.ok) {
      setPreview(null);
      setError(res.error);
      return;
    }
    setPreview(res.data);
  };

  const aplicar = () => {
    if (!preview) return;
    onAplicarEscalera(preview);
    mostrarToast(
      `${preview.niveles.length} niveles cargados en el editor. Revisalos y tocá Guardar.`,
      "exito"
    );
    setJsonTexto("");
    setPreview(null);
  };

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-sky-500/30 bg-sky-500/5 p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-bold text-sky-300">
          <Icono.Sparkles className="h-3.5 w-3.5" />
          Asistente IA Modular (JSON chico por pieza)
        </span>
        <Badge color="sky">3 pasos</Badge>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={contexto}
          onChange={(e) => setContexto(e.target.value)}
          placeholder="Contexto opcional para la IA (ej. hoy hago 1/día, quiero llegar a 5/día)..."
          className="flex-1 rounded-lg border border-[#2A2A2E] bg-[#0E0E10] px-2.5 py-1.5 text-xs text-zinc-200 placeholder-zinc-500"
        />
        <Button size="sm" variant="outline" onClick={copiarPrompt}>
          ① Copiar Prompt
        </Button>
      </div>

      <textarea
        rows={4}
        value={jsonTexto}
        onChange={(e) => setJsonTexto(e.target.value)}
        placeholder="② Pegá acá el JSON que devolvió tu IA..."
        className="w-full rounded-lg border border-[#2A2A2E] bg-[#0E0E10] p-2 font-mono text-[11px] text-zinc-200 placeholder-zinc-500 outline-none focus:border-sky-500/50"
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={!jsonTexto.trim()}
          onClick={validarJson}
        >
          ③ Validar Vista Previa
        </Button>
        {error && <span className="text-[11px] text-red-400">{error}</span>}
      </div>

      {preview && (
        <div className="flex flex-col gap-2 rounded-lg border border-emerald-500/30 bg-[#0E0E10] p-2.5">
          <div className="flex items-center justify-between">
            <span className="font-bold text-emerald-300">
              ✓ JSON válido: {preview.niveles.length} niveles listos
            </span>
            <Button size="sm" onClick={aplicar}>
              Cargar al editor
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {preview.niveles.map((n) => (
              <Badge
                key={n.nivel}
                color={n.esDescarga || n.nivel === 0 ? "sky" : "emerald"}
              >
                Nv. {n.nivel}: {n.titulo}
                {n.cantidadPorDia ? ` (${n.cantidadPorDia}/d)` : ""}
              </Badge>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
