"use client";

import React, { useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../../../offline/dexie/db";
import { Button } from "../../button";
import { Badge } from "../../badge";
import { Icono } from "../../icons";
import { useToast } from "../../../hooks/useToast";
import { GestionarBibliotecaUseCase } from "../../../../application/use-cases/personal/gestionar-biblioteca.use-case";
import {
  buscarDocumentosBiblioteca,
  calcularBacklinks,
  CATEGORIA_ETIQUETA_BIBLIOTECA,
  CATEGORIAS_BIBLIOTECA_DEFAULT,
  ETIQUETA_TIPO_DOCUMENTO,
  extraerEncabezadosMarkdown,
  extraerUrlPreviewDrive,
  extraerWikiLinks,
  normalizarClaveTexto,
  resolverDocumentoPorTitulo,
  type BibliotecaDocumento,
  type TipoDocumentoBiblioteca,
} from "../../../../domain/entidades/biblioteca-documento.entity";
import type { EtiquetaCatalogo } from "../../../../domain/entidades/contacto-frio.entity";
import type { Procedimiento } from "../../../../domain/entidades/procedimiento.entity";
import { VisorMarkdown } from "./visor-markdown";

const useCase = new GestionarBibliotecaUseCase();
const SIN_DOCS: BibliotecaDocumento[] = [];
const SIN_ETIQUETAS: EtiquetaCatalogo[] = [];
const SIN_SOPS: Procedimiento[] = [];

interface VistaBibliotecaProps {
  /** Ajusta alturas cuando se abre dentro del modal rápido en Oficina. */
  modoModal?: boolean;
  /** Permite abrir directamente un documento específico si viene desde otra vista. */
  documentoInicialId?: string;
}

export const VistaBiblioteca: React.FC<VistaBibliotecaProps> = ({
  modoModal = false,
  documentoInicialId,
}) => {
  const { mostrarToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Filtros
  const [busqueda, setBusqueda] = useState("");
  const [filtroTipo, setFiltroTipo] = useState<
    TipoDocumentoBiblioteca | "todos"
  >("todos");
  const [filtroCategoria, setFiltroCategoria] = useState<string>("todas");
  const [filtroTag, setFiltroTag] = useState<string | null>(null);
  const [soloFijados, setSoloFijados] = useState(false);

  // Creación inline de nueva categoría
  const [agregandoCategoria, setAgregandoCategoria] = useState(false);
  const [nuevaCategoriaTexto, setNuevaCategoriaTexto] = useState("");

  // Selección y navegación entre archivos
  const [seleccionadoId, setSeleccionadoId] = useState<string | null>(
    documentoInicialId ?? null
  );
  const [historialIds, setHistorialIds] = useState<string[]>([]);
  const [vistaMovil, setVistaMovil] = useState<"lista" | "lector">(
    documentoInicialId ? "lector" : "lista"
  );

  // Edición inline del documento activo
  const [editando, setEditando] = useState(false);
  const [borradorTitulo, setBorradorTitulo] = useState("");
  const [borradorContenido, setBorradorContenido] = useState("");
  const [borradorUrl, setBorradorUrl] = useState("");
  const [borradorAutor, setBorradorAutor] = useState("");
  const [nuevaEtiqueta, setNuevaEtiqueta] = useState("");
  const [mostrarUrlInput, setMostrarUrlInput] = useState(false);
  const [mostrarPreviewDrive, setMostrarPreviewDrive] = useState(false);
  const [confirmarBorradoId, setConfirmarBorradoId] = useState<string | null>(
    null
  );
  const [arrastrandoArchivo, setArrastrandoArchivo] = useState(false);

  // Queries reactivas Dexie
  const todosDocs =
    useLiveQuery(() =>
      db.biblioteca_documento.filter((d) => !d.eliminadoEn).toArray()
    ) ?? SIN_DOCS;

  const categoriasCustom =
    useLiveQuery(() =>
      db.catalogo_etiquetas
        .where("categoria")
        .equals(CATEGORIA_ETIQUETA_BIBLIOTECA)
        .toArray()
    ) ?? SIN_ETIQUETAS;

  const sops =
    useLiveQuery(() =>
      db.procedimiento.filter((p) => !p.eliminadoEn && p.activo).toArray()
    ) ?? SIN_SOPS;

  // Categorías combinadas (defaults + personalizadas + usadas en docs), sin duplicados
  const categoriasDisponibles = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const c of CATEGORIAS_BIBLIOTECA_DEFAULT) {
      mapa.set(normalizarClaveTexto(c), c);
    }
    for (const c of categoriasCustom) {
      const k = normalizarClaveTexto(c.etiqueta);
      if (k && !mapa.has(k)) mapa.set(k, c.etiqueta);
    }
    for (const d of todosDocs) {
      const k = normalizarClaveTexto(d.categoria);
      if (k && !mapa.has(k)) mapa.set(k, d.categoria);
    }
    return Array.from(mapa.values());
  }, [categoriasCustom, todosDocs]);

  // Tags globales con frecuencia
  const tagsDisponibles = useMemo(() => {
    const conteo = new Map<string, { label: string; n: number }>();
    for (const doc of todosDocs) {
      for (const t of doc.etiquetas) {
        const k = normalizarClaveTexto(t);
        const prev = conteo.get(k);
        if (prev) prev.n++;
        else conteo.set(k, { label: t, n: 1 });
      }
    }
    return Array.from(conteo.values()).sort((a, b) => b.n - a.n);
  }, [todosDocs]);

  // Resultados filtrados (full-text + tipo + categoría + tag + fijados)
  const resultados = useMemo(
    () =>
      buscarDocumentosBiblioteca(todosDocs, {
        consulta: busqueda,
        tipo: filtroTipo,
        categoria: filtroCategoria,
        etiqueta: filtroTag,
        soloFijados,
      }),
    [todosDocs, busqueda, filtroTipo, filtroCategoria, filtroTag, soloFijados]
  );

  // Documento activo derivado (si el seleccionado ya no existe, cae al primero visible)
  const docActivo = useMemo(() => {
    if (seleccionadoId) {
      const encontrado = todosDocs.find((d) => d.id === seleccionadoId);
      if (encontrado) return encontrado;
    }
    return resultados[0]?.documento ?? null;
  }, [seleccionadoId, todosDocs, resultados]);

  const encabezados = useMemo(
    () => (docActivo ? extraerEncabezadosMarkdown(docActivo.contenido) : []),
    [docActivo]
  );

  const infoDrive = useMemo(
    () => extraerUrlPreviewDrive(docActivo?.urlExterna),
    [docActivo?.urlExterna]
  );

  const backlinks = useMemo(
    () => (docActivo ? calcularBacklinks(docActivo, todosDocs) : []),
    [docActivo, todosDocs]
  );

  // Enlaces salientes (explícitos + wiki-links resueltos)
  const docsEnlazados = useMemo(() => {
    if (!docActivo) return [];
    const map = new Map<string, BibliotecaDocumento>();
    for (const relId of docActivo.documentosRelacionadosIds) {
      const found = todosDocs.find((d) => d.id === relId);
      if (found) map.set(found.id, found);
    }
    for (const tituloLink of extraerWikiLinks(docActivo.contenido)) {
      const found = resolverDocumentoPorTitulo(tituloLink, todosDocs);
      if (found && found.id !== docActivo.id) map.set(found.id, found);
    }
    return Array.from(map.values());
  }, [docActivo, todosDocs]);

  const otrosParaEnlazar = useMemo(() => {
    if (!docActivo) return [];
    const ya = new Set(docActivo.documentosRelacionadosIds);
    return todosDocs
      .filter((d) => d.id !== docActivo.id && !ya.has(d.id))
      .sort((a, b) => a.titulo.localeCompare(b.titulo));
  }, [docActivo, todosDocs]);

  const guardarBorradorSiHaceFalta = async () => {
    if (!editando || !docActivo) return;
    const tituloLimpio = borradorTitulo.trim() || docActivo.titulo;
    const cambio =
      tituloLimpio !== docActivo.titulo ||
      borradorContenido !== docActivo.contenido ||
      (borradorUrl.trim() || undefined) !== docActivo.urlExterna ||
      (borradorAutor.trim() || undefined) !== docActivo.autorFuente;

    if (!cambio) return;
    const res = await useCase.actualizarDocumento(docActivo.id, {
      titulo: tituloLimpio,
      contenido: borradorContenido,
      urlExterna: borradorUrl.trim() || null,
      autorFuente: borradorAutor.trim() || null,
    });
    if (!res.ok) {
      mostrarToast(res.error!.mensaje, "error");
    }
  };

  const abrirDocumento = async (id: string, registrarEnHistorial = false) => {
    if (docActivo && docActivo.id === id) {
      setVistaMovil("lector");
      return;
    }
    await guardarBorradorSiHaceFalta();
    if (registrarEnHistorial && docActivo) {
      setHistorialIds((prev) => [...prev.slice(-9), docActivo.id]);
    }
    setSeleccionadoId(id);
    setVistaMovil("lector");
    setEditando(false);
    setMostrarPreviewDrive(false);
    setMostrarUrlInput(false);
    setConfirmarBorradoId(null);
  };

  const volverAnterior = async () => {
    if (historialIds.length === 0) return;
    await guardarBorradorSiHaceFalta();
    const anteriorId = historialIds[historialIds.length - 1];
    setHistorialIds((prev) => prev.slice(0, -1));
    setSeleccionadoId(anteriorId);
    setEditando(false);
    setMostrarPreviewDrive(false);
  };

  const entrarAEdicion = (doc: BibliotecaDocumento) => {
    setBorradorTitulo(doc.titulo);
    setBorradorContenido(doc.contenido);
    setBorradorUrl(doc.urlExterna ?? "");
    setBorradorAutor(doc.autorFuente ?? "");
    setEditando(true);
  };

  const terminarEdicion = async () => {
    await guardarBorradorSiHaceFalta();
    setEditando(false);
    mostrarToast("Documento guardado.", "exito");
  };

  const crearNuevo = async (tituloInicial?: string) => {
    await guardarBorradorSiHaceFalta();
    const tipoNuevo: TipoDocumentoBiblioteca =
      filtroTipo === "todos" ? "manual" : filtroTipo;
    const categoriaNueva =
      filtroCategoria === "todas" ? "Personal" : filtroCategoria;

    const res = await useCase.crearDocumento({
      titulo: tituloInicial?.trim() || "Nuevo documento",
      tipo: tipoNuevo,
      categoria: categoriaNueva,
      etiquetas: filtroTag ? [filtroTag] : [],
      contenido: tituloInicial?.trim() ? `# ${tituloInicial.trim()}\n\n` : "",
      formatoOrigen: "markdown",
    });
    if (!res.ok) {
      mostrarToast(res.error!.mensaje, "error");
      return;
    }
    if (tituloInicial && docActivo) {
      setHistorialIds((prev) => [...prev.slice(-9), docActivo.id]);
    }
    setSeleccionadoId(res.valor.id);
    setVistaMovil("lector");
    entrarAEdicion(res.valor);
    mostrarToast(
      tituloInicial ? `Creado "${res.valor.titulo}".` : "Documento creado.",
      "exito"
    );
  };

  const procesarArchivosSubidos = async (fileList: FileList | File[]) => {
    const lista = Array.from(fileList).filter((f) =>
      /\.(md|markdown|txt)$/i.test(f.name)
    );
    if (lista.length === 0) {
      mostrarToast(
        "Solo se admiten archivos .md o .txt (para PDF usá el enlace de Google Drive).",
        "error"
      );
      return;
    }
    const leidos = await Promise.all(
      lista.map(async (f) => ({
        nombre: f.name,
        texto: await f.text(),
      }))
    );

    const res = await useCase.importarArchivos(leidos, {
      tipo: filtroTipo === "todos" ? "manual" : filtroTipo,
      categoria: filtroCategoria === "todas" ? "Personal" : filtroCategoria,
      etiquetas: filtroTag ? [filtroTag] : [],
    });

    if (!res.ok) {
      mostrarToast(res.error!.mensaje, "error");
      return;
    }

    const { creados, actualizados } = res.valor;
    const primero = creados[0] ?? actualizados[0];
    if (primero) {
      setSeleccionadoId(primero.id);
      setVistaMovil("lector");
      setEditando(false);
    }
    const partes: string[] = [];
    if (creados.length > 0) partes.push(`${creados.length} importado(s)`);
    if (actualizados.length > 0)
      partes.push(`${actualizados.length} actualizado(s)`);
    mostrarToast(`Listo: ${partes.join(" · ")}.`, "exito");
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setArrastrandoArchivo(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void procesarArchivosSubidos(e.dataTransfer.files);
    }
  };

  const handleCrearCategoria = async () => {
    const nombre = nuevaCategoriaTexto.trim();
    if (!nombre) {
      setAgregandoCategoria(false);
      return;
    }
    const res = await useCase.crearCategoriaPersonalizada(nombre);
    if (!res.ok) {
      mostrarToast(res.error!.mensaje, "error");
      return;
    }
    setNuevaCategoriaTexto("");
    setAgregandoCategoria(false);
    setFiltroCategoria(res.valor);
    mostrarToast(`Categoría "${res.valor}" agregada.`, "exito");
  };

  const agregarEtiquetaInline = async (doc: BibliotecaDocumento) => {
    const partes = nuevaEtiqueta
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (partes.length === 0) return;
    const res = await useCase.actualizarDocumento(doc.id, {
      etiquetas: [...doc.etiquetas, ...partes],
    });
    if (res.ok) setNuevaEtiqueta("");
    else mostrarToast(res.error!.mensaje, "error");
  };

  const quitarEtiquetaInline = async (
    doc: BibliotecaDocumento,
    tag: string
  ) => {
    await useCase.actualizarDocumento(doc.id, {
      etiquetas: doc.etiquetas.filter((t) => t !== tag),
    });
  };

  const insertarWikiLinkEnEditor = (tituloDestino: string) => {
    if (!tituloDestino) return;
    const insercion = `[[${tituloDestino}]]`;
    const el = textareaRef.current;
    if (!el) {
      setBorradorContenido((prev) => `${prev}${prev ? "\n" : ""}${insercion}`);
      return;
    }
    const start = el.selectionStart ?? borradorContenido.length;
    const end = el.selectionEnd ?? borradorContenido.length;
    const siguiente =
      borradorContenido.slice(0, start) +
      insercion +
      borradorContenido.slice(end);
    setBorradorContenido(siguiente);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + insercion.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const descargarMarkdown = (doc: BibliotecaDocumento) => {
    const blob = new Blob([doc.contenido], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const slug = doc.titulo
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, "-")
      .replace(/^-|-$/g, "");
    a.download = `${slug || "documento"}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copiarMarkdown = (doc: BibliotecaDocumento) => {
    void navigator.clipboard.writeText(doc.contenido);
    mostrarToast("Contenido copiado al portapapeles.", "exito");
  };

  const eliminarActual = async (id: string) => {
    const res = await useCase.eliminarDocumento(id);
    if (!res.ok) {
      mostrarToast(res.error!.mensaje, "error");
      return;
    }
    setConfirmarBorradoId(null);
    setEditando(false);
    setSeleccionadoId(null);
    mostrarToast("Documento eliminado.", "exito");
  };

  const docAnterior =
    historialIds.length > 0
      ? todosDocs.find((d) => d.id === historialIds[historialIds.length - 1])
      : null;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!arrastrandoArchivo) setArrastrandoArchivo(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setArrastrandoArchivo(false);
      }}
      onDrop={handleDrop}
      className="relative flex flex-col gap-3"
    >
      {/* Overlay de Drag & Drop */}
      {arrastrandoArchivo && (
        <div
          onDragLeave={() => setArrastrandoArchivo(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs"
        >
          <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-emerald-400 bg-[#121215] px-10 py-8 text-center">
            <Icono.Upload className="h-8 w-8 text-emerald-400" />
            <p className="text-sm font-bold text-white">
              Soltá tus archivos .md o .txt acá
            </p>
            <p className="text-xs text-zinc-400">
              Se importan al instante en tu Biblioteca (sin duplicar si ya
              existen).
            </p>
          </div>
        </div>
      )}

      {/* Input oculto para subir múltiples .md/.txt */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".md,.markdown,.txt,text/markdown,text/plain"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void procesarArchivosSubidos(e.target.files);
            e.target.value = "";
          }
        }}
      />

      {/* Barra Superior Compacta: Buscador + Tipo + Acciones 1 clic */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#2A2A2E] bg-[#18181B] p-2.5">
        <div className="relative w-full min-w-0 flex-1 sm:min-w-[200px]">
          <Icono.Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar en títulos, etiquetas o texto adentro de los manuales..."
            className="w-full rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] py-1.5 pr-7 pl-8 text-xs text-zinc-200 placeholder-zinc-500 outline-none focus:border-emerald-500/50"
          />
          {busqueda && (
            <button
              type="button"
              onClick={() => setBusqueda("")}
              className="absolute top-1/2 right-2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
            >
              <Icono.Close className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Filtro de Tipo (Manuales / Bibliografía) */}
        <div className="flex items-center rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] p-0.5 text-[11px]">
          {(
            [
              ["todos", "Todos"],
              ["manual", "Manuales"],
              ["bibliografia", "Bibliografía"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFiltroTipo(val)}
              className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                filtroTipo === val
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Toggle Solo Fijados */}
        <button
          type="button"
          onClick={() => setSoloFijados((v) => !v)}
          title="Ver solo fijados"
          className={`flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
            soloFijados
              ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
              : "border-[#2A2A2E] bg-[#0D0D0F] text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Icono.Star className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Fijados</span>
        </button>

        {/* Acciones directas */}
        <Button
          size="sm"
          variant="outline"
          onClick={() => fileInputRef.current?.click()}
          icono={<Icono.Upload className="h-3.5 w-3.5" />}
        >
          Subir .md / .txt
        </Button>
        <Button
          size="sm"
          onClick={() => void crearNuevo()}
          icono={<Icono.Plus className="h-3.5 w-3.5" />}
        >
          Nuevo
        </Button>
      </div>

      {/* Franja de Categorías (con + inline) y Tags rápidos */}
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFiltroCategoria("todas")}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              filtroCategoria === "todas"
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                : "border-[#2A2A2E] bg-[#18181B] text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Todas ({todosDocs.length})
          </button>
          {categoriasDisponibles.map((cat) => {
            const activa =
              normalizarClaveTexto(filtroCategoria) ===
              normalizarClaveTexto(cat);
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setFiltroCategoria(activa ? "todas" : cat)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  activa
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                    : "border-[#2A2A2E] bg-[#18181B] text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {cat}
              </button>
            );
          })}

          {agregandoCategoria ? (
            <div className="flex items-center gap-1">
              <input
                type="text"
                autoFocus
                value={nuevaCategoriaTexto}
                onChange={(e) => setNuevaCategoriaTexto(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleCrearCategoria();
                  if (e.key === "Escape") {
                    setAgregandoCategoria(false);
                    setNuevaCategoriaTexto("");
                  }
                }}
                placeholder="Nueva categoría..."
                className="w-32 rounded-lg border border-emerald-500/50 bg-[#0D0D0F] px-2 py-0.5 text-[11px] text-zinc-100 outline-none"
              />
              <button
                type="button"
                onClick={() => void handleCrearCategoria()}
                className="rounded-lg bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/30"
              >
                OK
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAgregandoCategoria(true)}
              className="flex items-center gap-1 rounded-lg border border-dashed border-[#323238] px-2 py-1 text-[11px] text-zinc-400 transition-colors hover:border-emerald-500/50 hover:text-emerald-300"
            >
              <Icono.Plus className="h-3 w-3" />
              Categoría
            </button>
          )}
        </div>

        {/* Tags más usados (solo aparece si ya hay etiquetas cargadas) */}
        {tagsDisponibles.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 text-[11px]">
            <Icono.Tag className="mr-0.5 h-3 w-3 text-zinc-500" />
            {tagsDisponibles.slice(0, 14).map((t) => {
              const activo =
                filtroTag !== null &&
                normalizarClaveTexto(filtroTag) ===
                  normalizarClaveTexto(t.label);
              return (
                <button
                  key={t.label}
                  type="button"
                  onClick={() => setFiltroTag(activo ? null : t.label)}
                  className={`rounded-md px-2 py-0.5 transition-colors ${
                    activo
                      ? "bg-sky-500/25 font-semibold text-sky-300"
                      : "bg-[#18181B] text-zinc-400 hover:bg-[#222227] hover:text-zinc-200"
                  }`}
                >
                  #{t.label}
                </button>
              );
            })}
            {filtroTag && (
              <button
                type="button"
                onClick={() => setFiltroTag(null)}
                className="ml-1 text-[10px] text-zinc-500 hover:text-zinc-300"
              >
                Limpiar tag
              </button>
            )}
          </div>
        )}
      </div>

      {/* Layout Master-Detail en 2 Columnas (en móvil alterna Lista ↔ Lector en 1 tap) */}
      <div
        className={`grid grid-cols-1 gap-3 lg:grid-cols-12 ${
          modoModal ? "min-h-[55dvh]" : "min-h-[64dvh]"
        }`}
      >
        {/* Columna Izquierda: Listado Compacto */}
        <div
          className={`${
            vistaMovil === "lector" && docActivo ? "hidden lg:flex" : "flex"
          } flex-col gap-1.5 overflow-y-auto rounded-2xl border border-[#2A2A2E] bg-[#141417] p-2 lg:col-span-4 ${
            modoModal ? "max-h-[64dvh]" : "max-h-[72dvh]"
          }`}
        >
          {resultados.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
              <Icono.BookOpen className="h-7 w-7 text-zinc-600" />
              <p className="text-xs font-semibold text-zinc-400">
                {todosDocs.length === 0
                  ? "Tu biblioteca está vacía"
                  : "No hay documentos con esos filtros"}
              </p>
              <p className="text-[11px] text-zinc-500">
                {todosDocs.length === 0
                  ? "Arrastrá tus archivos .md / .txt acá o tocá «Nuevo» para arrancar."
                  : "Probá limpiar la búsqueda o cambiar la categoría."}
              </p>
            </div>
          ) : (
            resultados.map(({ documento: doc, extractoCoincidencia }) => {
              const seleccionado = docActivo?.id === doc.id;
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => void abrirDocumento(doc.id)}
                  className={`group flex flex-col gap-1 rounded-xl border p-2.5 text-left transition-all ${
                    seleccionado
                      ? "border-emerald-500/50 bg-emerald-500/10"
                      : "border-transparent bg-[#18181B] hover:border-[#2E2E34] hover:bg-[#1C1C20]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`line-clamp-1 text-xs font-bold ${
                        seleccionado ? "text-emerald-300" : "text-zinc-100"
                      }`}
                    >
                      {doc.titulo}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      {doc.urlExterna && (
                        <span
                          title="Tiene enlace externo / Drive"
                          className="text-sky-400"
                        >
                          <Icono.ExternalLink className="h-3 w-3" />
                        </span>
                      )}
                      {doc.fijado && (
                        <Icono.Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-500">
                    <span
                      className={
                        doc.tipo === "manual"
                          ? "font-semibold text-emerald-400/90"
                          : "font-semibold text-sky-400/90"
                      }
                    >
                      {doc.tipo === "manual" ? "Manual" : "Biblio"}
                    </span>
                    <span>·</span>
                    <span className="text-zinc-400">{doc.categoria}</span>
                    {doc.etiquetas.slice(0, 2).map((t) => (
                      <span
                        key={t}
                        className="rounded bg-[#0D0D0F] px-1.5 py-0.5 text-zinc-400"
                      >
                        #{t}
                      </span>
                    ))}
                    {doc.etiquetas.length > 2 && (
                      <span>+{doc.etiquetas.length - 2}</span>
                    )}
                  </div>

                  {extractoCoincidencia && (
                    <p className="line-clamp-2 rounded bg-[#0D0D0F]/70 px-2 py-1 text-[10px] text-zinc-400">
                      {extractoCoincidencia}
                    </p>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Columna Derecha: Visor / Editor Inline */}
        <div
          className={`${
            vistaMovil === "lista" && resultados.length > 0
              ? "hidden lg:flex"
              : "flex"
          } flex-col overflow-hidden rounded-2xl border border-[#2A2A2E] bg-[#18181B] lg:col-span-8 ${
            modoModal ? "max-h-[64dvh]" : "max-h-[76dvh] lg:max-h-[74dvh]"
          }`}
        >
          {!docActivo ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <Icono.BookOpen className="h-10 w-10 text-zinc-700" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-zinc-300">
                  Seleccioná un documento o arrastrá un archivo .md / .txt
                </p>
                <p className="max-w-md text-xs text-zinc-500">
                  Guardá acá tus manuales operativos, procedimientos largos y
                  bibliografía. Podés enlazar documentos entre sí escribiendo{" "}
                  <code className="rounded bg-[#0D0D0F] px-1.5 py-0.5 text-emerald-300">
                    [[Nombre del manual]]
                  </code>{" "}
                  y vincular PDFs de Google Drive sin llenar tu base de datos.
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  icono={<Icono.Upload className="h-3.5 w-3.5" />}
                >
                  Importar .md / .txt
                </Button>
                <Button
                  size="sm"
                  onClick={() => void crearNuevo()}
                  icono={<Icono.Plus className="h-3.5 w-3.5" />}
                >
                  Crear manual
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* Header del Documento + Acciones 1 clic */}
              <div className="flex flex-col gap-2 border-b border-[#2A2A2E] bg-[#141417] p-3">
                {/* Navegación móvil volver a lista + breadcrumb wiki-link */}
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      void guardarBorradorSiHaceFalta().then(() =>
                        setVistaMovil("lista")
                      );
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#2A2A2E] bg-[#0D0D0F] px-2.5 py-1 text-xs font-semibold text-zinc-300 hover:border-emerald-500/40 hover:text-emerald-300 lg:hidden"
                  >
                    <Icono.ArrowLeft className="h-3.5 w-3.5" />
                    Lista ({resultados.length})
                  </button>

                  {docAnterior && (
                    <button
                      type="button"
                      onClick={() => void volverAnterior()}
                      className="flex w-fit items-center gap-1 text-[11px] font-semibold text-sky-400 hover:text-sky-300"
                    >
                      <Icono.ArrowLeft className="h-3 w-3" />
                      Volver a &ldquo;{docAnterior.titulo}&rdquo;
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {editando ? (
                    <input
                      type="text"
                      value={borradorTitulo}
                      onChange={(e) => setBorradorTitulo(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "s" && (e.ctrlKey || e.metaKey)) {
                          e.preventDefault();
                          void terminarEdicion();
                        }
                      }}
                      placeholder="Título del documento"
                      className="w-full min-w-0 flex-1 rounded-lg border border-emerald-500/40 bg-[#0D0D0F] px-2.5 py-1 text-base font-extrabold text-white outline-none sm:min-w-[200px]"
                    />
                  ) : (
                    <h2
                      onDoubleClick={() => entrarAEdicion(docActivo)}
                      title="Doble clic para editar"
                      className="cursor-text text-base font-extrabold tracking-tight text-white"
                    >
                      {docActivo.titulo}
                    </h2>
                  )}

                  {/* Botonera minimalista */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void useCase.alternarFijado(docActivo.id)}
                      title={docActivo.fijado ? "Desfijar" : "Fijar arriba"}
                      className={`rounded-lg border p-1.5 transition-colors ${
                        docActivo.fijado
                          ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                          : "border-[#2A2A2E] bg-[#0D0D0F] text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      <Icono.Star
                        className={`h-3.5 w-3.5 ${docActivo.fijado ? "fill-amber-400" : ""}`}
                      />
                    </button>

                    {editando ? (
                      <Button
                        size="sm"
                        onClick={() => void terminarEdicion()}
                        icono={<Icono.Check className="h-3.5 w-3.5" />}
                      >
                        Guardar
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => entrarAEdicion(docActivo)}
                        icono={<Icono.Edit className="h-3.5 w-3.5" />}
                      >
                        Editar
                      </Button>
                    )}

                    <button
                      type="button"
                      onClick={() => copiarMarkdown(docActivo)}
                      title="Copiar texto Markdown"
                      className="rounded-lg border border-[#2A2A2E] bg-[#0D0D0F] p-1.5 text-zinc-400 hover:text-zinc-200"
                    >
                      <Icono.Copy className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => descargarMarkdown(docActivo)}
                      title="Descargar como .md"
                      className="rounded-lg border border-[#2A2A2E] bg-[#0D0D0F] p-1.5 text-zinc-400 hover:text-zinc-200"
                    >
                      <Icono.Download className="h-3.5 w-3.5" />
                    </button>

                    {confirmarBorradoId === docActivo.id ? (
                      <div className="flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/10 px-2 py-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => void eliminarActual(docActivo.id)}
                          className="font-bold text-red-400 hover:text-red-300"
                        >
                          Confirmar
                        </button>
                        <span className="text-zinc-600">|</span>
                        <button
                          type="button"
                          onClick={() => setConfirmarBorradoId(null)}
                          className="text-zinc-400 hover:text-zinc-200"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmarBorradoId(docActivo.id)}
                        title="Eliminar documento"
                        className="rounded-lg border border-[#2A2A2E] bg-[#0D0D0F] p-1.5 text-zinc-500 hover:border-red-500/40 hover:text-red-400"
                      >
                        <Icono.Trash className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Metadatos Inline: Tipo, Categoría, Tags, Drive Link, SOP */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {/* Toggle rápido Tipo */}
                  <button
                    type="button"
                    onClick={() =>
                      void useCase.actualizarDocumento(docActivo.id, {
                        tipo:
                          docActivo.tipo === "manual"
                            ? "bibliografia"
                            : "manual",
                      })
                    }
                    title="Clic para cambiar entre Manual y Bibliografía"
                    className={`rounded-md border px-2 py-0.5 font-semibold transition-colors ${
                      docActivo.tipo === "manual"
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-sky-500/40 bg-sky-500/15 text-sky-300"
                    }`}
                  >
                    {ETIQUETA_TIPO_DOCUMENTO[docActivo.tipo]}
                  </button>

                  {/* Selector rápido de Categoría */}
                  <select
                    value={docActivo.categoria}
                    onChange={(e) =>
                      void useCase.actualizarDocumento(docActivo.id, {
                        categoria: e.target.value,
                      })
                    }
                    aria-label="Categoría del documento"
                    className="rounded-md border border-[#2A2A2E] bg-[#0D0D0F] px-2 py-0.5 text-[11px] font-medium text-zinc-200 outline-none focus:border-emerald-500/50"
                  >
                    {categoriasDisponibles.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>

                  {/* Selector opcional de SOP vinculado */}
                  {sops.length > 0 && (
                    <select
                      value={docActivo.procedimientoId ?? ""}
                      onChange={(e) =>
                        void useCase.actualizarDocumento(docActivo.id, {
                          procedimientoId: e.target.value || null,
                        })
                      }
                      aria-label="SOP vinculado"
                      className="max-w-[165px] rounded-md border border-[#2A2A2E] bg-[#0D0D0F] px-2 py-0.5 text-[11px] text-purple-300 outline-none focus:border-purple-500/50"
                    >
                      <option value="">Sin SOP vinculado</option>
                      {sops.map((s) => (
                        <option key={s.id} value={s.id}>
                          SOP: {s.titulo}
                        </option>
                      ))}
                    </select>
                  )}

                  {/* Botón rápido para agregar/editar link de Drive / PDF */}
                  {!editando && (
                    <button
                      type="button"
                      onClick={() => {
                        setBorradorUrl(docActivo.urlExterna ?? "");
                        setMostrarUrlInput((v) => !v);
                      }}
                      className="flex items-center gap-1 rounded-md border border-[#2A2A2E] bg-[#0D0D0F] px-2 py-0.5 text-zinc-400 hover:border-sky-500/40 hover:text-sky-300"
                    >
                      <Icono.ExternalLink className="h-3 w-3" />
                      {docActivo.urlExterna
                        ? "Editar Drive/PDF"
                        : "+ Link Drive/PDF"}
                    </button>
                  )}

                  {/* Chips de etiquetas + input inline */}
                  {docActivo.etiquetas.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-md bg-[#222227] px-2 py-0.5 text-zinc-300"
                    >
                      #{tag}
                      <button
                        type="button"
                        onClick={() =>
                          void quitarEtiquetaInline(docActivo, tag)
                        }
                        className="text-zinc-500 hover:text-red-400"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  <input
                    type="text"
                    value={nuevaEtiqueta}
                    onChange={(e) => setNuevaEtiqueta(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === ",") {
                        e.preventDefault();
                        void agregarEtiquetaInline(docActivo);
                      }
                    }}
                    placeholder="+ etiqueta (Enter)"
                    className="w-28 rounded-md border border-dashed border-[#323238] bg-transparent px-2 py-0.5 text-[11px] text-zinc-300 placeholder-zinc-600 outline-none focus:border-sky-500/50"
                  />
                </div>

                {/* Input inline rápido para Link Drive / PDF (en modo lectura) */}
                {mostrarUrlInput && !editando && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <input
                      type="url"
                      autoFocus
                      value={borradorUrl}
                      onChange={(e) => setBorradorUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          void useCase
                            .actualizarDocumento(docActivo.id, {
                              urlExterna: borradorUrl.trim() || null,
                            })
                            .then((res) => {
                              if (res.ok) {
                                setMostrarUrlInput(false);
                                mostrarToast("Enlace actualizado.", "exito");
                              } else {
                                mostrarToast(res.error!.mensaje, "error");
                              }
                            });
                        }
                        if (e.key === "Escape") setMostrarUrlInput(false);
                      }}
                      placeholder="Pegá el enlace de Google Drive (PDF/Doc) o URL..."
                      className="flex-1 rounded-lg border border-sky-500/40 bg-[#0D0D0F] px-2.5 py-1 text-xs text-zinc-200 outline-none"
                    />
                    <Button
                      size="sm"
                      onClick={() =>
                        void useCase
                          .actualizarDocumento(docActivo.id, {
                            urlExterna: borradorUrl.trim() || null,
                          })
                          .then((res) => {
                            if (res.ok) {
                              setMostrarUrlInput(false);
                              mostrarToast("Enlace actualizado.", "exito");
                            } else {
                              mostrarToast(res.error!.mensaje, "error");
                            }
                          })
                      }
                    >
                      Guardar link
                    </Button>
                  </div>
                )}

                {/* Barra de Google Drive / PDF cuando el documento tiene urlExterna */}
                {docActivo.urlExterna && !editando && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-xs">
                    <div className="flex items-center gap-2 text-sky-300">
                      <Icono.FileText className="h-3.5 w-3.5 shrink-0" />
                      <span className="font-semibold">
                        Archivo en {infoDrive.etiqueta}
                      </span>
                      {docActivo.autorFuente && (
                        <span className="text-[11px] text-zinc-400">
                          · {docActivo.autorFuente}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {infoDrive.esEmbeddable && (
                        <button
                          type="button"
                          onClick={() => setMostrarPreviewDrive((v) => !v)}
                          className="rounded-lg bg-sky-500/20 px-2.5 py-1 text-[11px] font-bold text-sky-200 transition-colors hover:bg-sky-500/30"
                        >
                          {mostrarPreviewDrive
                            ? "Ocultar visor"
                            : "Leer aquí (embebido)"}
                        </button>
                      )}
                      <a
                        href={docActivo.urlExterna}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 rounded-lg border border-sky-500/30 px-2 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/20"
                      >
                        Abrir ↗
                      </a>
                    </div>
                  </div>
                )}
              </div>

              {/* Cuerpo Scrolleable: Visor Drive + TOC + Markdown o Editor */}
              <div className="flex-1 overflow-y-auto p-4">
                {/* Visor embebido Google Drive / PDF */}
                {mostrarPreviewDrive && infoDrive.previewUrl && !editando && (
                  <div className="mb-4 overflow-hidden rounded-xl border border-[#2A2A2E] bg-[#0B0B0D]">
                    <iframe
                      src={infoDrive.previewUrl}
                      title={`Visor ${docActivo.titulo}`}
                      className="h-[62dvh] w-full sm:h-[480px]"
                      allow="autoplay"
                    />
                  </div>
                )}

                {editando ? (
                  <div className="flex flex-col gap-2.5">
                    {/* Campos opcionales inline: Link Drive + Autor/Fuente */}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="url"
                        value={borradorUrl}
                        onChange={(e) => setBorradorUrl(e.target.value)}
                        placeholder="Link de Google Drive / PDF (opcional)"
                        className="rounded-lg border border-[#2A2A2E] bg-[#0D0D0F] px-2.5 py-1.5 text-xs text-zinc-200 placeholder-zinc-500 outline-none focus:border-sky-500/50"
                      />
                      <input
                        type="text"
                        value={borradorAutor}
                        onChange={(e) => setBorradorAutor(e.target.value)}
                        placeholder="Autor o fuente bibliográfica (opcional)"
                        className="rounded-lg border border-[#2A2A2E] bg-[#0D0D0F] px-2.5 py-1.5 text-xs text-zinc-200 placeholder-zinc-500 outline-none focus:border-emerald-500/50"
                      />
                    </div>

                    {/* Mini toolbar de editor: insertar [[Wiki-link]] en 1 clic */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2A2A2E] bg-[#111114] px-2.5 py-1.5 text-[11px]">
                      <span className="text-zinc-500">
                        Markdown · Usá{" "}
                        <code className="text-emerald-300">[[Título]]</code>{" "}
                        para enlazar otro documento ·{" "}
                        <kbd className="rounded bg-[#1E1E22] px-1 text-zinc-400">
                          Ctrl+S
                        </kbd>{" "}
                        para guardar
                      </span>
                      {todosDocs.length > 1 && (
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            insertarWikiLinkEnEditor(e.target.value);
                            e.target.value = "";
                          }}
                          className="rounded-md border border-[#2A2A2E] bg-[#0D0D0F] px-2 py-0.5 text-[11px] text-emerald-300 outline-none"
                        >
                          <option value="">+ Insertar [[enlace a doc]]</option>
                          {todosDocs
                            .filter((d) => d.id !== docActivo.id)
                            .sort((a, b) => a.titulo.localeCompare(b.titulo))
                            .map((d) => (
                              <option key={d.id} value={d.titulo}>
                                {d.titulo}
                              </option>
                            ))}
                        </select>
                      )}
                    </div>

                    <textarea
                      ref={textareaRef}
                      rows={modoModal ? 14 : 18}
                      value={borradorContenido}
                      onChange={(e) => setBorradorContenido(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "s" && (e.ctrlKey || e.metaKey)) {
                          e.preventDefault();
                          void terminarEdicion();
                        }
                      }}
                      placeholder="# Título&#10;&#10;Escribí o pegá acá tu manual, guía o apuntes en Markdown..."
                      className="w-full resize-y rounded-xl border border-[#2A2A2E] bg-[#0D0D0F] p-3 font-mono text-xs leading-relaxed text-zinc-200 placeholder-zinc-600 outline-none focus:border-emerald-500/50"
                    />
                  </div>
                ) : (
                  <>
                    {/* Índice rápido (TOC) cuando el manual tiene 2+ secciones */}
                    {encabezados.length >= 2 && (
                      <div className="mb-4 flex flex-wrap items-center gap-1.5 rounded-xl border border-[#25252A] bg-[#121215] px-3 py-2 text-[11px]">
                        <span className="font-bold text-zinc-500">Índice:</span>
                        {encabezados.map((h) => (
                          <button
                            key={h.slug}
                            type="button"
                            onClick={() => {
                              const el = document.getElementById(
                                `doc-h-${h.slug}`
                              );
                              el?.scrollIntoView({ behavior: "smooth" });
                            }}
                            className="rounded-md bg-[#1C1C21] px-2 py-0.5 text-zinc-300 transition-colors hover:bg-emerald-500/20 hover:text-emerald-300"
                          >
                            {h.texto}
                          </button>
                        ))}
                      </div>
                    )}

                    <VisorMarkdown
                      contenido={docActivo.contenido}
                      todosDocumentos={todosDocs}
                      onAbrirDocumento={(id) => void abrirDocumento(id, true)}
                      onCrearDesdeWikiLink={(titulo) => void crearNuevo(titulo)}
                    />
                  </>
                )}
              </div>

              {/* Pie: Red de Enlaces entre Documentos + Backlinks Automáticos */}
              <div className="flex flex-col gap-2 border-t border-[#2A2A2E] bg-[#121215] px-3 py-2.5 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="flex items-center gap-1 font-bold text-zinc-400">
                    <Icono.Link className="h-3 w-3 text-emerald-400" />
                    Enlazados:
                  </span>
                  {docsEnlazados.map((rel) => {
                    const esExplicito =
                      docActivo.documentosRelacionadosIds.includes(rel.id);
                    return (
                      <span
                        key={rel.id}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-300"
                      >
                        <button
                          type="button"
                          onClick={() => void abrirDocumento(rel.id, true)}
                          className="font-medium hover:underline"
                        >
                          {rel.titulo}
                        </button>
                        {esExplicito && (
                          <button
                            type="button"
                            title="Quitar enlace"
                            onClick={() =>
                              void useCase.desenlazarDocumento(
                                docActivo.id,
                                rel.id
                              )
                            }
                            className="text-emerald-400/60 hover:text-red-400"
                          >
                            ×
                          </button>
                        )}
                      </span>
                    );
                  })}

                  {otrosParaEnlazar.length > 0 && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) {
                          void useCase.enlazarDocumento(
                            docActivo.id,
                            e.target.value
                          );
                          e.target.value = "";
                        }
                      }}
                      className="rounded-md border border-dashed border-[#323238] bg-[#0D0D0F] px-2 py-0.5 text-[11px] text-zinc-400 outline-none hover:border-emerald-500/50 hover:text-emerald-300"
                    >
                      <option value="">+ Enlazar archivo...</option>
                      {otrosParaEnlazar.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.titulo} ({o.categoria})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {backlinks.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-zinc-500">
                      Referenciado desde:
                    </span>
                    {backlinks.map((bk) => (
                      <button
                        key={bk.id}
                        type="button"
                        onClick={() => void abrirDocumento(bk.id, true)}
                        className="rounded-md border border-sky-500/25 bg-sky-500/10 px-2 py-0.5 text-sky-300 transition-colors hover:bg-sky-500/20"
                      >
                        ← {bk.titulo}
                      </button>
                    ))}
                  </div>
                )}

                {docActivo.autorFuente &&
                  !docActivo.urlExterna &&
                  !editando && (
                    <div className="flex items-center gap-1.5 text-zinc-500">
                      <Badge color="sky">Fuente</Badge>
                      <span>{docActivo.autorFuente}</span>
                    </div>
                  )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
