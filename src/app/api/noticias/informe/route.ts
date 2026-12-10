import { NextRequest, NextResponse } from "next/server";
import { z, ZodError } from "zod";
import {
  EJES_TEMATICOS_RADAR,
  type RadarCapsula,
} from "../../../../domain/entidades/radar.entity";
import { construirPromptInformeRadar } from "../../../../application/servicios/radar-export.service";
import { generarConGeminiFallback } from "../../../../infrastructure/ai/gemini-fallback";

export const maxDuration = 30;

const capsulaInformeSchema = z.object({
  id: z.string().default(""),
  entidadClave: z.string().trim().min(1),
  urlHash: z.string().default(""),
  url: z.string().trim().url(),
  fuenteNombre: z.string().trim().min(1),
  titulo: z.string().trim().min(1),
  queEs: z.string().trim().min(1),
  aplicacionComercial: z.string().trim().min(1),
  problemaQueResuelve: z.string().default(""),
  cambioRespectoAnterior: z.string().nullable().default(null),
  eje: z.enum(EJES_TEMATICOS_RADAR).default("Otros"),
  tags: z.array(z.string()).default([]),
  relevancia: z.number().int().min(1).max(10).default(7),
  esHerramienta: z.boolean().default(false),
  guardadaEnBanco: z.boolean().default(false),
  vista: z.boolean().default(false),
  enviadaAContenido: z.boolean().default(false),
  fechaPublicacion: z.string().default(() => new Date().toISOString()),
  fechaActualizacion: z.string().default(() => new Date().toISOString()),
  version: z.number().int().min(1).default(1),
});

const generarInformeRequestSchema = z.object({
  consulta: z
    .string()
    .trim()
    .min(3, "Escribí una consulta u objetivo de al menos 3 caracteres.")
    .max(600, "La consulta es demasiado larga (máx. 600 caracteres)."),
  capsulas: z
    .array(capsulaInformeSchema)
    .min(1, "Seleccioná al menos 1 cápsula de contexto.")
    .max(40, "El límite por informe es de 40 cápsulas."),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { consulta, capsulas } = generarInformeRequestSchema.parse(body);

    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          success: false,
          error:
            "GEMINI_API_KEY no está configurada. Podés usar «Copiar Prompt + Contexto» (0 tokens) para pegarlo en tu IA.",
        },
        { status: 503 }
      );
    }

    const { systemInstruction, prompt } = construirPromptInformeRadar(
      capsulas as RadarCapsula[],
      consulta
    );

    const { texto, modeloUsado } = await generarConGeminiFallback({
      apiKey,
      prompt,
      systemInstruction,
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 2400,
      },
      timeoutMs: 25000,
    });

    return NextResponse.json({
      success: true,
      informeMarkdown: texto.trim(),
      modeloUsado,
      cantidadCapsulas: capsulas.length,
    });
  } catch (err: unknown) {
    if (err instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: err.issues.map((i) => i.message).join(" — "),
        },
        { status: 400 }
      );
    }
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      {
        success: false,
        error: `No se pudo generar el informe con Gemini (${msg}). Podés usar «Copiar Prompt + Contexto».`,
      },
      { status: 500 }
    );
  }
}
