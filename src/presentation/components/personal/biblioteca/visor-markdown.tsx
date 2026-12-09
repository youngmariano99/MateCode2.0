"use client";

import React, { useState } from "react";
import { Icono } from "../../icons";
import {
  resolverDocumentoPorTitulo,
  slugEncabezado,
  type BibliotecaDocumento,
} from "../../../../domain/entidades/biblioteca-documento.entity";

interface VisorMarkdownProps {
  contenido: string;
  todosDocumentos: BibliotecaDocumento[];
  onAbrirDocumento: (id: string) => void;
  onCrearDesdeWikiLink?: (titulo: string) => void;
}

const BloqueCodigo: React.FC<{ lenguaje?: string; codigo: string }> = ({
  lenguaje,
  codigo,
}) => {
  const [copiado, setCopiado] = useState(false);

  const copiar = () => {
    void navigator.clipboard.writeText(codigo);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1500);
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-[#2A2A2E] bg-[#0B0B0D]">
      <div className="flex items-center justify-between border-b border-[#222226] px-3 py-1.5 text-[10px] text-zinc-500">
        <span className="font-mono uppercase">{lenguaje || "código"}</span>
        <button
          type="button"
          onClick={copiar}
          className="flex items-center gap-1 rounded px-1.5 py-0.5 text-zinc-400 transition-colors hover:bg-[#1E1E22] hover:text-zinc-200"
        >
          <Icono.Copy className="h-3 w-3" />
          {copiado ? "Copiado" : "Copiar"}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-zinc-200">
        <code>{codigo}</code>
      </pre>
    </div>
  );
};

/**
 * Renderiza sintaxis inline segura (sin dangerouslySetInnerHTML):
 * [[Wiki-link]] / [[Wiki-link|Alias]], [link](url), `code`, **negrita**, *cursiva*, ~~tachado~~.
 */
function renderInline(
  texto: string,
  todosDocumentos: BibliotecaDocumento[],
  onAbrirDocumento: (id: string) => void,
  onCrearDesdeWikiLink?: (titulo: string) => void
): React.ReactNode[] {
  const regex =
    /(\[\[([^[\]|]+?)(?:\|([^[\]]+?))?\]\]|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|~~([^~]+)~~|\*([^*]+)\*)/g;
  const nodos: React.ReactNode[] = [];
  let ultimoIndice = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(texto)) !== null) {
    if (match.index > ultimoIndice) {
      nodos.push(texto.slice(ultimoIndice, match.index));
    }

    if (match[2] !== undefined) {
      // [[Wiki-link]] o [[Wiki-link|Alias]]
      const destinoTitulo = match[2].trim();
      const etiqueta = (match[3] ?? match[2]).trim();
      const docDestino = resolverDocumentoPorTitulo(
        destinoTitulo,
        todosDocumentos
      );
      if (docDestino) {
        nodos.push(
          <button
            key={`wl-${keyIdx++}`}
            type="button"
            onClick={() => onAbrirDocumento(docDestino.id)}
            title={`Ir a "${docDestino.titulo}"`}
            className="mx-0.5 inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-xs font-medium text-emerald-300 transition-colors hover:border-emerald-400/60 hover:bg-emerald-500/20"
          >
            <Icono.Link className="h-3 w-3 shrink-0" />
            {etiqueta}
          </button>
        );
      } else {
        nodos.push(
          <button
            key={`wl-new-${keyIdx++}`}
            type="button"
            onClick={() => onCrearDesdeWikiLink?.(destinoTitulo)}
            title={`"${destinoTitulo}" todavía no existe — clic para crearlo`}
            className="mx-0.5 inline-flex items-center gap-1 rounded-md border border-dashed border-amber-500/40 bg-amber-500/5 px-1.5 py-0.5 text-xs text-amber-300/90 transition-colors hover:border-amber-400 hover:bg-amber-500/15"
          >
            <Icono.Plus className="h-3 w-3 shrink-0" />
            {etiqueta}
          </button>
        );
      }
    } else if (match[4] !== undefined && match[5] !== undefined) {
      // [texto](https://...)
      nodos.push(
        <a
          key={`a-${keyIdx++}`}
          href={match[5]}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 text-sky-400 underline decoration-sky-500/40 underline-offset-2 hover:text-sky-300"
        >
          {match[4]}
          <Icono.ExternalLink className="h-3 w-3 shrink-0" />
        </a>
      );
    } else if (match[6] !== undefined) {
      nodos.push(
        <code
          key={`c-${keyIdx++}`}
          className="rounded bg-[#222227] px-1.5 py-0.5 font-mono text-[12px] text-emerald-300"
        >
          {match[6]}
        </code>
      );
    } else if (match[7] !== undefined) {
      nodos.push(
        <strong key={`b-${keyIdx++}`} className="font-bold text-zinc-100">
          {match[7]}
        </strong>
      );
    } else if (match[8] !== undefined) {
      nodos.push(
        <del key={`s-${keyIdx++}`} className="text-zinc-500">
          {match[8]}
        </del>
      );
    } else if (match[9] !== undefined) {
      nodos.push(
        <em key={`i-${keyIdx++}`} className="text-zinc-200 italic">
          {match[9]}
        </em>
      );
    }

    ultimoIndice = regex.lastIndex;
  }

  if (ultimoIndice < texto.length) {
    nodos.push(texto.slice(ultimoIndice));
  }

  return nodos;
}

