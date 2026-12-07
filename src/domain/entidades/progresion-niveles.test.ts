import { describe, test } from "node:test";
import assert from "node:assert";
import {
  aplicarNivelARutina,
  calcularCumplimientoEntrenamientoSemanal,
  calcularCumplimientoSemanalPonderado,
  calcularSemanaAdaptada,
  evaluarTransicionNivel,
  generarNivelDescargaAutomatico,
  generarSiguienteNivelClonado,
  PRESETS_REGLAS_NIVEL,
  type DefinicionNivel,
} from "./progresion-niveles.entity";
import {
  generarPromptNivelesBloque,
  generarPromptNivelesEntregable,
  generarPromptNivelesRutina,
  parsearJsonEscaleraNiveles,
} from "../prompts/generar-prompt-niveles";

describe("ProgresionNiveles — Motor puro de cálculo y reglas", () => {
  test("calcularCumplimientoSemanalPonderado incluye avances parciales (cuantificables y binarios)", () => {
    const res = calcularCumplimientoSemanalPonderado([
      // 100% completa (2 de 2)
      {
        estado: "completada",
        tipo: "mantenimiento",
        cantidadObjetivo: 2,
        progresoActual: 2,
      },
      // 50% parcial (1 de 2)
      {
        estado: "pendiente",
        tipo: "mantenimiento",
        cantidadObjetivo: 2,
        progresoActual: 1,
      },
      // 50% parcial sin cantidad numérica
      { estado: "pendiente", tipo: "enfoque", porcentajeParcial: 50 },
      // 0% sin avance
      {
        estado: "pendiente",
        tipo: "mantenimiento",
        cantidadObjetivo: 4,
        progresoActual: 0,
      },
    ]);

    // (1 + 0.5 + 0.5 + 0) / 4 = 0.5 → 50%
    assert.strictEqual(res.totalActividades, 4);
    assert.strictEqual(res.completadas100, 1);
    assert.strictEqual(res.parciales, 2);
    assert.strictEqual(res.sinAvance, 1);
    assert.strictEqual(res.porcentajePonderado, 50);
    assert.strictEqual(res.porcentajeCompletadas, 25);
  });

  test("calcularSemanaAdaptada recorta y prorratea correctamente si arrancás un Miércoles (5 días)", () => {
    // 2026-12-09 es miércoles; hasta el domingo 2026-12-13 son 5 días (Mié, Jue, Vie, Sáb, Dom)
    const adaptada = calcularSemanaAdaptada({
      diasSemanaNivel: [1, 2, 3, 4, 5], // Lun..Vie
      diaInicioReal: "2026-12-09",
      diasDisponibles: 5,
      cantidadPorDia: 2,
    });

    assert.strictEqual(adaptada.lunesSemana, "2026-12-07");
    assert.strictEqual(adaptada.diaInicioReal, "2026-12-09");
    assert.strictEqual(adaptada.diaFinReal, "2026-12-13");
    assert.strictEqual(adaptada.diasDisponibles, 5);
    // Solo Mié(9), Jue(10), Vie(11) caen en Lun..Vie dentro de esa ventana
    assert.deepStrictEqual(adaptada.diasActivos, [
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
    ]);
    // 3 días * 2/día = 6 (100% proporcional de esa semana adaptada)
    assert.strictEqual(adaptada.metaProporcional, 6);
  });

  test("evaluarTransicionNivel evalúa bandas multi-% y advierte sin bloquear si falta %", () => {
    const niveles: DefinicionNivel[] = [
      {
        nivel: 0,
        titulo: "Descarga",
        esDescarga: true,
        diasSemana: [1, 3, 5],
        cantidadPorDia: 1,
      },
      {
        nivel: 1,
        titulo: "Base",
        diasSemana: [1, 2, 3, 4, 5],
        cantidadPorDia: 1,
      },
      {
        nivel: 2,
        titulo: "Ritmo",
        diasSemana: [1, 2, 3, 4, 5],
        cantidadPorDia: 2,
      },
    ];
    const base = {
      nivelActual: 1,
      rachaSemanasNivelActual: 0,
      niveles,
      reglas: PRESETS_REGLAS_NIVEL.estandar.reglas, // 80 subir, 60 mantener, <40 bajar
    };

    // Caso 1: 85% → desbloquea Nivel 2 sin advertencia
    const evSubir = evaluarTransicionNivel(base, 85);
    assert.strictEqual(evSubir.cumpleCondicionSubir, true);
    assert.strictEqual(evSubir.accionRecomendada, "subir");
    assert.strictEqual(evSubir.nivelRecomendado, 2);
    assert.strictEqual(evSubir.advertenciaAlSubir, undefined);

    // Caso 2: 65% → recomienda mantener Nivel 1 y advierte si intenta subir
    const evMantener = evaluarTransicionNivel(base, 65);
    assert.strictEqual(evMantener.cumpleCondicionSubir, false);
    assert.strictEqual(evMantener.accionRecomendada, "mantener");
    assert.strictEqual(evMantener.nivelRecomendado, 1);
    assert.ok(evMantener.advertenciaAlSubir?.includes("65%"));

    // Caso 3: 30% en Nivel 2 → recomienda bajar a Nivel 1
    const evBajar = evaluarTransicionNivel({ ...base, nivelActual: 2 }, 30);
    assert.strictEqual(evBajar.accionRecomendada, "bajar");
    assert.strictEqual(evBajar.nivelRecomendado, 1);
  });

  test("generarNivelDescargaAutomatico y generarSiguienteNivelClonado crean niveles válidos", () => {
    const nv1: DefinicionNivel = {
      nivel: 1,
      titulo: "Base",
      diasSemana: [1, 2, 3, 4, 5],
      cantidadPorDia: 2,
      unidad: "contactos",
    };

    const nv0 = generarNivelDescargaAutomatico(nv1, "entregable", 0.6);
    assert.strictEqual(nv0.nivel, 0);
    assert.strictEqual(nv0.esDescarga, true);
    assert.strictEqual(nv0.diasSemana?.length, 3);
    assert.strictEqual(nv0.cantidadPorDia, 1);

    const nv2 = generarSiguienteNivelClonado(nv1, "entregable");
    assert.strictEqual(nv2.nivel, 2);
    assert.strictEqual(nv2.cantidadPorDia, 3);
  });

  test("aplicarNivelARutina ajusta series, reps y pesoKg en vivo para el nivel elegido", () => {
    const plantilla = {
      tipoEstructura: "series" as const,
      estructura: {
        bloques: [
          {
            ejercicioId: "ej_sentadilla",
            sets: [
              { reps: 8, pesoKg: 40 },
              { reps: 8, pesoKg: 40 },
              { reps: 8, pesoKg: 40 },
            ],
          },
        ],
      },
    };

    const nv3: DefinicionNivel = {
      nivel: 3,
      titulo: "Nivel 3 — Fuerza",
      ejercicios: [
        { ejercicioId: "ej_sentadilla", series: 4, reps: 10, pesoKg: 50 },
      ],
    };

    const ajustada = aplicarNivelARutina(plantilla, nv3);
    assert.ok("bloques" in ajustada);
    assert.strictEqual(ajustada.bloques[0].sets.length, 4);
    assert.strictEqual(ajustada.bloques[0].sets[0].reps, 10);
    assert.strictEqual(ajustada.bloques[0].sets[0].pesoKg, 50);
  });

  test("calcularCumplimientoEntrenamientoSemanal respeta los parámetros seleccionados", () => {
    const res = calcularCumplimientoEntrenamientoSemanal({
      sesionesPlanificadas: 4,
      registrosSemana: [
        {
          id: "r1",
          plantillaId: "p1",
          diaTarea: "2026-12-07",
          comoPlanificado: true,
          resultados: [
            { ejercicioId: "e1", sets: [{ reps: 10 }, { reps: 10 }] },
          ],
          planificado: [
            { ejercicioId: "e1", sets: [{ reps: 10 }, { reps: 10 }] },
          ],
          creadoEn: 1,
        },
        {
          id: "r2",
          plantillaId: "p1",
          diaTarea: "2026-12-09",
          comoPlanificado: true,
          resultados: [
            { ejercicioId: "e1", sets: [{ reps: 10 }, { reps: 10 }] },
          ],
          planificado: [
            { ejercicioId: "e1", sets: [{ reps: 10 }, { reps: 10 }] },
          ],
          creadoEn: 2,
        },
      ],
      parametros: ["sesiones_completadas", "series_efectivas"],
    });

    assert.strictEqual(res.desglose.sesiones_completadas, 50);
    assert.strictEqual(res.desglose.series_efectivas, 50);
    assert.strictEqual(res.porcentajeFinal, 50);
  });

  test("Prompts modulares de Niveles y parser JSON IA validan correctamente", () => {
    const pEnt = generarPromptNivelesEntregable({
      entregableTitulo: "Contactos en frío",
      unidad: "contactos",
    });
    assert.ok(pEnt.includes("Contactos en frío"));
    assert.ok(pEnt.includes("Nivel 0"));
    assert.ok(pEnt.includes("umbralSubir"));

    const pRut = generarPromptNivelesRutina({
      rutinaNombre: "Piernas",
      ejerciciosActuales: [
        { nombre: "Sentadilla", series: 3, reps: 10, pesoKg: 40 },
      ],
    });
    assert.ok(pRut.includes("Sentadilla"));

    const pBloq = generarPromptNivelesBloque({
      bloqueNombre: "Bloque Fuerza",
      rutinasDisponibles: ["Piernas", "Empuje"],
    });
    assert.ok(pBloq.includes("Piernas"));
    assert.ok(pBloq.includes("Empuje"));

    const parsed = parsearJsonEscaleraNiveles(
      '```json\n{"nombre":"Contactos","nivelActual":1,"niveles":[{"nivel":0,"titulo":"Descarga","esDescarga":true,"diasSemana":[1,3,5],"cantidadPorDia":1},{"nivel":1,"titulo":"Base","diasSemana":[1,2,3,4,5],"cantidadPorDia":2}]}\n```'
    );
    assert.ok(parsed.ok);
    if (parsed.ok) {
      assert.strictEqual(parsed.data.niveles.length, 2);
      assert.strictEqual(parsed.data.niveles[0].esDescarga, true);
    }
  });
});
