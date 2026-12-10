import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import type { RadarCapsula } from "../../../domain/entidades/radar.entity";
import { ejecutarIngestaRadar } from "../../../infrastructure/radar/ingesta-radar.service";

export const maxDuration = 30;

/**
 * Tipo legacy mantenido durante la Fase 2 para que el ModalDiarioTecnico
 * actual siga compilando y funcionando hasta su rediseño en Fase 3.
 */
export interface NoticiaNormalizada {
  id: string;
  title: string;
  url: string;
  source: string;
  publishedAt: string;
  category: "Programación e IA" | "Tecnología" | "Ciencia";
  tags: string[];
  aiSummary: string;
  score?: number;
}

function mapearCapsulaALegacy(cap: RadarCapsula): NoticiaNormalizada {
  let category: NoticiaNormalizada["category"] = "Tecnología";
  if (cap.eje === "IA Comercios" || cap.eje === "Dev, IDEs y Datos") {
    category = "Programación e IA";
  } else if (cap.eje === "Normativa y ARCA") {
    category = "Ciencia";
  }

  return {
    id: cap.id,
    title: cap.titulo,
    url: cap.url,
    source: cap.fuenteNombre,
    publishedAt: cap.fechaPublicacion,
    category,
    tags: cap.tags,
    aiSummary: `${cap.queEs} ${cap.aplicacionComercial}`.trim(),
    score: cap.relevancia * 10,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const resultado = await ejecutarIngestaRadar(body);

    return NextResponse.json({
      success: true,
      capsulas: resultado.capsulas,
      sinNovedades: resultado.sinNovedades,
      modoUsado: resultado.modoUsado,
      aviso: resultado.aviso,
      estadisticas: resultado.estadisticas,
      // Campo legacy para compatibilidad temporal hasta Fase 3
      noticias: resultado.capsulas.map(mapearCapsulaALegacy),
    });
  } catch (err: unknown) {
    if (err instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: `Payload inválido: ${err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(" — ")}`,
        },
        { status: 400 }
      );
    }
    const errorMsg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Error al recolectar noticias: ${errorMsg}` },
      { status: 500 }
    );
  }
}
