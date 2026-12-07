import "fake-indexeddb/auto";
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert";
import { db } from "../../../offline/dexie/db";
import { GestionarProgresionNivelesUseCase } from "./gestionar-progresion-niveles.use-case";

describe("GestionarProgresionNivelesUseCase", () => {
  const useCase = new GestionarProgresionNivelesUseCase();

  beforeEach(async () => {
    for (const t of [
      db.progresion_niveles,
      db.entregable,
      db.actividad,
      db.cola_eventos,
      db.personal_historial,
    ]) {
      await t.clear();
    }

    await db.entregable.add({
      id: "ent-1",
      proyectoId: "proy-1",
      objetivoId: "obj-1",
      titulo: "Contactos en frío",
      diaInicio: "2026-12-01",
      diaLimite: "2026-12-31",
      unidad: "contactos",
      progresoActual: 0,
      estado: "activo",
      tieneHijos: true,
      creadoEn: Date.now(),
      actualizadoEn: Date.now(),
    });
  });

  test("guardarEscalera crea progresión y activarSemana genera actividades adaptadas al día de inicio", async () => {
    const creada = await useCase.guardarEscalera({
      entidadTipo: "entregable",
      entidadId: "ent-1",
      nombre: "Contactos en frío",
      nivelActual: 1,
      niveles: [
        {
          nivel: 0,
          titulo: "Descarga",
          esDescarga: true,
          diasSemana: [1, 3, 5],
          cantidadPorDia: 1,
          unidad: "contactos",
        },
        {
          nivel: 1,
          titulo: "Base",
          diasSemana: [1, 2, 3, 4, 5],
          cantidadPorDia: 2,
          cantidadMinimaDia: 1,
          unidad: "contactos",
        },
        {
          nivel: 2,
          titulo: "Ritmo",
          diasSemana: [1, 2, 3, 4, 5],
          cantidadPorDia: 4,
          cantidadMinimaDia: 3,
          unidad: "contactos",
        },
      ],
    });

    assert.ok(creada.ok);
    const progId = creada.valor!.id;

    // Activar Nivel 1 arrancando el Miércoles 2026-12-09 (5 días hasta domingo)
    const activada = await useCase.activarSemana({
      progresionId: progId,
      nivelElegido: 1,
      diaInicioReal: "2026-12-09",
      diasDisponibles: 5,
    });

    assert.ok(activada.ok);
    assert.strictEqual(activada.valor!.actividadesCreadas, 3); // Mié, Jue, Vie
    assert.strictEqual(activada.valor!.metaProporcional, 6);

    const acts = await db.actividad
      .where("entregableId")
      .equals("ent-1")
      .toArray();
    assert.strictEqual(acts.length, 3);
    assert.ok(
      acts.every((a) => a.nivelOrigen === 1 && a.progresionNivelId === progId)
    );
  });

  test("activarDescargaGlobal baja todos los frentes a Nivel 0 (Descarga)", async () => {
    await useCase.guardarEscalera({
      entidadTipo: "entregable",
      entidadId: "ent-1",
      nombre: "Contactos en frío",
      nivelActual: 2,
      niveles: [
        {
          nivel: 1,
          titulo: "Base",
          diasSemana: [1, 2, 3, 4, 5],
          cantidadPorDia: 2,
          unidad: "contactos",
        },
        {
          nivel: 2,
          titulo: "Ritmo",
          diasSemana: [1, 2, 3, 4, 5],
          cantidadPorDia: 4,
          unidad: "contactos",
        },
      ],
    });

    // Incluso si Nivel 0 no fue cargado a mano, activarDescargaGlobal lo genera automáticamente
    const res = await useCase.activarDescargaGlobal({
      diaInicioReal: "2026-12-07",
    });

    assert.ok(res.ok);
    assert.strictEqual(res.valor!.totalFrentes, 1);
    assert.ok(res.valor!.totalActividades > 0);

    const prog = await useCase.obtenerPorEntidad("entregable", "ent-1");
    assert.strictEqual(prog?.nivelActual, 0);
    assert.strictEqual(prog?.semanaActiva?.esDescarga, true);
  });
});
