import { z } from "zod";
import { obtenerDiaTareaHoy } from "./personal.entity";

export const ESTADOS_POSTULACION = [
  "Guardada",
  "Postulada",
  "En proceso",
  "Prueba técnica",
  "Oferta",
  "Cerrada",
] as const;
export type EstadoPostulacion = (typeof ESTADOS_POSTULACION)[number];

export const PLATAFORMAS_POSTULACION = [
  "LinkedIn",
  "Web empresa",
  "Email",
  "Referido",
  "Otra",
] as const;
export type PlataformaPostulacion = (typeof PLATAFORMAS_POSTULACION)[number];

export const MODALIDADES_POSTULACION = [
  "Remoto",
  "Híbrido",
  "Presencial",
] as const;
export type ModalidadPostulacion = (typeof MODALIDADES_POSTULACION)[number];

export const ROLES_POSTULACION_SUGERIDOS = [
  "Frontend",
  "Fullstack",
  "Backend",
  "IA / Automatización",
  "Mobile",
  "Tech Lead / Producto",
  "Otro",
] as const;

export interface PostulacionLaboral {
  id: string;
  empresa: string;
  puesto: string;
  /** Perfil/rol normalizado para filtrar rápido (ej. Frontend, Fullstack, Backend). */
  rol: string;
  estado: EstadoPostulacion;
  /** YYYY-MM-DD — fecha en que te postulaste (o en que la guardaste). */
  fechaPostulacion: string;
  urlOferta?: string;
  plataforma?: PlataformaPostulacion;
  modalidad?: ModalidadPostulacion;
  cvUsado?: string;
  contacto?: string;
  /** YYYY-MM-DD — fecha sugerida para follow-up o próxima entrevista. */
  diaSeguimiento?: string;
  proximoPaso?: string;
  remuneracion?: string;
  notas?: string;
  creadoEn: number;
  actualizadoEn: number;
}

