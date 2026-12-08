import "fake-indexeddb/auto";
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert";
import { db } from "../../../offline/dexie/db";
import { ResetearEntrenamientoUseCase } from "./resetear-entrenamiento.use-case";

describe("ResetearEntrenamientoUseCase", () => {
  const useCase = new ResetearEntrenamientoUseCase();

  beforeEach(async () => {
    for (const t of [
      db.bloque_entrenamiento,
      db.plantilla_rutina,
      db.progresion_niveles,
      db.registro_actividad,
      db.cola_eventos,
    ]) {
      await t.clear();
    }

    const now = Date.now();
    await db.plantilla_rutina.bulkAdd([
      {
        id: "r_fuerza",
        nombre: "Piernas",
        categoria: "fuerza",
        formato: "tradicional",
        tipoEstructura: "series",
        estructura: { bloques: [] },
        eliminado: false,
        creadoEn: now,
        actualizadoEn: now,
      },
      {
        id: "r_cardio",
        nombre: "Trote LISS",
        categoria: "aerobico",
        formato: "liss",
        tipoEstructura: "tiempo",
        estructura: { ejercicioIds: [] },
        eliminado: false,
        creadoEn: now,
        actualizadoEn: now,
      },
      {
        id: "r_pausa",
        nombre: "Movilidad 5 min",
        formato: "pausa_activa",
        tipoEstructura: "tiempo",
        estructura: { ejercicioIds: [] },
        eliminado: false,
        creadoEn: now,
        actualizadoEn: now,
      },
    ]);

    await db.bloque_entrenamiento.add({
      id: "b1",
      nombre: "Bloque Base",
      diaInicio: "2026-12-01",
      diaFin: "2026-12-31",
      ejeProgresionDefault: "volumen",
      estado: "activo",
      rutinasProgramadas: [
        { plantillaId: "r_fuerza", diasSemana: [1, 3, 5] },
        { plantillaId: "r_cardio", diasSemana: [2, 4] },
      ],
      eliminado: false,
      creadoEn: now,
      actualizadoEn: now,
    });

    await db.progresion_niveles.add({
      id: "niv_r1",
      entidadTipo: "rutina",
      entidadId: "r_fuerza",
      nombre: "Piernas",
      nivelActual: 1,
      rachaSemanasNivelActual: 0,
      niveles: [{ nivel: 1, titulo: "Base" }],
      reglas: {
        umbralSubir: 80,
        umbralMantener: 60,
        umbralBajar: 40,
        semanasParaSubir: 1,
        parametrosEvaluacion: ["sesiones_completadas"],
      },
      historial: [],
      activo: true,
      creadoEn: now,
      actualizadoEn: now,
    });

    await db.registro_actividad.add({
      id: "reg1",
      plantillaId: "r_fuerza",
      bloqueId: "b1",
      diaTarea: "2026-12-07",
      comoPlanificado: true,
      resultados: [],
      creadoEn: now,
    });
  });

  test("solo_bloques conserva rutinas y registros históricos", async () => {
    const res = await useCase.ejecutar({
      modo: "solo_bloques",
      preservarRegistros: true,
    });
    assert.ok(res.ok);
    assert.strictEqual(res.valor!.bloques, 1);

    const bloquesActivos = await db.bloque_entrenamiento
      .filter((b) => !b.eliminado)
      .toArray();
    const rutinasActivas = await db.plantilla_rutina
      .filter((r) => !r.eliminado)
      .toArray();
    const registros = await db.registro_actividad.toArray();

    assert.strictEqual(bloquesActivos.length, 0);
    assert.strictEqual(rutinasActivas.length, 3);
    assert.strictEqual(registros.length, 1);
  });

  test("solo_rutinas filtrado por categoria solo elimina esa categoría y desvincula del bloque", async () => {
    const res = await useCase.ejecutar({
      modo: "solo_rutinas",
      categoriaRutina: "fuerza",
      preservarRegistros: true,
    });
    assert.ok(res.ok);
    assert.strictEqual(res.valor!.rutinas, 1);
    assert.strictEqual(res.valor!.niveles, 1);

    const rutinasActivas = await db.plantilla_rutina
      .filter((r) => !r.eliminado)
      .toArray();
    assert.strictEqual(rutinasActivas.length, 2);
    assert.ok(rutinasActivas.every((r) => r.id !== "r_fuerza"));

    const bloque = await db.bloque_entrenamiento.get("b1");
    assert.strictEqual(bloque?.rutinasProgramadas.length, 1);
    assert.strictEqual(bloque?.rutinasProgramadas[0].plantillaId, "r_cardio");
  });

  test("todo con preservarRegistros=true elimina bloques, rutinas y niveles pero conserva historial", async () => {
    const res = await useCase.ejecutar({
      modo: "todo",
      preservarRegistros: true,
    });
    assert.ok(res.ok);
    assert.strictEqual(res.valor!.bloques, 1);
    assert.strictEqual(res.valor!.rutinas, 3);
    assert.strictEqual(res.valor!.niveles, 1);
    assert.strictEqual(res.valor!.registros, 0);

    const registros = await db.registro_actividad.toArray();
    assert.strictEqual(registros.length, 1);
  });
});
