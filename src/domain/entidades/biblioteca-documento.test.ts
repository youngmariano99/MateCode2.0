import "fake-indexeddb/auto";
import { describe, test, beforeEach } from "node:test";
import assert from "node:assert";
import { db } from "../../offline/dexie/db";
import {
  buscarDocumentosBiblioteca,
  calcularBacklinks,
  extraerEncabezadosMarkdown,
  extraerUrlPreviewDrive,
  extraerWikiLinks,
  normalizarEtiquetasBiblioteca,
  parsearArchivoImportado,
} from "./biblioteca-documento.entity";
import { GestionarBibliotecaUseCase } from "../../application/use-cases/personal/gestionar-biblioteca.use-case";

const useCase = new GestionarBibliotecaUseCase();

describe("Biblioteca: funciones puras (Drive, Wiki-links, Parser .md, Búsqueda)", () => {
  test("extraerUrlPreviewDrive convierte links de Google Drive, Docs y PDF directo", () => {
    const driveView = extraerUrlPreviewDrive(
      "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing"
    );
    assert.strictEqual(driveView.esEmbeddable, true);
    assert.strictEqual(
      driveView.previewUrl,
      "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/preview"
    );

    const driveOpen = extraerUrlPreviewDrive(
      "https://drive.google.com/open?id=XYZ_987"
    );
    assert.strictEqual(driveOpen.esEmbeddable, true);
    assert.strictEqual(
      driveOpen.previewUrl,
      "https://drive.google.com/file/d/XYZ_987/preview"
    );

    const docs = extraerUrlPreviewDrive(
      "https://docs.google.com/document/d/DOC_123/edit"
    );
    assert.strictEqual(docs.esEmbeddable, true);
    assert.strictEqual(
      docs.previewUrl,
      "https://docs.google.com/document/d/DOC_123/preview"
    );

    const pdf = extraerUrlPreviewDrive("https://ejemplo.com/guia.pdf");
    assert.strictEqual(pdf.esEmbeddable, true);
    assert.strictEqual(pdf.proveedor, "pdf_directo");

    const comun = extraerUrlPreviewDrive("https://google.com");
    assert.strictEqual(comun.esEmbeddable, false);
  });

  test("extraerWikiLinks detecta [[Título]] y [[Título|Alias]] ignorando bloques de código", () => {
    const md = `
Ver [[Manual Comercial]] y también [[Guía de Ventas|nuestra guía]].
\`\`\`markdown
[[NoDebeDetectarse]]
\`\`\`
Repetido: [[Manual Comercial]]
`;
    assert.deepStrictEqual(extraerWikiLinks(md), [
      "Manual Comercial",
      "Guía de Ventas",
    ]);
  });

  test("extraerEncabezadosMarkdown genera índice ignorando bloques de código", () => {
    const md = `# Título\n## Paso 1\n\`\`\`bash\n# comentario\n\`\`\`\n### Detalle`;
    const hs = extraerEncabezadosMarkdown(md);
    assert.strictEqual(hs.length, 3);
    assert.strictEqual(hs[1].texto, "Paso 1");
    assert.strictEqual(hs[1].slug, "paso-1");
  });

  test("parsearArchivoImportado lee frontmatter YAML y cae al # H1 o nombre de archivo", () => {
    const conFm = `---
title: SOP Contacto Frío
tipo: manual
categoria: Comercial
tags: [Ventas, #MomTest, ventas]
url: https://drive.google.com/file/d/abc123/view
---
# Contenido principal
Paso 1: abrir conversación.`;
    const r1 = parsearArchivoImportado("archivo.md", conFm);
    assert.strictEqual(r1.titulo, "SOP Contacto Frío");
    assert.strictEqual(r1.tipo, "manual");
    assert.strictEqual(r1.categoria, "Comercial");
    assert.deepStrictEqual(r1.etiquetas, ["Ventas", "MomTest"]);
    assert.strictEqual(
      r1.urlExterna,
      "https://drive.google.com/file/d/abc123/view"
    );
    assert.ok(r1.contenido.startsWith("# Contenido principal"));

    const sinFm = `# Los 7 Hábitos\nResumen clave del libro.`;
    const r2 = parsearArchivoImportado("7_habitos.md", sinFm);
    assert.strictEqual(r2.titulo, "Los 7 Hábitos");

    const plano = `Solo texto sin título.`;
    const r3 = parsearArchivoImportado("notas_rapidas_2026.txt", plano);
    assert.strictEqual(r3.titulo, "notas rapidas 2026");
    assert.strictEqual(r3.formatoOrigen, "texto");
  });

  test("normalizarEtiquetasBiblioteca elimina duplicados por tildes/mayúsculas y prefijo #", () => {
    assert.deepStrictEqual(
      normalizarEtiquetasBiblioteca([
        "#Planificación",
        "planificacion",
        "  SOP  ",
        "sop",
      ]),
      ["Planificación", "SOP"]
    );
  });
});

