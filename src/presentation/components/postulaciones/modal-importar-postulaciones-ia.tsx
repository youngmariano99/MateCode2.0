"use client";

import React, { useMemo, useState } from "react";
import { Check, Copy, Sparkles } from "lucide-react";
import { Dialog } from "../dialog";
import { Button } from "../button";
import { Textarea } from "../input";
import {
  claveDeduplicacionPostulacion,
  parsearPostulacionesIA,
  type PostulacionLaboral,
} from "../../../domain/entidades/postulacion-laboral.entity";
import { generarPromptPostulaciones } from "../../../domain/prompts/generar-prompt-postulaciones";
import { GestionarPostulacionesUseCase } from "../../../application/use-cases/postulaciones/gestionar-postulaciones.use-case";
import { useToast } from "../../hooks/useToast";

const useCase = new GestionarPostulacionesUseCase();

interface ModalImportarPostulacionesIAProps {
  abierto: boolean;
  onClose: () => void;
  existentes: PostulacionLaboral[];
}

export const ModalImportarPostulacionesIA: React.FC<
  ModalImportarPostulacionesIAProps
> = ({ abierto, onClose, existentes }) => {
  const { mostrarToast } = useToast();
  const [jsonTexto, setJsonTexto] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [verPrompt, setVerPrompt] = useState(false);
  const [importando, setImportando] = useState(false);
  const [errorImport, setErrorImport] = useState("");

  const promptTexto = useMemo(
    () => generarPromptPostulaciones(existentes),
    [existentes]
  );

  const clavesActivas = useMemo(
    () =>
      new Set(
        existentes
          .filter((p) => p.estado !== "Cerrada")
          .map((p) => claveDeduplicacionPostulacion(p.empresa, p.puesto))
      ),
    [existentes]
  );

  const previsualizacion = useMemo(() => {
    if (!jsonTexto.trim()) return null;
    return parsearPostulacionesIA(jsonTexto);
  }, [jsonTexto]);

  const copiarPrompt = async () => {
    try {
      await navigator.clipboard.writeText(promptTexto);
      setCopiado(true);
      mostrarToast("Prompt copiado al portapapeles.", "exito");
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      mostrarToast("No se pudo copiar automáticamente.", "error");
    }
  };

  const handleImportar = async () => {
    setErrorImport("");
    const parsed = parsearPostulacionesIA(jsonTexto);
    if (!parsed.ok) {
      setErrorImport(parsed.error);
      return;
    }

    setImportando(true);
    try {
      const res = await useCase.importarLoteIA(parsed.data);
      if (!res.ok) {
        setErrorImport(res.error!.mensaje);
        return;
      }
      const { creadas, duplicadas } = res.valor!;
      if (creadas.length === 0 && duplicadas > 0) {
        mostrarToast(
          `No se agregó ninguna: las ${duplicadas} postulación(es) ya estaban activas.`,
          "info"
        );
      } else {
        mostrarToast(
          `Se importaron ${creadas.length} postulación(es)${
            duplicadas > 0 ? ` (${duplicadas} duplicada(s) omitida(s))` : ""
          }.`,
          "exito"
        );
      }
      setJsonTexto("");
      setErrorImport("");
      onClose();
    } finally {
      setImportando(false);
    }
  };

  const itemsValidos = previsualizacion?.ok ? previsualizacion.data : [];
  const cantidadNuevas = itemsValidos.filter(
    (it) =>
      !clavesActivas.has(claveDeduplicacionPostulacion(it.empresa, it.puesto))
  ).length;

  return (
    <Dialog
      abierto={abierto}
      onClose={onClose}
      titulo="Importar postulaciones con IA"
      maxWidth="2xl"
    >
      <div className="flex flex-col gap-4">
        {/* Paso 1: Copiar prompt */}
        <div className="flex flex-col gap-2.5 rounded-xl border border-[#2A2A2E] bg-[#141417] p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold tracking-wider text-zinc-200 uppercase">
                1 · Copiá el prompt para tu IA
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">
                Pegale uno o varios avisos completos (LinkedIn, web) o dictale
                rápido a dónde te postulaste hoy. Ya incluye tus postulaciones
                activas para no duplicarlas.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={() => void copiarPrompt()}
              className="min-h-10"
            >
              {copiado ? (
                <Check
                  className="h-4 w-4 text-emerald-400"
                  strokeWidth={1.75}
                />
              ) : (
                <Copy className="h-4 w-4" strokeWidth={1.75} />
              )}
              {copiado ? "Prompt copiado" : "Copiar prompt"}
            </Button>
            <button
              type="button"
              onClick={() => setVerPrompt((v) => !v)}
              className="min-h-10 px-2 text-xs font-medium text-zinc-400 hover:text-zinc-200"
            >
              {verPrompt ? "Ocultar prompt" : "Ver prompt"}
            </button>
          </div>
          {verPrompt && (
            <pre className="max-h-48 overflow-auto rounded-lg border border-[#2A2A2E] bg-[#0D0D0F] p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-zinc-400">
              {promptTexto}
            </pre>
          )}
        </div>

        {/* Paso 2: Pegar JSON */}
        <div className="flex flex-col gap-2">
          <Textarea
            label="2 · Pegá el JSON devuelto por la IA"
            value={jsonTexto}
            onChange={(e) => {
              setJsonTexto(e.target.value);
              setErrorImport("");
            }}
            placeholder='{"postulaciones": [{"empresa": "...", "puesto": "...", "rol": "Frontend", "estado": "Postulada"}]}'
            rows={7}
          />

          {previsualizacion && !previsualizacion.ok && (
            <p className="text-xs text-red-400">{previsualizacion.error}</p>
          )}

          {errorImport && <p className="text-xs text-red-400">{errorImport}</p>}

          {previsualizacion?.ok && itemsValidos.length > 0 && (
            <div className="flex flex-col gap-2 rounded-xl border border-[#2A2A2E] bg-[#141417] p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-200">
                  Vista previa ({itemsValidos.length} detectada
                  {itemsValidos.length === 1 ? "" : "s"})
                </span>
                <span className="text-emerald-400">
                  {cantidadNuevas} nueva{cantidadNuevas === 1 ? "" : "s"}
                </span>
              </div>
              <ul className="flex max-h-44 flex-col gap-1.5 overflow-y-auto">
                {itemsValidos.map((it, idx) => {
                  const esDup = clavesActivas.has(
                    claveDeduplicacionPostulacion(it.empresa, it.puesto)
                  );
                  return (
                    <li
                      key={`${it.empresa}_${it.puesto}_${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#242428] bg-[#18181B] px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-zinc-100">
                          {it.empresa}
                        </span>
                        <span className="mx-1.5 text-zinc-600">·</span>
                        <span className="text-zinc-300">{it.puesto}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-md border border-[#2A2A2E] bg-[#111113] px-1.5 py-0.5 text-[11px] text-zinc-400">
                          {it.rol}
                        </span>
                        <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[11px] text-emerald-300">
                          {it.estado}
                        </span>
                        {esDup && (
                          <span className="rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[11px] text-amber-300">
                            Duplicada
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        {/* Paso 3: Acciones */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#242428] pt-3">
          <Button variant="ghost" onClick={onClose} className="min-h-10">
            Cancelar
          </Button>
          <Button
            onClick={() => void handleImportar()}
            cargando={importando}
            disabled={!previsualizacion?.ok || cantidadNuevas === 0}
            className="min-h-10"
          >
            <Sparkles className="h-4 w-4" strokeWidth={1.75} />
            Importar{" "}
            {cantidadNuevas > 0
              ? `${cantidadNuevas} postulación${cantidadNuevas === 1 ? "" : "es"}`
              : ""}
          </Button>
        </div>
      </div>
    </Dialog>
  );
};
