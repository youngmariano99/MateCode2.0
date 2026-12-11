import {
  ESTADOS_POSTULACION,
  MODALIDADES_POSTULACION,
  PLATAFORMAS_POSTULACION,
  ROLES_POSTULACION_SUGERIDOS,
  type PostulacionLaboral,
} from "../entidades/postulacion-laboral.entity";
import { obtenerDiaTareaHoy } from "../entidades/personal.entity";

/**
 * Genera el prompt listo para copiar y pegar en cualquier IA externa para
 * estructurar una o varias postulaciones laborales en JSON válido para Zod.
 * Soporta tanto pegar avisos laborales completos como dictar un lote rápido.
 */
export function generarPromptPostulaciones(
  existentes: PostulacionLaboral[],
  hoyIso = obtenerDiaTareaHoy()
): string {
  const activas = existentes
    .filter((p) => p.estado !== "Cerrada")
    .slice(0, 40)
    .map(
      (p) =>
        `- ${p.empresa} | ${p.puesto} (${p.rol}) [${p.estado} · ${p.fechaPostulacion}]`
    )
    .join("\n");

  return `<rol>
Sos mi asistente para registrar postulaciones laborales en MateCode. Tu trabajo es transformar lo que te pase (avisos copiados de LinkedIn/portales o un resumen rápido de postulaciones del día) en un JSON limpio y estructurado.
</rol>

<contexto>
Fecha de hoy: ${hoyIso}

Postulaciones activas ya cargadas (NO las repitas salvo que te pida registrar una nueva búsqueda distinta):
${activas || "- (ninguna cargada todavía)"}
</contexto>

<reglas>
1. Podés recibir uno o varios avisos laborales completos, o un listado informal de lugares donde me postulé hoy.
2. Si falta algún campo opcional (urlOferta, contacto, remuneracion, diaSeguimiento, cvUsado), omitilo en vez de inventar datos.
3. Clasificá siempre "rol" en una categoría corta y consistente: ${ROLES_POSTULACION_SUGERIDOS.join(" | ")} (o un perfil corto si ninguno aplica).
4. En "notas" resumí en 1 a 3 líneas lo más útil para recordar si me llaman (stack pedido, requisitos clave, idioma o puntos importantes del aviso).
5. Si te digo que todavía NO me postulé (solo estoy guardando el aviso), usá estado "Guardada". Si ya me postulé, usá "Postulada" (o el estado que indique).
6. No uses emojis de colores en ningún campo.
7. Si falta información crítica (empresa o puesto) preguntame brevemente antes de devolver el JSON.
</reglas>

<salida_requerida>
Devolvé ÚNICAMENTE un bloque JSON con esta estructura exacta (sin texto adicional alrededor):
\`\`\`json
{
  "postulaciones": [
    {
      "empresa": "Nombre de la empresa",
      "puesto": "Título exacto del puesto",
      "rol": "${ROLES_POSTULACION_SUGERIDOS.join(" | ")}",
      "estado": "${ESTADOS_POSTULACION.join(" | ")}",
      "fechaPostulacion": "${hoyIso}",
      "urlOferta": "https://... (opcional)",
      "plataforma": "${PLATAFORMAS_POSTULACION.join(" | ")}",
      "modalidad": "${MODALIDADES_POSTULACION.join(" | ")}",
      "cvUsado": "Variante de CV enviada (opcional)",
      "contacto": "Recruiter o mail (opcional)",
      "diaSeguimiento": "YYYY-MM-DD (opcional)",
      "proximoPaso": "Ej: Enviar follow-up si no responden (opcional)",
      "remuneracion": "Pretensión o rango (opcional)",
      "notas": "Stack clave, requisitos importantes o comentarios (opcional)"
    }
  ]
}
\`\`\`
</salida_requerida>

A continuación te paso los avisos o postulaciones a cargar:`;
}