describe("Biblioteca: casos de uso (CRUD, importación masiva, enlaces y backlinks)", () => {
  beforeEach(async () => {
    await db.biblioteca_documento.clear();
    await db.catalogo_etiquetas.clear();
    await db.cola_eventos.clear();
  });

  test("crea documentos, enlaza entre sí, detecta backlinks y busca full-text sin tildes", async () => {
    const d1 = await useCase.crearDocumento({
      titulo: "Manual Comercial",
      tipo: "manual",
      categoria: "Comercial",
      etiquetas: ["ventas", "prospeccion"],
      contenido:
        "# Manual Comercial\nSiempre aplicar [[Criterios de Calificación]] antes de mandar demo.",
    });
    const d2 = await useCase.crearDocumento({
      titulo: "Criterios de Calificación",
      tipo: "bibliografia",
      categoria: "Comercial",
      etiquetas: ["mom-test"],
      contenido: "# Criterios\nFiltro anti-fantasmas y fricción operativa.",
      fijado: true,
    });

    assert.strictEqual(d1.ok, true);
    assert.strictEqual(d2.ok, true);

    await useCase.enlazarDocumento(d2.valor.id, d1.valor.id);

    const todos = await db.biblioteca_documento.toArray();
    const doc1 = todos.find((x) => x.id === d1.valor.id)!;
    const doc2 = todos.find((x) => x.id === d2.valor.id)!;

    // d1 menciona a d2 por [[Wiki-link]] → d2 tiene backlink de d1
    const backlinksD2 = calcularBacklinks(doc2, todos);
    assert.strictEqual(backlinksD2.length, 1);
    assert.strictEqual(backlinksD2[0].id, doc1.id);

    // d2 tiene vínculo explícito a d1 → d1 tiene backlink de d2
    const backlinksD1 = calcularBacklinks(doc1, todos);
    assert.strictEqual(backlinksD1.length, 1);
    assert.strictEqual(backlinksD1[0].id, doc2.id);

    // Búsqueda full-text sin tildes en el cuerpo del documento
    const resBusqueda = buscarDocumentosBiblioteca(todos, {
      consulta: "friccion operativa",
    });
    assert.strictEqual(resBusqueda.length, 1);
    assert.strictEqual(resBusqueda[0].documento.id, doc2.id);
    assert.ok(resBusqueda[0].extractoCoincidencia);
  });

  test("importarArchivos importa múltiples .md y actualiza en vez de duplicar por título", async () => {
    const r1 = await useCase.importarArchivos(
      [
        {
          nombre: "sop_contenido.md",
          texto: "# SOP Contenido\nVersión 1",
        },
        {
          nombre: "resumen.txt",
          texto: "Resumen de libro importante",
        },
      ],
      { tipo: "manual", categoria: "Marketing", etiquetas: ["base"] }
    );
    assert.strictEqual(r1.ok, true);
    assert.strictEqual(r1.valor.creados.length, 2);
    assert.strictEqual(r1.valor.actualizados.length, 0);

    // Reimportar el primero con contenido nuevo actualiza sin duplicar
    const r2 = await useCase.importarArchivos([
      {
        nombre: "sop_contenido.md",
        texto: "# SOP Contenido\nVersión 2 mejorada",
      },
    ]);
    assert.strictEqual(r2.ok, true);
    assert.strictEqual(r2.valor.creados.length, 0);
    assert.strictEqual(r2.valor.actualizados.length, 1);

    const todos = await db.biblioteca_documento.toArray();
    assert.strictEqual(todos.length, 2);
    const actualizado = todos.find((d) => d.titulo === "SOP Contenido");
    assert.ok(actualizado?.contenido.includes("Versión 2 mejorada"));
  });

  test("crearCategoriaPersonalizada guarda en catalogo_etiquetas sin duplicar por mayúsculas", async () => {
    const c1 = await useCase.crearCategoriaPersonalizada("Arquitectura");
    const c2 = await useCase.crearCategoriaPersonalizada("  arquitectura ");
    assert.strictEqual(c1.ok, true);
    assert.strictEqual(c2.ok, true);
    assert.strictEqual(c2.valor, "Arquitectura");

    const filas = await db.catalogo_etiquetas.toArray();
    assert.strictEqual(filas.length, 1);
  });
});