/**
 * Visor Markdown ligero, seguro y alineado al dark theme de MateCode 2.0.
 * Soporta encabezados con anclas (para TOC), listas, checklists, tablas,
 * bloques de código copiables, citas y [[Wiki-links]] navegables en 1 clic.
 */
export const VisorMarkdown: React.FC<VisorMarkdownProps> = ({
  contenido,
  todosDocumentos,
  onAbrirDocumento,
  onCrearDesdeWikiLink,
}) => {
  if (!contenido.trim()) {
    return (
      <p className="py-6 text-center text-xs text-zinc-500 italic">
        Este documento todavía no tiene contenido de texto. Tocá{" "}
        <span className="font-semibold text-zinc-300">Editar</span> para
        escribir o pegar tu manual en Markdown.
      </p>
    );
  }

  const lineas = contenido.replace(/\r\n/g, "\n").split("\n");
  const elementos: React.ReactNode[] = [];
  const conteoSlug = new Map<string, number>();

  const inline = (txt: string) =>
    renderInline(txt, todosDocumentos, onAbrirDocumento, onCrearDesdeWikiLink);

  let i = 0;
  let blockKey = 0;

  while (i < lineas.length) {
    const linea = lineas[i];
    const trimmed = linea.trim();

    // Línea vacía
    if (!trimmed) {
      i++;
      continue;
    }

    // Bloque de código cercado ```
    if (trimmed.startsWith("```")) {
      const lenguaje = trimmed.slice(3).trim();
      const buffer: string[] = [];
      i++;
      while (i < lineas.length && !lineas[i].trim().startsWith("```")) {
        buffer.push(lineas[i]);
        i++;
      }
      if (i < lineas.length) i++; // consumir cierre ```
      elementos.push(
        <BloqueCodigo
          key={`code-${blockKey++}`}
          lenguaje={lenguaje}
          codigo={buffer.join("\n")}
        />
      );
      continue;
    }

    // Separador horizontal
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      elementos.push(
        <hr key={`hr-${blockKey++}`} className="my-4 border-[#2A2A2E]" />
      );
      i++;
      continue;
    }

    // Encabezados # .. ####
    const matchH = linea.match(/^(#{1,4})\s+(.+?)\s*#*$/);
    if (matchH) {
      const nivel = matchH[1].length;
      const textoH = matchH[2].trim();
      const base = slugEncabezado(textoH) || "seccion";
      const rep = conteoSlug.get(base) ?? 0;
      conteoSlug.set(base, rep + 1);
      const id = `doc-h-${rep === 0 ? base : `${base}-${rep + 1}`}`;

      if (nivel === 1) {
        elementos.push(
          <h1
            key={`h-${blockKey++}`}
            id={id}
            className="mt-4 mb-2 border-b border-[#2A2A2E] pb-1.5 text-xl font-extrabold tracking-tight text-white first:mt-0"
          >
            {inline(textoH)}
          </h1>
        );
      } else if (nivel === 2) {
        elementos.push(
          <h2
            key={`h-${blockKey++}`}
            id={id}
            className="mt-5 mb-2 text-base font-bold text-emerald-300 first:mt-0"
          >
            {inline(textoH)}
          </h2>
        );
      } else if (nivel === 3) {
        elementos.push(
          <h3
            key={`h-${blockKey++}`}
            id={id}
            className="mt-4 mb-1.5 text-sm font-bold text-zinc-100"
          >
            {inline(textoH)}
          </h3>
        );
      } else {
        elementos.push(
          <h4
            key={`h-${blockKey++}`}
            id={id}
            className="mt-3 mb-1 text-xs font-bold tracking-wide text-zinc-300 uppercase"
          >
            {inline(textoH)}
          </h4>
        );
      }
      i++;
      continue;
    }

    // Cita >
    if (trimmed.startsWith(">")) {
      const citaLineas: string[] = [];
      while (i < lineas.length && lineas[i].trim().startsWith(">")) {
        citaLineas.push(lineas[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      elementos.push(
        <blockquote
          key={`bq-${blockKey++}`}
          className="my-3 rounded-r-lg border-l-2 border-emerald-500/60 bg-emerald-500/5 px-3 py-2 text-sm text-zinc-300 italic"
        >
          {citaLineas.map((l, idx) => (
            <p key={idx} className={idx > 0 ? "mt-1" : ""}>
              {inline(l)}
            </p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Tabla Markdown | col | col |
    if (
      trimmed.includes("|") &&
      i + 1 < lineas.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lineas[i + 1])
    ) {
      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());

      const headers = parseRow(lineas[i]);
      i += 2; // saltar header y separador
      const rows: string[][] = [];
      while (i < lineas.length && lineas[i].trim().includes("|")) {
        rows.push(parseRow(lineas[i]));
        i++;
      }

      elementos.push(
        <div
          key={`tbl-${blockKey++}`}
          className="my-3 overflow-x-auto rounded-xl border border-[#2A2A2E]"
        >
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-[#111114] text-zinc-300">
              <tr>
                {headers.map((h, idx) => (
                  <th
                    key={idx}
                    className="border-b border-[#2A2A2E] px-3 py-2 font-bold"
                  >
                    {inline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222226] text-zinc-300">
              {rows.map((r, rIdx) => (
                <tr key={rIdx} className="hover:bg-[#1E1E22]/50">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 align-top">
                      {inline(r[cIdx] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Lista con viñetas o checklist (- / *)
    if (/^\s*[-*+]\s+/.test(linea)) {
      const items: { texto: string; check?: boolean }[] = [];
      while (i < lineas.length && /^\s*[-*+]\s+/.test(lineas[i])) {
        const raw = lineas[i].replace(/^\s*[-*+]\s+/, "");
        const matchCheck = raw.match(/^\[( |x|X)\]\s+(.*)$/);
        if (matchCheck) {
          items.push({
            texto: matchCheck[2],
            check: matchCheck[1].toLowerCase() === "x",
          });
        } else {
          items.push({ texto: raw });
        }
        i++;
      }
      elementos.push(
        <ul
          key={`ul-${blockKey++}`}
          className="my-2.5 flex flex-col gap-1.5 pl-1 text-sm leading-relaxed text-zinc-300"
        >
          {items.map((it, idx) => (
            <li key={idx} className="flex items-start gap-2">
              {it.check !== undefined ? (
                <span
                  className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] ${
                    it.check
                      ? "border-emerald-500/60 bg-emerald-500/20 text-emerald-300"
                      : "border-zinc-600 bg-[#0D0D0F] text-transparent"
                  }`}
                >
                  ✓
                </span>
              ) : (
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400/70" />
              )}
              <span
                className={it.check ? "text-zinc-500 line-through" : undefined}
              >
                {inline(it.texto)}
              </span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Lista numerada (1. 2. ...)
    if (/^\s*\d+\.\s+/.test(linea)) {
      const items: string[] = [];
      while (i < lineas.length && /^\s*\d+\.\s+/.test(lineas[i])) {
        items.push(lineas[i].replace(/^\s*\d+\.\s+/, ""));
        i++;
      }
      elementos.push(
        <ol
          key={`ol-${blockKey++}`}
          className="my-2.5 flex list-decimal flex-col gap-1.5 pl-5 text-sm leading-relaxed text-zinc-300 marker:text-zinc-500"
        >
          {items.map((txt, idx) => (
            <li key={idx}>{inline(txt)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Párrafo normal (agrupa líneas contiguas que no inicien otro bloque)
    const parrafo: string[] = [];
    while (
      i < lineas.length &&
      lineas[i].trim() !== "" &&
      !lineas[i].trim().startsWith("```") &&
      !lineas[i].trim().startsWith(">") &&
      !/^#{1,4}\s+/.test(lineas[i]) &&
      !/^\s*[-*+]\s+/.test(lineas[i]) &&
      !/^\s*\d+\.\s+/.test(lineas[i]) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lineas[i].trim())
    ) {
      parrafo.push(lineas[i]);
      i++;
    }
    elementos.push(
      <p
        key={`p-${blockKey++}`}
        className="my-2 text-sm leading-relaxed text-zinc-300"
      >
        {inline(parrafo.join(" "))}
      </p>
    );
  }

  return <div className="flex flex-col">{elementos}</div>;
};
