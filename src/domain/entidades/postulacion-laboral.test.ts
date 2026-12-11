import "fake-indexeddb/auto";
import { describe, test, beforeEach } from "node:test";
import assert from "node:assert";
import { db } from "../../offline/dexie/db";
import {
  diasDesdeFechaISO,
  esYaPostulada,
  normalizarRolPostulacion,
  parsearPostulacionesIA,
} from "./postulacion-laboral.entity";
import { generarPromptPostulaciones } from "../prompts/generar-prompt-postulaciones";
import { GestionarPostulacionesUseCase } from "../../application/use-cases/postulaciones/gestionar-postulaciones.use-case";

const useCase = new GestionarPostulacionesUseCase();

describe("Postulaciones Laborales: entidad, parser IA y use-case", () => {
  beforeEach(async () => {
    await db.postulacion_laboral.clear();
    await db.cola_eventos.clear();
  });

  test("normalizarRolPostulacion agrupa variantes e infiere desde el puesto", () => {
    assert.strictEqual(
      normalizarRolPostulacion(undefined, "Desarrollador React / Next.js Ssr"),
      "Frontend"
    );
    assert.strictEqual(
      normalizarRolPostulacion("full-stack", "Ingeniero de Software"),
      "Fullstack"
    );
    assert.strictEqual(
      normalizarRolPostulacion(undefined, "Backend Node.js"),
      "Backend"
    );
    assert.strictEqual(
      normalizarRolPostulacion(undefined, "Especialista en automatización n8n"),
      "IA / Automatización"
    );
    assert.strictEqual(
      normalizarRolPostulacion("QA Automation", "QA"),
      "QA Automation"
    );
  });

  test("parsearPostulacionesIA soporta bloque markdown, sinónimos y objeto único", () => {
    const raw = `\`\`\`json
    {
      "postulaciones": [
        {
          "empresa": "Acme Tech",
          "puesto": "Frontend React Developer",
          "estado": "prueba tecnica",
          "plataforma": "linkedin",
          "modalidad": "remoto",
          "fechaSeguimiento": "2026-12-18",
          "notas": "Piden Next.js y TypeScript"
        }
      ]
    }
    \`\`\``;

    const parsed = parsearPostulacionesIA(raw, "2026-12-11");
    assert.strictEqual(parsed.ok, true);
    if (!parsed.ok) return;
    assert.strictEqual(parsed.data.length, 1);
    assert.strictEqual(parsed.data[0].rol, "Frontend");
    assert.strictEqual(parsed.data[0].estado, "Prueba técnica");
    assert.strictEqual(parsed.data[0].plataforma, "LinkedIn");
    assert.strictEqual(parsed.data[0].modalidad, "Remoto");
    assert.strictEqual(parsed.data[0].diaSeguimiento, "2026-12-18");
    assert.strictEqual(parsed.data[0].fechaPostulacion, "2026-12-11");

    const single = parsearPostulacionesIA(
      JSON.stringify({ empresa: "Beta", puesto: "Full Stack Dev" }),
      "2026-12-11"
    );
    assert.strictEqual(single.ok, true);
    if (!single.ok) return;
    assert.strictEqual(single.data[0].rol, "Fullstack");
    assert.strictEqual(single.data[0].estado, "Postulada");
  });

  test("CRUD + cambiarEstado de Guardada a Postulada + importarLoteIA evita duplicados", async () => {
    const c1 = await useCase.crear({
      empresa: "Mercado Libre",
      puesto: "Frontend Engineer",
      estado: "Guardada",
      fechaPostulacion: "2026-12-01",
    });
    assert.strictEqual(c1.ok, true);
    const creada = c1.valor!;
    assert.strictEqual(creada.rol, "Frontend");
    assert.strictEqual(esYaPostulada(creada.estado), false);

    // Cambiar de Guardada -> Postulada actualiza estado y fecha
    const cEst = await useCase.cambiarEstado(creada.id, "Postulada");
    assert.strictEqual(cEst.ok, true);
    assert.strictEqual(cEst.valor!.estado, "Postulada");
    assert.strictEqual(esYaPostulada(cEst.valor!.estado), true);

    // Importar lote IA: 1 duplicada (Mercado Libre / Frontend Engineer) + 1 nueva
    const imp = await useCase.importarLoteIA([
      {
        empresa: "  mercado libre ",
        puesto: "Frontend   Engineer",
        estado: "Postulada",
      },
      {
        empresa: "PedidosYa",
        puesto: "Fullstack TypeScript",
        estado: "En proceso",
      },
    ]);
    assert.strictEqual(imp.ok, true);
    assert.strictEqual(imp.valor!.creadas.length, 1);
    assert.strictEqual(imp.valor!.duplicadas, 1);

    const todas = await db.postulacion_laboral.toArray();
    assert.strictEqual(todas.length, 2);

    // Verifica que el prompt incluye las activas para evitar duplicados
    const prompt = generarPromptPostulaciones(todas, "2026-12-11");
    assert.ok(prompt.includes("Mercado Libre"));
    assert.ok(prompt.includes("PedidosYa"));

    // Verifica que se encoló en QueueService para sync con Supabase
    const cola = await db.cola_eventos.toArray();
    assert.ok(cola.some((q) => q.tabla === "postulacion_laboral"));

    // Verifica cálculo de días
    assert.strictEqual(diasDesdeFechaISO("2026-12-05", "2026-12-11"), 6);

    // Eliminar
    const del = await useCase.eliminar(creada.id);
    assert.strictEqual(del.ok, true);
    assert.strictEqual((await db.postulacion_laboral.toArray()).length, 1);
  });
});
