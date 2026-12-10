"use client";

import React, { useMemo, useState } from "react";
import { Copy, Download, FileJson, FileText, Sparkles, X } from "lucide-react";
import {
  EJES_TEMATICOS_RADAR,
  type EjeTematico,
  type RadarCapsula,
} from "../../../../../domain/entidades/radar.entity";
import {
  construirPromptInformeRadar,
  descargarArchivoTexto,
  estimarTokensContextoRadar,
  filtrarCapsulasDigestSemanal,
  generarDigestSemanalJson,
  generarDigestSemanalMarkdown,
} from "../../../../../application/servicios/radar-export.service";
import type { BibliotecaDocumento } from "../../../../../domain/entidades/biblioteca-documento.entity";
import { VisorMarkdown } from "../../biblioteca/visor-markdown";
import { useToast } from "../../../../hooks/useToast";

type PresetContexto = "manual" | "semana" | "banco" | "eje";

const SIN_DOCS_BIBLIOTECA: BibliotecaDocumento[] = [];
const NOOP_ABRIR_DOC = () => {};

const SUGERENCIAS_CONSULTA = [
  "Armar propuesta de automatización con IA para comercio PyME",
  "Resumir alertas técnicas y cambios obligatorios de esta semana",
  "Comparar herramientas útiles para incorporar a mi stack actual",
];

interface PanelInformesRadarProps {
  todasCapsulas: RadarCapsula[];
  seleccionManualIds: string[];
  onLimpiarSeleccionManual: () => void;
  onIrABanco: () => void;
  ahoraMs: number;
}

/**
 * Pestaña Informes (Fase 4):
 * 1. Digest Semanal descargable en .md y .json (0 tokens).
 * 2. Consultor Híbrido con presets de contexto, estimador de tokens,
 *    "Copiar Prompt + Contexto" (0 tokens) y "Generar Informe Aquí" (Gemini).
 */
