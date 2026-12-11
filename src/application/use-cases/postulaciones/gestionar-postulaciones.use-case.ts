import { db } from "../../../offline/dexie/db";
import { QueueService } from "../../../offline/services/queue.service";
import { Resultado } from "../../../shared/utilidades/resultado";
import {
  ErrorDominio,
  ErrorNoEncontrado,
} from "../../../domain/errores/error-base";
import {
  actualizarPostulacionSchema,
  claveDeduplicacionPostulacion,
  crearPostulacionSchema,
  normalizarRolPostulacion,
  type ActualizarPostulacionInput,
  type CrearPostulacionInput,
  type EstadoPostulacion,
  type PostulacionLaboral,
} from "../../../domain/entidades/postulacion-laboral.entity";
import { obtenerDiaTareaHoy } from "../../../domain/entidades/personal.entity";

function generarIdPostulacion(): string {
  return `post_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export class GestionarPostulacionesUseCase {
  public async crear(
    input: CrearPostulacionInput
  ): Promise<Resultado<PostulacionLaboral>> {
    const parsed = crearPostulacionSchema.safeParse(input);
    if (!parsed.success) {
      return Resultado.falla(
        new ErrorDominio(
          parsed.error.issues[0]?.message || "Datos de postulación inválidos."
        )
      );
    }

    const ahora = Date.now();
    const d = parsed.data;
    const registro: PostulacionLaboral = {
      id: generarIdPostulacion(),
      empresa: d.empresa,
      puesto: d.puesto,
      rol: normalizarRolPostulacion(d.rol, d.puesto),
      estado: d.estado,
      fechaPostulacion: d.fechaPostulacion || obtenerDiaTareaHoy(),
      urlOferta: d.urlOferta || undefined,
      plataforma: d.plataforma,
      modalidad: d.modalidad,
      cvUsado: d.cvUsado || undefined,
      contacto: d.contacto || undefined,
      diaSeguimiento: d.diaSeguimiento || undefined,
      proximoPaso: d.proximoPaso || undefined,
      remuneracion: d.remuneracion || undefined,
      notas: d.notas || undefined,
      creadoEn: ahora,
      actualizadoEn: ahora,
    };

    try {
      await db.postulacion_laboral.add(registro);
      await QueueService.encolar("postulacion_laboral", "crear", registro.id, {
        ...registro,
      });
      return Resultado.exito(registro);
    } catch (err) {
      return Resultado.falla(
        new ErrorDominio(
          err instanceof Error
            ? err.message
            : "Error al guardar la postulación."
        )
      );
    }
  }

  public async actualizar(
    id: string,
    patch: ActualizarPostulacionInput
  ): Promise<Resultado<PostulacionLaboral>> {
    const existente = await db.postulacion_laboral.get(id);
    if (!existente) {
      return Resultado.falla(
        new ErrorNoEncontrado("No se encontró la postulación.")
      );
    }

    const parsed = actualizarPostulacionSchema.safeParse(patch);
    if (!parsed.success) {
      return Resultado.falla(
        new ErrorDominio(
          parsed.error.issues[0]?.message || "Datos inválidos al actualizar."
        )
      );
    }

    const d = parsed.data;
    const ahora = Date.now();
    const puestoFinal = d.puesto ?? existente.puesto;
    const rolFinal =
      d.rol !== undefined
        ? normalizarRolPostulacion(d.rol, puestoFinal)
        : existente.rol;

    const actualizada: PostulacionLaboral = {
      ...existente,
      empresa: d.empresa ?? existente.empresa,
      puesto: puestoFinal,
      rol: rolFinal,
      estado: d.estado ?? existente.estado,
      fechaPostulacion: d.fechaPostulacion ?? existente.fechaPostulacion,
      urlOferta:
        d.urlOferta !== undefined
          ? d.urlOferta || undefined
          : existente.urlOferta,
      plataforma:
        d.plataforma !== undefined ? d.plataforma : existente.plataforma,
      modalidad: d.modalidad !== undefined ? d.modalidad : existente.modalidad,
      cvUsado:
        d.cvUsado !== undefined ? d.cvUsado || undefined : existente.cvUsado,
      contacto:
        d.contacto !== undefined ? d.contacto || undefined : existente.contacto,
      diaSeguimiento:
        d.diaSeguimiento !== undefined
          ? d.diaSeguimiento || undefined
          : existente.diaSeguimiento,
      proximoPaso:
        d.proximoPaso !== undefined
          ? d.proximoPaso || undefined
          : existente.proximoPaso,
      remuneracion:
        d.remuneracion !== undefined
          ? d.remuneracion || undefined
          : existente.remuneracion,
      notas: d.notas !== undefined ? d.notas || undefined : existente.notas,
      actualizadoEn: ahora,
    };

    try {
      await db.postulacion_laboral.put(actualizada);
      await QueueService.encolar("postulacion_laboral", "editar", id, {
        ...actualizada,
      });
      return Resultado.exito(actualizada);
    } catch (err) {
      return Resultado.falla(
        new ErrorDominio(
          err instanceof Error
            ? err.message
            : "Error al actualizar la postulación."
        )
      );
    }
  }

  public async cambiarEstado(
    id: string,
    nuevoEstado: EstadoPostulacion
  ): Promise<Resultado<PostulacionLaboral>> {
    const existente = await db.postulacion_laboral.get(id);
    if (!existente) {
      return Resultado.falla(
        new ErrorNoEncontrado("No se encontró la postulación.")
      );
    }

    // Si pasa de "Guardada" a "Postulada", actualizamos fechaPostulacion a hoy
    // para que el contador de días refleje cuándo efectivamente te postulaste.
    const fechaPostulacion =
      existente.estado === "Guardada" && nuevoEstado === "Postulada"
        ? obtenerDiaTareaHoy()
        : existente.fechaPostulacion;

    return this.actualizar(id, {
      estado: nuevoEstado,
      fechaPostulacion,
    });
  }

  public async eliminar(id: string): Promise<Resultado<void>> {
    const existente = await db.postulacion_laboral.get(id);
    if (!existente) {
      return Resultado.falla(
        new ErrorNoEncontrado("No se encontró la postulación.")
      );
    }

    try {
      await db.postulacion_laboral.delete(id);
      await QueueService.encolar("postulacion_laboral", "eliminar", id, { id });
      return Resultado.exito(undefined);
    } catch (err) {
      return Resultado.falla(
        new ErrorDominio(
          err instanceof Error
            ? err.message
            : "Error al eliminar la postulación."
        )
      );
    }
  }

  /**
   * Importa un lote validado desde JSON + IA, evitando duplicados con
   * postulaciones activas existentes (misma empresa + puesto).
   */
  public async importarLoteIA(items: CrearPostulacionInput[]): Promise<
    Resultado<{
      creadas: PostulacionLaboral[];
      duplicadas: number;
    }>
  > {
    const existentes = await db.postulacion_laboral.toArray();
    const clavesActivas = new Set(
      existentes
        .filter((p) => p.estado !== "Cerrada")
        .map((p) => claveDeduplicacionPostulacion(p.empresa, p.puesto))
    );

    const creadas: PostulacionLaboral[] = [];
    let duplicadas = 0;

    for (const item of items) {
      const clave = claveDeduplicacionPostulacion(item.empresa, item.puesto);
      if (clavesActivas.has(clave)) {
        duplicadas++;
        continue;
      }
      const res = await this.crear(item);
      if (!res.ok) return Resultado.falla(res.error!);
      creadas.push(res.valor!);
      clavesActivas.add(clave);
    }

    return Resultado.exito({ creadas, duplicadas });
  }
}