const FECHA_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function limpiarTextoComparacion(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Indica si ya enviaste la postulación (cualquier estado distinto de "Guardada").
 */
export function esYaPostulada(estado: EstadoPostulacion): boolean {
  return estado !== "Guardada";
}

/**
 * Indica si la postulación sigue en curso (no cerrada).
 */
export function esPostulacionActiva(estado: EstadoPostulacion): boolean {
  return estado !== "Cerrada";
}

/**
 * Indica si está en una instancia avanzada (entrevista, prueba técnica u oferta).
 */
export function esInstanciaAvanzada(estado: EstadoPostulacion): boolean {
  return (
    estado === "En proceso" ||
    estado === "Prueba técnica" ||
    estado === "Oferta"
  );
}

/**
 * Normaliza un rol o lo infiere automáticamente desde el título del puesto
 * para agrupar variantes ("Front-end", "React Next.js" -> "Frontend") sin
 * perder perfiles personalizados.
 */
export function normalizarRolPostulacion(
  rolExplicito?: string,
  puesto?: string
): string {
  const fuenteRaw = (rolExplicito || "").trim();
  const textoAAnalizar = limpiarTextoComparacion(fuenteRaw || puesto || "");

  if (!textoAAnalizar) return "Otro";

  if (
    textoAAnalizar.includes("fullstack") ||
    textoAAnalizar.includes("full stack")
  ) {
    return "Fullstack";
  }
  if (
    textoAAnalizar.includes("frontend") ||
    textoAAnalizar.includes("front end") ||
    textoAAnalizar.includes("react") ||
    textoAAnalizar.includes("next") ||
    textoAAnalizar.includes("angular") ||
    textoAAnalizar.includes("vue") ||
    textoAAnalizar.includes("ui developer")
  ) {
    return "Frontend";
  }
  if (
    textoAAnalizar.includes("mobile") ||
    textoAAnalizar.includes("android") ||
    textoAAnalizar.includes("ios") ||
    textoAAnalizar.includes("flutter") ||
    textoAAnalizar.includes("react native")
  ) {
    return "Mobile";
  }
  if (
    !textoAAnalizar.includes("qa") &&
    !textoAAnalizar.includes("tester") &&
    (textoAAnalizar.includes("automatizacion") ||
      textoAAnalizar.includes("automation") ||
      textoAAnalizar.includes("n8n") ||
      textoAAnalizar.includes("ai engineer") ||
      textoAAnalizar.includes("inteligencia artificial") ||
      textoAAnalizar === "ia" ||
      textoAAnalizar.startsWith("ia ") ||
      textoAAnalizar.includes(" ia "))
  ) {
    return "IA / Automatización";
  }
  if (
    textoAAnalizar.includes("backend") ||
    textoAAnalizar.includes("back end") ||
    textoAAnalizar.includes("node") ||
    textoAAnalizar.includes("python") ||
    textoAAnalizar.includes("java") ||
    textoAAnalizar.includes("dotnet") ||
    textoAAnalizar.includes("golang")
  ) {
    return "Backend";
  }
  if (
    textoAAnalizar.includes("tech lead") ||
    textoAAnalizar.includes("lider") ||
    textoAAnalizar.includes("arquitecto") ||
    textoAAnalizar.includes("producto") ||
    textoAAnalizar.includes("product")
  ) {
    return "Tech Lead / Producto";
  }

  // Si el usuario escribió un rol personalizado concreto, conservarlo limpio
  if (fuenteRaw) {
    return fuenteRaw.slice(0, 60);
  }
  return "Otro";
}

export function claveDeduplicacionPostulacion(
  empresa: string,
  puesto: string
): string {
  return `${limpiarTextoComparacion(empresa)}::${limpiarTextoComparacion(puesto)}`;
}

/**
 * Días corridos desde una fecha YYYY-MM-DD hasta hoy (o la fecha de referencia).
 */
export function diasDesdeFechaISO(
  fechaIso: string,
  hoyIso = obtenerDiaTareaHoy()
): number {
  if (!FECHA_ISO_REGEX.test(fechaIso) || !FECHA_ISO_REGEX.test(hoyIso)) {
    return 0;
  }
  const inicio = Date.parse(`${fechaIso}T12:00:00Z`);
  const fin = Date.parse(`${hoyIso}T12:00:00Z`);
  if (Number.isNaN(inicio) || Number.isNaN(fin)) return 0;
  return Math.max(0, Math.round((fin - inicio) / 86_400_000));
}

function normalizarEstadoFlexible(val: unknown): EstadoPostulacion | undefined {
  if (typeof val !== "string") return undefined;
  const limpio = limpiarTextoComparacion(val);
  if (!limpio) return undefined;
  if (limpio.includes("guardad") || limpio.includes("pendiente")) {
    return "Guardada";
  }
  if (
    limpio.includes("postulad") ||
    limpio.includes("enviad") ||
    limpio.includes("aplicad")
  ) {
    return "Postulada";
  }
  if (
    limpio.includes("proceso") ||
    limpio.includes("entrevista") ||
    limpio.includes("screening") ||
    limpio.includes("rrhh")
  ) {
    return "En proceso";
  }
  if (
    limpio.includes("prueba") ||
    limpio.includes("tecnic") ||
    limpio.includes("challenge")
  ) {
    return "Prueba técnica";
  }
  if (limpio.includes("oferta") || limpio.includes("propuesta")) {
    return "Oferta";
  }
  if (
    limpio.includes("cerrad") ||
    limpio.includes("rechaz") ||
    limpio.includes("descart") ||
    limpio.includes("sin respuesta")
  ) {
    return "Cerrada";
  }
  return undefined;
}

function normalizarPlataformaFlexible(
  val: unknown
): PlataformaPostulacion | undefined {
  if (typeof val !== "string") return undefined;
  const limpio = limpiarTextoComparacion(val);
  if (!limpio) return undefined;
  if (limpio.includes("linkedin")) return "LinkedIn";
  if (
    limpio.includes("web") ||
    limpio.includes("sitio") ||
    limpio.includes("portal")
  ) {
    return "Web empresa";
  }
  if (limpio.includes("mail") || limpio.includes("correo")) return "Email";
  if (limpio.includes("referid") || limpio.includes("contacto"))
    return "Referido";
  return "Otra";
}

function normalizarModalidadFlexible(
  val: unknown
): ModalidadPostulacion | undefined {
  if (typeof val !== "string") return undefined;
  const limpio = limpiarTextoComparacion(val);
  if (!limpio) return undefined;
  if (limpio.includes("remot")) return "Remoto";
  if (limpio.includes("hibrid")) return "Híbrido";
  if (limpio.includes("presencial") || limpio.includes("oficina")) {
    return "Presencial";
  }
  return undefined;
}

function textoOpcionalLimpio(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== "string") return undefined;
  const t = val.trim();
  return t ? t.slice(0, maxLen) : undefined;
}

export const crearPostulacionSchema = z.object({
  empresa: z.string().trim().min(1, "Indicá el nombre de la empresa.").max(180),
  puesto: z.string().trim().min(1, "Indicá el puesto o búsqueda.").max(220),
  rol: z.string().trim().max(80).optional(),
  estado: z.enum(ESTADOS_POSTULACION).default("Postulada"),
  fechaPostulacion: z
    .string()
    .regex(FECHA_ISO_REGEX, "Usá fecha YYYY-MM-DD.")
    .optional(),
  urlOferta: z.string().trim().max(1000).optional(),
  plataforma: z.enum(PLATAFORMAS_POSTULACION).optional(),
  modalidad: z.enum(MODALIDADES_POSTULACION).optional(),
  cvUsado: z.string().trim().max(160).optional(),
  contacto: z.string().trim().max(200).optional(),
  diaSeguimiento: z
    .string()
    .regex(FECHA_ISO_REGEX, "Usá fecha YYYY-MM-DD.")
    .optional()
    .or(z.literal("")),
  proximoPaso: z.string().trim().max(280).optional(),
  remuneracion: z.string().trim().max(120).optional(),
  notas: z.string().trim().max(4000).optional(),
});