export const PanelInformesRadar: React.FC<PanelInformesRadarProps> = ({
  todasCapsulas,
  seleccionManualIds,
  onLimpiarSeleccionManual,
  onIrABanco,
  ahoraMs,
}) => {
  const { mostrarToast } = useToast();
  const [preset, setPreset] = useState<PresetContexto>(() =>
    seleccionManualIds.length > 0 ? "manual" : "semana"
  );
  const [ejeElegido, setEjeElegido] = useState<EjeTematico>("IA Comercios");
  const [consulta, setConsulta] = useState("");
  const [generando, setGenerando] = useState(false);
  const [errorInforme, setErrorInforme] = useState<string | null>(null);
  const [informeMarkdown, setInformeMarkdown] = useState<string>("");
  const [modeloUsado, setModeloUsado] = useState<string | null>(null);

  const capsulasSemana = useMemo(
    () => filtrarCapsulasDigestSemanal(todasCapsulas, ahoraMs),
    [todasCapsulas, ahoraMs]
  );

  const capsulasGuardadas = useMemo(
    () =>
      todasCapsulas
        .filter((c) => c.guardadaEnBanco)
        .sort((a, b) =>
          b.fechaActualizacion.localeCompare(a.fechaActualizacion)
        ),
    [todasCapsulas]
  );

  const capsulasManuales = useMemo(() => {
    const setIds = new Set(seleccionManualIds);
    return todasCapsulas.filter((c) => setIds.has(c.id));
  }, [todasCapsulas, seleccionManualIds]);

  const capsulasPorEje = useMemo(
    () =>
      todasCapsulas
        .filter((c) => c.eje === ejeElegido)
        .sort((a, b) => {
          if (b.relevancia !== a.relevancia) return b.relevancia - a.relevancia;
          return b.fechaActualizacion.localeCompare(a.fechaActualizacion);
        })
        .slice(0, 30),
    [todasCapsulas, ejeElegido]
  );

  const contextoActivo = useMemo(() => {
    if (preset === "manual") return capsulasManuales.slice(0, 40);
    if (preset === "semana") return capsulasSemana.slice(0, 40);
    if (preset === "banco") return capsulasGuardadas.slice(0, 40);
    return capsulasPorEje.slice(0, 40);
  }, [
    preset,
    capsulasManuales,
    capsulasSemana,
    capsulasGuardadas,
    capsulasPorEje,
  ]);

  const tokensEstimados = useMemo(
    () => estimarTokensContextoRadar(contextoActivo, consulta),
    [contextoActivo, consulta]
  );

  const fechaArchivo = new Date(ahoraMs).toISOString().slice(0, 10);

  const descargarDigestMd = () => {
    const md = generarDigestSemanalMarkdown(todasCapsulas, ahoraMs);
    descargarArchivoTexto(
      md,
      `digest-radar-${fechaArchivo}.md`,
      "text/markdown;charset=utf-8"
    );
    mostrarToast("Digest Semanal (.md) descargado.", "exito");
  };

  const descargarDigestJson = () => {
    const json = generarDigestSemanalJson(todasCapsulas, ahoraMs);
    descargarArchivoTexto(
      json,
      `digest-radar-${fechaArchivo}.json`,
      "application/json;charset=utf-8"
    );
    mostrarToast("Digest Semanal (.json) descargado.", "exito");
  };

  const copiarPromptConContexto = () => {
    if (contextoActivo.length === 0) {
      mostrarToast("No hay cápsulas en el contexto seleccionado.", "error");
      return;
    }
    const { promptCompletoCopiar } = construirPromptInformeRadar(
      contextoActivo,
      consulta
    );
    void navigator.clipboard.writeText(promptCompletoCopiar);
    mostrarToast(
      `Prompt con ${contextoActivo.length} cápsula(s) copiado (0 tokens).`,
      "exito"
    );
  };

  const generarInformeConGemini = async () => {
    if (contextoActivo.length === 0) {
      mostrarToast("Seleccioná al menos 1 cápsula de contexto.", "error");
      return;
    }
    const consultaFinal =
      consulta.trim() ||
      "Sintetizá los hallazgos más accionables de estas cápsulas para desarrollo de software y servicios PyME.";

    setGenerando(true);
    setErrorInforme(null);
    try {
      const res = await fetch("/api/noticias/informe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consulta: consultaFinal,
          capsulas: contextoActivo,
        }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        error?: string;
        informeMarkdown?: string;
        modeloUsado?: string;
      };
      if (!res.ok || !data.success || !data.informeMarkdown) {
        throw new Error(
          data.error || `Error al generar informe (${res.status})`
        );
      }
      setInformeMarkdown(data.informeMarkdown);
      setModeloUsado(data.modeloUsado ?? null);
      mostrarToast("Informe generado con éxito.", "exito");
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "No se pudo generar el informe.";
      setErrorInforme(msg);
      mostrarToast(msg, "error");
    } finally {
      setGenerando(false);
    }
  };

  const copiarInforme = () => {
    if (!informeMarkdown) return;
    void navigator.clipboard.writeText(informeMarkdown);
    mostrarToast("Informe Markdown copiado al portapapeles.", "exito");
  };

  const descargarInformeMd = () => {
    if (!informeMarkdown) return;
    descargarArchivoTexto(
      informeMarkdown,
      `informe-radar-${fechaArchivo}.md`,
      "text/markdown;charset=utf-8"
    );
    mostrarToast("Informe (.md) descargado.", "exito");
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      {/* 1. Bloque Digest Semanal (0 Tokens) */}
      <section className="flex flex-col gap-3 rounded-2xl border border-[#2A2A2E] bg-[#141417] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-zinc-100">
              Digest Semanal Descargable
            </h3>
            <p className="mt-0.5 text-xs text-zinc-400">
              Últimos 7 días (relevancia &ge; 7 o guardadas en Banco) agrupado
              por eje ·{" "}
              <span className="font-mono text-emerald-400">
                {capsulasSemana.length} cápsula(s)
              </span>{" "}
              · 0 tokens.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={descargarDigestMd}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] px-3.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-emerald-500/40 hover:text-emerald-300 sm:min-h-10"
            >
              <FileText className="h-4 w-4" strokeWidth={1.75} />
              Descargar .md
            </button>
            <button
              type="button"
              onClick={descargarDigestJson}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] px-3.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-sky-500/40 hover:text-sky-300 sm:min-h-10"
            >
              <FileJson className="h-4 w-4" strokeWidth={1.75} />
              Descargar .json
            </button>
          </div>
        </div>
      </section>

      {/* 2. Bloque Consultor Híbrido */}
      <section className="flex flex-col gap-4 rounded-2xl border border-[#2A2A2E] bg-[#141417] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-zinc-100">
              Consultor Técnico Híbrido
            </h3>
            <p className="mt-0.5 text-xs text-zinc-400">
              Elegí el lote de cápsulas, definí tu consulta y copiá el prompt (0
              tokens) o generá el informe directo con Gemini.
            </p>
          </div>
          <span className="rounded-lg border border-[#2A2A2E] bg-[#0D0D0F] px-2.5 py-1 font-mono text-xs text-zinc-300">
            {contextoActivo.length} cápsula
            {contextoActivo.length === 1 ? "" : "s"} · ~
            {tokensEstimados.toLocaleString("es-AR")} tokens
          </span>
        </div>

        {/* Presets de 1 clic para el contexto */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              ["semana", `Última semana (${capsulasSemana.length})`],
              ["banco", `Banco guardado (${capsulasGuardadas.length})`],
              ["manual", `Selección manual (${capsulasManuales.length})`],
              ["eje", "Por Eje"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setPreset(val)}
              className={`min-h-10 shrink-0 snap-start rounded-xl border px-3 text-xs font-semibold transition-colors ${
                preset === val
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                  : "border-[#2A2A2E] bg-[#0D0D0F] text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {preset === "eje" && (
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {EJES_TEMATICOS_RADAR.map((eje) => (
              <button
                key={eje}
                type="button"
                onClick={() => setEjeElegido(eje)}
                className={`min-h-9 shrink-0 snap-start rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                  ejeElegido === eje
                    ? "border-sky-500/50 bg-sky-500/15 text-sky-300"
                    : "border-[#2A2A2E] bg-[#0D0D0F] text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {eje}
              </button>
            ))}
          </div>
        )}

        {preset === "manual" && capsulasManuales.length === 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[#2A2A2E] bg-[#0D0D0F] p-3 text-xs text-zinc-400">
            <span>
              Todavía no seleccionaste cápsulas manualmente desde Banco.
            </span>
            <button
              type="button"
              onClick={onIrABanco}
              className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
            >
              Ir a Banco
            </button>
          </div>
        )}

        {preset === "manual" && capsulasManuales.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] px-3 py-2 text-xs text-zinc-400">
            <span>
              Usando {capsulasManuales.length} cápsula(s) elegida(s) en Banco.
            </span>
            <button
              type="button"
              onClick={onLimpiarSeleccionManual}
              className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-200"
            >
              <X className="h-3 w-3" strokeWidth={1.75} />
              Limpiar selección
            </button>
          </div>
        )}

        {/* Consulta / Objetivo */}
        <div className="flex flex-col gap-2">
          <label
            htmlFor="consulta-informe-radar"
            className="text-xs font-semibold text-zinc-300"
          >
            Objetivo o consulta
          </label>
          <textarea
            id="consulta-informe-radar"
            rows={3}
            value={consulta}
            onChange={(e) => setConsulta(e.target.value)}
            placeholder="Ej: Armar propuesta de automatización con IA para comercio, o resumir cambios clave de ARCA y ERP..."
            className="w-full rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] p-3 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500/50"
          />
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {SUGERENCIAS_CONSULTA.map((sug) => (
              <button
                key={sug}
                type="button"
                onClick={() => setConsulta(sug)}
                className="shrink-0 rounded-lg border border-[#2A2A2E] bg-[#0D0D0F] px-2.5 py-1 text-[11px] text-zinc-400 transition-colors hover:border-zinc-600 hover:text-zinc-200"
              >
                {sug}
              </button>
            ))}
          </div>
        </div>

        {/* Botones Híbridos: 0 tokens vs Gemini */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            disabled={contextoActivo.length === 0}
            onClick={copiarPromptConContexto}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] px-4 text-xs font-semibold text-zinc-200 transition-colors hover:border-emerald-500/40 hover:text-emerald-300 disabled:opacity-50"
          >
            <Copy className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            Copiar Prompt + Contexto (0 tokens)
          </button>

          <button
            type="button"
            disabled={generando || contextoActivo.length === 0}
            onClick={() => void generarInformeConGemini()}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {generando ? "Generando informe..." : "Generar Informe Aquí"}
          </button>
        </div>

        {errorInforme && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {errorInforme}
          </div>
        )}
      </section>

      {/* 3. Resultado Renderizado en Markdown */}
      {informeMarkdown && (
        <section className="flex flex-col gap-3 rounded-2xl border border-[#2A2A2E] bg-[#141417] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222226] pb-3">
            <div>
              <h3 className="text-sm font-bold text-zinc-100">
                Informe generado
              </h3>
              {modeloUsado && (
                <span className="font-mono text-[11px] text-zinc-500">
                  Modelo: {modeloUsado} · {contextoActivo.length} fuente(s) en
                  contexto
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={copiarInforme}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] px-3 text-xs font-semibold text-zinc-200 hover:border-zinc-600"
              >
                <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                Copiar
              </button>
              <button
                type="button"
                onClick={descargarInformeMd}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                Descargar .md
              </button>
            </div>
          </div>

          <VisorMarkdown
            contenido={informeMarkdown}
            todosDocumentos={SIN_DOCS_BIBLIOTECA}
            onAbrirDocumento={NOOP_ABRIR_DOC}
          />
        </section>
      )}
    </div>
  );
};
