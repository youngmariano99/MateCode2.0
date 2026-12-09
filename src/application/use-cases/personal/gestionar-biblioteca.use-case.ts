import { db } from "../../../offline/dexie/db";
import { QueueService } from "../../../offline/services/queue.service";
import { Resultado } from "../../../shared/utilidades/resultado";
import {
  ErrorDominio,
  ErrorNoEncontrado,
  ErrorValidacion,
} from "../../../domain/errores/error-base";
import {
  actualizarBibliotecaDocumentoSchema,
  CATEGORIA_ETIQUETA_BIBLIOTECA,
  crearBibliotecaDocumentoSchema,
  normalizarCategoriaBiblioteca,
  normalizarClaveTexto,
  normalizarEtiquetasBiblioteca,
  parsearArchivoImportado,
  type ActualizarBibliotecaDocumentoInput,
  type BibliotecaDocumento,
  type CrearBibliotecaDocumentoInput,
  type TipoDocumentoBiblioteca,
} from "../../../domain/entidades/biblioteca-documento.entity";

function idDocumento(): string {
  return `bib_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function idCategoria(): string {
  return `cat_bib_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Gestión offline-first de la Biblioteca / Base de Conocimiento:
 * - CRUD instantáneo con sincronización vía QueueService.
 * - Importación masiva de archivos .md / .txt (respeta frontmatter o # H1).
 * - Categorías dinámicas persistidas en catalogo_etiquetas.
 * - Enlaces rápidos entre documentos (1 clic para vincular/desvincular).
 */
export class GestionarBibliotecaUseCase {
  public async crearDocumento(
    input: CrearBibliotecaDocumentoInput
  ): Promise<Resultado<BibliotecaDocumento>> {
    const parsed = crearBibliotecaDocumentoSchema.safeParse(input);
    if (!parsed.success) {
      return Resultado.falla(
        new ErrorValidacion(
          parsed.error.issues[0]?.message || "Datos inválidos."
        )
      );
    }

    const ahora = Date.now();
    const id = idDocumento();
    const registro: BibliotecaDocumento = {
      id,
      titulo: parsed.data.titulo,
      tipo: parsed.data.tipo,
      categoria: parsed.data.categoria,
      etiquetas: parsed.data.etiquetas,
      contenido: parsed.data.contenido,
      nombreArchivoOriginal: parsed.data.nombreArchivoOriginal,
      formatoOrigen: parsed.data.formatoOrigen,
      urlExterna: parsed.data.urlExterna,
      autorFuente: parsed.data.autorFuente,
      documentosRelacionadosIds: Array.from(
        new Set(parsed.data.documentosRelacionadosIds)
      ),
      areaId: parsed.data.areaId,
      procedimientoId: parsed.data.procedimientoId,
      fijado: parsed.data.fijado,
      creadoEn: ahora,
      actualizadoEn: ahora,
    };

    try {
      await db.biblioteca_documento.add(registro);
      await QueueService.encolar("biblioteca_documento", "crear", id, {
        ...registro,
      });
      return Resultado.exito(registro);
    } catch (err) {
      return Resultado.falla(
        new ErrorDominio(
          err instanceof Error ? err.message : "Error al crear el documento."
        )
      );
    }
  }

  public async actualizarDocumento(
    id: string,
    input: ActualizarBibliotecaDocumentoInput
  ): Promise<Resultado<BibliotecaDocumento>> {
    const parsed = actualizarBibliotecaDocumentoSchema.safeParse(input);
    if (!parsed.success) {
      return Resultado.falla(
        new ErrorValidacion(
          parsed.error.issues[0]?.message || "Datos inválidos."
        )
      );
    }

    const actual = await db.biblioteca_documento.get(id);
    if (!actual || actual.eliminadoEn) {
      return Resultado.falla(
        new ErrorNoEncontrado("No se encontró el documento.")
      );
    }

    const data = parsed.data;
    const actualizadoEn = Date.now();
    const cambios: Partial<BibliotecaDocumento> = { actualizadoEn };

    if (data.titulo !== undefined) cambios.titulo = data.titulo;
    if (data.tipo !== undefined) cambios.tipo = data.tipo;
    if (data.categoria !== undefined) cambios.categoria = data.categoria;
    if (data.etiquetas !== undefined) cambios.etiquetas = data.etiquetas;
    if (data.contenido !== undefined) cambios.contenido = data.contenido;
    if (data.formatoOrigen !== undefined)
      cambios.formatoOrigen = data.formatoOrigen;
    if (data.fijado !== undefined) cambios.fijado = data.fijado;

    if (data.nombreArchivoOriginal !== undefined) {
      cambios.nombreArchivoOriginal = data.nombreArchivoOriginal ?? undefined;
    }
    if (data.urlExterna !== undefined) {
      cambios.urlExterna =
        data.urlExterna === null || data.urlExterna === ""
          ? undefined
          : data.urlExterna;
    }
    if (data.autorFuente !== undefined) {
      cambios.autorFuente =
        data.autorFuente === null || data.autorFuente === ""
          ? undefined
          : data.autorFuente;
    }
    if (data.areaId !== undefined) {
      cambios.areaId =
        data.areaId === null || data.areaId === "" ? undefined : data.areaId;
    }
    if (data.procedimientoId !== undefined) {
      cambios.procedimientoId =
        data.procedimientoId === null || data.procedimientoId === ""
          ? undefined
          : data.procedimientoId;
    }
    if (data.documentosRelacionadosIds !== undefined) {
      cambios.documentosRelacionadosIds = Array.from(
        new Set(data.documentosRelacionadosIds.filter((relId) => relId !== id))
      );
    }

    const actualizado: BibliotecaDocumento = { ...actual, ...cambios };

    try {
      await db.biblioteca_documento.put(actualizado);
      await QueueService.encolar("biblioteca_documento", "editar", id, {
        ...actualizado,
        urlExterna: actualizado.urlExterna ?? null,
        autorFuente: actualizado.autorFuente ?? null,
        areaId: actualizado.areaId ?? null,
        procedimientoId: actualizado.procedimientoId ?? null,
        nombreArchivoOriginal: actualizado.nombreArchivoOriginal ?? null,
      });
      return Resultado.exito(actualizado);
    } catch (err) {
      return Resultado.falla(
        new ErrorDominio(
          err instanceof Error
            ? err.message
            : "Error al actualizar el documento."
        )
      );
    }
  }

  public async alternarFijado(id: string): Promise<Resultado<boolean>> {
    const actual = await db.biblioteca_documento.get(id);
    if (!actual || actual.eliminadoEn) {
      return Resultado.falla(
        new ErrorNoEncontrado("No se encontró el documento.")
      );
    }
    const res = await this.actualizarDocumento(id, { fijado: !actual.fijado });
    if (!res.ok) return Resultado.falla(res.error!);
    return Resultado.exito(res.valor.fijado);
  }

  public async enlazarDocumento(
    origenId: string,
    destinoId: string
  ): Promise<Resultado<void>> {
    if (origenId === destinoId) {
      return Resultado.falla(
        new ErrorValidacion("No podés enlazar un documento consigo mismo.")
      );
    }
    const actual = await db.biblioteca_documento.get(origenId);
    if (!actual || actual.eliminadoEn) {
      return Resultado.falla(
        new ErrorNoEncontrado("No se encontró el documento origen.")
      );
    }
    const siguientes = Array.from(
      new Set([...(actual.documentosRelacionadosIds ?? []), destinoId])
    );
    const res = await this.actualizarDocumento(origenId, {
      documentosRelacionadosIds: siguientes,
    });
    if (!res.ok) return Resultado.falla(res.error!);
    return Resultado.exito(undefined);
  }

  public async desenlazarDocumento(
    origenId: string,
    destinoId: string
  ): Promise<Resultado<void>> {
    const actual = await db.biblioteca_documento.get(origenId);
    if (!actual || actual.eliminadoEn) {
      return Resultado.falla(
        new ErrorNoEncontrado("No se encontró el documento.")
      );
    }
    const siguientes = (actual.documentosRelacionadosIds ?? []).filter(
      (id) => id !== destinoId
    );
    const res = await this.actualizarDocumento(origenId, {
      documentosRelacionadosIds: siguientes,
    });
    if (!res.ok) return Resultado.falla(res.error!);
    return Resultado.exito(undefined);
  }

  public async eliminarDocumento(id: string): Promise<Resultado<void>> {
    const actual = await db.biblioteca_documento.get(id);
    if (!actual) {
      return Resultado.falla(
        new ErrorNoEncontrado("No se encontró el documento.")
      );
    }
    const eliminadoEn = Date.now();
    try {
      await db.biblioteca_documento.update(id, {
        eliminadoEn,
        actualizadoEn: eliminadoEn,
      });
      await QueueService.encolar("biblioteca_documento", "eliminar", id, {
        id,
        eliminadoEn,
        actualizadoEn: eliminadoEn,
      });
      return Resultado.exito(undefined);
    } catch (err) {
      return Resultado.falla(
        new ErrorDominio(
          err instanceof Error ? err.message : "Error al eliminar el documento."
        )
      );
    }
  }

  /**
   * Importa uno o varios archivos .md / .txt leídos desde la PC:
   * - Si ya existe un documento activo con el mismo título normalizado, lo
   *   actualiza en vez de duplicarlo (ideal para re-importar manuales editados).
   * - Si no existe, lo crea aplicando el tipo/categoría/etiquetas por defecto
   *   (respetando lo que venga en el frontmatter del archivo).
   */
  public async importarArchivos(
    archivos: { nombre: string; texto: string }[],
    defaults?: {
      tipo?: TipoDocumentoBiblioteca;
      categoria?: string;
      etiquetas?: string[];
    }
  ): Promise<
    Resultado<{
      creados: BibliotecaDocumento[];
      actualizados: BibliotecaDocumento[];
    }>
  > {
    if (archivos.length === 0) {
      return Resultado.falla(
        new ErrorValidacion("No se seleccionó ningún archivo.")
      );
    }

    const existentes = (await db.biblioteca_documento.toArray()).filter(
      (d) => !d.eliminadoEn
    );
    const porTitulo = new Map(
      existentes.map((d) => [normalizarClaveTexto(d.titulo), d])
    );

    const creados: BibliotecaDocumento[] = [];
    const actualizados: BibliotecaDocumento[] = [];

    for (const archivo of archivos) {
      const parsed = parsearArchivoImportado(archivo.nombre, archivo.texto);
      const etiquetasCombinadas = normalizarEtiquetasBiblioteca([
        ...(defaults?.etiquetas ?? []),
        ...parsed.etiquetas,
      ]);
      const categoriaFinal =
        parsed.categoria ?? normalizarCategoriaBiblioteca(defaults?.categoria);
      const tipoFinal = parsed.tipo ?? defaults?.tipo ?? "manual";

      const existente = porTitulo.get(normalizarClaveTexto(parsed.titulo));
      if (existente) {
        const resUpd = await this.actualizarDocumento(existente.id, {
          contenido: parsed.contenido,
          nombreArchivoOriginal: parsed.nombreArchivoOriginal,
          formatoOrigen: parsed.formatoOrigen,
          etiquetas: normalizarEtiquetasBiblioteca([
            ...existente.etiquetas,
            ...etiquetasCombinadas,
          ]),
          ...(parsed.categoria ? { categoria: parsed.categoria } : {}),
          ...(parsed.autorFuente ? { autorFuente: parsed.autorFuente } : {}),
          ...(parsed.urlExterna ? { urlExterna: parsed.urlExterna } : {}),
        });
        if (resUpd.ok) {
          actualizados.push(resUpd.valor);
          porTitulo.set(
            normalizarClaveTexto(resUpd.valor.titulo),
            resUpd.valor
          );
        }
        continue;
      }

      const resNuevo = await this.crearDocumento({
        titulo: parsed.titulo,
        tipo: tipoFinal,
        categoria: categoriaFinal,
        etiquetas: etiquetasCombinadas,
        contenido: parsed.contenido,
        nombreArchivoOriginal: parsed.nombreArchivoOriginal,
        formatoOrigen: parsed.formatoOrigen,
        autorFuente: parsed.autorFuente,
        urlExterna: parsed.urlExterna,
      });
      if (resNuevo.ok) {
        creados.push(resNuevo.valor);
        porTitulo.set(
          normalizarClaveTexto(resNuevo.valor.titulo),
          resNuevo.valor
        );
      }
    }

    if (creados.length === 0 && actualizados.length === 0) {
      return Resultado.falla(
        new ErrorDominio("No se pudo importar ningún archivo.")
      );
    }

    return Resultado.exito({ creados, actualizados });
  }

  /** Guarda una nueva categoría personalizada en catalogo_etiquetas para que esté siempre disponible. */
  public async crearCategoriaPersonalizada(
    nombre: string
  ): Promise<Resultado<string>> {
    const limpia = normalizarCategoriaBiblioteca(nombre);
    const clave = normalizarClaveTexto(limpia);
    if (!clave) {
      return Resultado.falla(
        new ErrorValidacion("Escribí un nombre para la categoría.")
      );
    }

    const existentes = await db.catalogo_etiquetas
      .where("categoria")
      .equals(CATEGORIA_ETIQUETA_BIBLIOTECA)
      .toArray();
    const duplicada = existentes.find(
      (e) => normalizarClaveTexto(e.etiqueta) === clave
    );
    if (duplicada) {
      return Resultado.exito(duplicada.etiqueta);
    }

    const id = idCategoria();
    const registro = {
      id,
      categoria: CATEGORIA_ETIQUETA_BIBLIOTECA as "biblioteca_categoria",
      etiqueta: limpia,
      esDelUsuario: true,
      creadoEn: Date.now(),
    };

    try {
      await db.catalogo_etiquetas.add(registro);
      await QueueService.encolar("catalogo_etiquetas", "crear", id, registro);
      return Resultado.exito(limpia);
    } catch (err) {
      return Resultado.falla(
        new ErrorDominio(
          err instanceof Error ? err.message : "Error al guardar la categoría."
        )
      );
    }
  }
}