export type CrearPostulacionInput = z.input<typeof crearPostulacionSchema>;

export const actualizarPostulacionSchema = crearPostulacionSchema.partial();
export type ActualizarPostulacionInput = z.input<
  typeof actualizarPostulacionSchema
>;

/**
 * Extrae y valida JSON devuelto por una IA externa (acepta bloque ```json```,
 * `{ "postulaciones": [...] }`, array directo `[...]` o un solo objeto).
 */
export function parsearPostulacionesIA(
  rawText: string,
  hoyIso = obtenerDiaTareaHoy()
): { ok: true; data: CrearPostulacionInput[] } | { ok: false; error: string } {
  const limpio = rawText.trim();
  if (!limpio) {
    return { ok: false, error: "Pegá el JSON generado por la IA." };
  }

  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(limpio);
  const candidato = fenceMatch ? fenceMatch[1].trim() : limpio;

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(candidato);
  } catch {
    return {
      ok: false,
      error:
        "No pudimos leer el JSON. Revisá que esté completo y sin texto suelto afuera de las llaves.",
    };
  }

  let lista: unknown[];
  if (Array.isArray(parsedRaw)) {
    lista = parsedRaw;
  } else if (parsedRaw && typeof parsedRaw === "object") {
    const obj = parsedRaw as Record<string, unknown>;
    if (Array.isArray(obj.postulaciones)) {
      lista = obj.postulaciones;
    } else if (
      typeof obj.empresa === "string" ||
      typeof obj.puesto === "string"
    ) {
      lista = [obj];
    } else {
      return {
        ok: false,
        error:
          'El JSON debe incluir una lista bajo la clave "postulaciones" (o un array directo).',
      };
    }
  } else {
    return { ok: false, error: "Formato JSON no reconocido." };
  }

  if (lista.length === 0) {
    return { ok: false, error: "La lista de postulaciones está vacía." };
  }

  const validadas: CrearPostulacionInput[] = [];
  for (let i = 0; i < lista.length; i++) {
    const item = lista[i];
    if (!item || typeof item !== "object") {
      return {
        ok: false,
        error: `El ítem #${i + 1} no es un objeto válido.`,
      };
    }
    const r = item as Record<string, unknown>;
    const empresa = textoOpcionalLimpio(r.empresa, 180) ?? "";
    const puesto = textoOpcionalLimpio(r.puesto, 220) ?? "";
    const rolExplicito = textoOpcionalLimpio(r.rol, 80);
    const fechaPostRaw = textoOpcionalLimpio(r.fechaPostulacion, 10);
    const fechaSegRaw = textoOpcionalLimpio(
      r.diaSeguimiento ?? r.fechaSeguimiento,
      10
    );

    const normalizado = {
      empresa,
      puesto,
      rol: normalizarRolPostulacion(rolExplicito, puesto),
      estado: normalizarEstadoFlexible(r.estado) ?? "Postulada",
      fechaPostulacion:
        fechaPostRaw && FECHA_ISO_REGEX.test(fechaPostRaw)
          ? fechaPostRaw
          : hoyIso,
      urlOferta: textoOpcionalLimpio(r.urlOferta ?? r.url, 1000),
      plataforma: normalizarPlataformaFlexible(r.plataforma),
      modalidad: normalizarModalidadFlexible(r.modalidad),
      cvUsado: textoOpcionalLimpio(r.cvUsado ?? r.cv, 160),
      contacto: textoOpcionalLimpio(r.contacto, 200),
      diaSeguimiento:
        fechaSegRaw && FECHA_ISO_REGEX.test(fechaSegRaw)
          ? fechaSegRaw
          : undefined,
      proximoPaso: textoOpcionalLimpio(r.proximoPaso, 280),
      remuneracion: textoOpcionalLimpio(
        r.remuneracion ?? r.salario ?? r.sueldo,
        120
      ),
      notas: textoOpcionalLimpio(r.notas, 4000),
    };

    const res = crearPostulacionSchema.safeParse(normalizado);
    if (!res.success) {
      return {
        ok: false,
        error: `Ítem #${i + 1}: ${res.error.issues[0]?.message || "datos inválidos."}`,
      };
    }
    validadas.push(res.data);
  }

  return { ok: true, data: validadas };
}
