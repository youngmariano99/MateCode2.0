import "fake-indexeddb/auto";
import { describe, test, beforeEach } from "node:test";
import assert from "node:assert";
import { db } from "../../offline/dexie/db";
import {
  agregarOActualizarTecnologia,
  combinarStacks,
  crearStackVacio,
  generarPromptStackIA,
  parsearStackIA,
  parsearTecnologiaStack,
} from "./stack-tecnologico.entity";
import {
  archivarSugerenciaStack,
  asegurarConfigCatalogoStack,
  construirCatalogoSugerenciasStack,
  registrarStackUsadoEnCatalogo,
  restaurarHistorialSugerenciasStack,
  softLimpiarSugerenciasStack,
} from "../../application/servicios/stack-catalogo.service";

describe("Stack Tecnológico: normalización, variantes, parser IA y soft-delete", () => {
  beforeEach(async () => {
    await db.agencia_config.clear();
    await db.proyectos.clear();
  });

  test("parsearTecnologiaStack normaliza alias y separa Base + Variante", () => {
    const py1 = parsearTecnologiaStack("Python 3.12", "backend");
    const py2 = parsearTecnologiaStack("python (3.12)", "backend");
    assert.strictEqual(py1.base, "Python");
    assert.strictEqual(py1.variante, "3.12");
    assert.strictEqual(py1.etiqueta, "Python (3.12)");
    assert.strictEqual(py1.claveBase, py2.claveBase);

    const next = parsearTecnologiaStack("NextJS 16", "frontend");
    assert.strictEqual(next.base, "Next.js");
    assert.strictEqual(next.variante, "16");
    assert.strictEqual(next.etiqueta, "Next.js (16)");

    const pg = parsearTecnologiaStack("postgres", "baseDatos");
    assert.strictEqual(pg.etiqueta, "PostgreSQL");

    const cmd = parsearTecnologiaStack("npm run dev: Inicia dev", "comandos");
    assert.strictEqual(cmd.base, "npm run dev");
    assert.strictEqual(cmd.variante, "Inicia dev");
  });

  test("agregarOActualizarTecnologia actualiza variante en lugar de duplicar", () => {
    const r1 = agregarOActualizarTecnologia([], "Python 3.11", "backend");
    assert.deepStrictEqual(r1.lista, ["Python (3.11)"]);
    assert.strictEqual(r1.accion, "agregada");

    const r2 = agregarOActualizarTecnologia(r1.lista, "Python 3.12", "backend");
    assert.deepStrictEqual(r2.lista, ["Python (3.12)"]);
    assert.strictEqual(r2.accion, "actualizada");

    const r3 = agregarOActualizarTecnologia(r2.lista, "python", "backend");
    assert.deepStrictEqual(r3.lista, ["Python (3.12)"]);
    assert.strictEqual(r3.accion, "sin_cambio");
  });

  test("parsearStackIA soporta bloques markdown, wrapper stack, alias y objetos con version", () => {
    const raw = `Aquí tenés el stack sugerido:
    \`\`\`json
    {
      "stack": {
        "Frontend": ["NextJS 16", "Tailwind CSS"],
        "backend": [{ "nombre": "Python", "version": "3.12" }, "FastAPI"],
        "base_datos": ["postgres", "Supabase"],
        "infra": ["Docker", "Vercel"],
        "commands": ["npm run dev: Levanta desarrollo"]
      }
    }
    \`\`\``;

    const parsed = parsearStackIA(raw);
    assert.strictEqual(parsed.ok, true);
    if (!parsed.ok) return;

    assert.deepStrictEqual(parsed.stack.frontend, ["Next.js (16)", "Tailwind"]);
    assert.deepStrictEqual(parsed.stack.backend, ["Python (3.12)", "FastAPI"]);
    assert.deepStrictEqual(parsed.stack.baseDatos, ["PostgreSQL", "Supabase"]);
    assert.deepStrictEqual(parsed.stack.infraestructura, ["Docker", "Vercel"]);
    assert.deepStrictEqual(parsed.stack.comandos, [
      "npm run dev: Levanta desarrollo",
    ]);

    // Combinar con stack actual en modo "sumar" actualiza variante sin duplicar
    const actual = {
      ...crearStackVacio(),
      backend: ["Python (3.11)"],
      seguridad: ["CORS"],
    };
    const combinado = combinarStacks(actual, parsed.stack, "sumar");
    assert.deepStrictEqual(combinado.backend, ["Python (3.12)", "FastAPI"]);
    assert.deepStrictEqual(combinado.seguridad, ["CORS"]);
  });

  test("Soft-delete vacía sugerencias sin romper proyectos existentes y agrupa variantes por categoría", async () => {
    // Proyecto antiguo ya guardado con etiquetas desordenadas
    await db.proyectos.put({
      id: "proy_viejo",
      nombre: "Proyecto Viejo",
      stack: {
        frontend: ["NextJS", "Tailwind CSS"],
        backend: ["Python 3"],
      },
      actualizadoEn: Date.now() - 86_400_000,
    });

    // 1. Primera inicialización -> soft-delete automático
    const configInicial = await asegurarConfigCatalogoStack();
    const proyectos = await db.proyectos.toArray();
    const catalogoInicial = construirCatalogoSugerenciasStack(
      configInicial,
      proyectos
    );

    // Todos los inputs arrancan limpios (0 sugerencias)
    assert.strictEqual(catalogoInicial.frontend.length, 0);
    assert.strictEqual(catalogoInicial.backend.length, 0);

    // El proyecto viejo NO fue tocado ni roto
    const proyViejo = await db.proyectos.get("proy_viejo");
    assert.deepStrictEqual(
      (proyViejo?.stack as Record<string, string[]>).backend,
      ["Python 3"]
    );

    // 2. Registrar stacks nuevos acumula variantes bajo una misma base sin mezclar categorías
    await registrarStackUsadoEnCatalogo({
      frontend: ["Next.js (16)"],
      backend: ["Python (3.11)"],
    });
    const configConVariantes = await registrarStackUsadoEnCatalogo({
      backend: ["Python (3.12)"],
    });

    const catActivo = construirCatalogoSugerenciasStack(
      configConVariantes,
      proyectos
    );
    assert.strictEqual(catActivo.frontend.length, 1);
    assert.strictEqual(catActivo.frontend[0].base, "Next.js");
    // Python NO aparece en frontend (cero mezcla entre capas)
    assert.strictEqual(
      catActivo.frontend.some((i) => i.base === "Python"),
      false
    );
    // Python aparece 1 sola vez en backend con sus 2 variantes
    assert.strictEqual(catActivo.backend.length, 1);
    assert.strictEqual(catActivo.backend[0].base, "Python");
    assert.deepStrictEqual(catActivo.backend[0].variantes, ["3.11", "3.12"]);

    // 3. Prompt IA incluye el catálogo limpio con variantes
    const prompt = generarPromptStackIA(catActivo);
    assert.ok(prompt.includes("Python [variantes usadas: 3.11, 3.12]"));
    assert.ok(prompt.includes("Next.js [variantes usadas: 16]"));

    // 4. Soft-delete individual oculta solo esa etiqueta
    const configArchivada = await archivarSugerenciaStack("backend", "python");
    const catTrasArchivar = construirCatalogoSugerenciasStack(
      configArchivada,
      proyectos
    );
    assert.strictEqual(catTrasArchivar.backend.length, 0);

    // 5. Soft-limpiar masivo deja todo vacío sin tocar proyectos
    const configLimpia = await softLimpiarSugerenciasStack();
    const catLimpio = construirCatalogoSugerenciasStack(
      configLimpia,
      proyectos
    );
    assert.strictEqual(catLimpio.frontend.length, 0);
    assert.strictEqual(catLimpio.backend.length, 0);

    // 6. Restaurar historial recupera el proyecto viejo normalizado
    const configRestaurada = await restaurarHistorialSugerenciasStack();
    const catRestaurado = construirCatalogoSugerenciasStack(
      configRestaurada,
      proyectos
    );
    assert.ok(catRestaurado.frontend.some((i) => i.base === "Next.js"));
    assert.ok(catRestaurado.backend.some((i) => i.base === "Python"));
  });
});
