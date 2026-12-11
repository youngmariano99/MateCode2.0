export const CATEGORIAS_STACK = [
  "frontend",
  "backend",
  "baseDatos",
  "infraestructura",
  "seguridad",
  "integraciones",
  "comandos",
] as const;

export type CategoriaStack = (typeof CATEGORIAS_STACK)[number];

export type StackTecnologico = Record<CategoriaStack, string[]>;

export const ETIQUETAS_CATEGORIA_STACK: Record<CategoriaStack, string> = {
  frontend: "Frontend",
  backend: "Backend",
  baseDatos: "Base de Datos",
  infraestructura: "Infraestructura",
  seguridad: "Seguridad",
  integraciones: "Integraciones",
  comandos: "Comandos Frecuentes",
};

export const PRESETS_STACK_DEFAULT: StackTecnologico = {
  frontend: [
    "Next.js",
    "React",
    "Vue",
    "Angular",
    "Astro",
    "Svelte",
    "HTML",
    "Tailwind",
    "TypeScript",
  ],
  backend: [
    "Node.js",
    "NestJS",
    "Express",
    "Fastify",
    "Python",
    "FastAPI",
    "Django",
    "Laravel",
    "Spring Boot",
    "Go",
  ],
  baseDatos: [
    "PostgreSQL",
    "Supabase",
    "MySQL",
    "MariaDB",
    "SQL Server",
    "MongoDB",
    "SQLite",
    "Firebase",
    "Redis",
  ],
  infraestructura: [
    "Vercel",
    "Docker",
    "Cloudflare",
    "GitHub Actions",
    "AWS",
    "Azure",
    "Coolify",
    "Nginx",
    "Netlify",
  ],
  seguridad: [
    "Supabase Auth",
    "JWT",
    "OAuth",
    "Clerk",
    "Firebase Auth",
    "RBAC",
    "Rate Limiting",
    "CORS",
    "Helmet",
  ],
  integraciones: [
    "Mercado Pago",
    "Stripe",
    "OpenAI",
    "Claude",
    "Gemini",
    "WhatsApp",
    "Resend",
    "Google Maps",
    "Twilio",
    "SMTP",
  ],
  comandos: [
    "npm run dev: Inicia el servidor de desarrollo",
    "npm run build: Construcción de producción",
    "npm run test: Ejecución de pruebas",
    "npm run lint: Revisa estilos de código",
    "docker compose up -d: Levanta contenedores",
    "supabase start: Inicia Supabase en local",
  ],
};

/**
 * Alias canónicos de tecnologías frecuentes para evitar duplicados por
 * variantes de escritura (ej. "NextJS" / "next.js" -> "Next.js").
 */
const ALIAS_CANONICOS: Record<string, string> = {
  nextjs: "Next.js",
  "next js": "Next.js",
  "next.js": "Next.js",
  reactjs: "React",
  "react js": "React",
  "react.js": "React",
  react: "React",
  "react native": "React Native",
  vuejs: "Vue",
  "vue.js": "Vue",
  vue: "Vue",
  angular: "Angular",
  astro: "Astro",
  svelte: "Svelte",
  tailwindcss: "Tailwind",
  "tailwind css": "Tailwind",
  tailwind: "Tailwind",
  typescript: "TypeScript",
  ts: "TypeScript",
  javascript: "JavaScript",
  js: "JavaScript",
  html5: "HTML",
  html: "HTML",
  css3: "CSS",
  css: "CSS",
  nodejs: "Node.js",
  "node js": "Node.js",
  "node.js": "Node.js",
  node: "Node.js",
  nestjs: "NestJS",
  "nest.js": "NestJS",
  expressjs: "Express",
  "express.js": "Express",
  express: "Express",
  fastify: "Fastify",
  python: "Python",
  py: "Python",
  fastapi: "FastAPI",
  django: "Django",
  flask: "Flask",
  laravel: "Laravel",
  "spring boot": "Spring Boot",
  "asp.net core": "ASP.NET Core",
  dotnet: ".NET",
  golang: "Go",
  go: "Go",
  postgresql: "PostgreSQL",
  postgres: "PostgreSQL",
  psql: "PostgreSQL",
  supabase: "Supabase",
  mysql: "MySQL",
  mariadb: "MariaDB",
  "sql server": "SQL Server",
  mssql: "SQL Server",
  mongodb: "MongoDB",
  mongo: "MongoDB",
  sqlite: "SQLite",
  sqlite3: "SQLite",
  firebase: "Firebase",
  redis: "Redis",
  prisma: "Prisma",
  "drizzle orm": "Drizzle ORM",
  drizzle: "Drizzle ORM",
  dexie: "Dexie",
  "dexie.js": "Dexie",
  docker: "Docker",
  vercel: "Vercel",
  netlify: "Netlify",
  aws: "AWS",
  azure: "Azure",
  cloudflare: "Cloudflare",
  "github actions": "GitHub Actions",
  coolify: "Coolify",
  nginx: "Nginx",
  jwt: "JWT",
  oauth: "OAuth",
  oauth2: "OAuth",
  "supabase auth": "Supabase Auth",
  clerk: "Clerk",
  "firebase auth": "Firebase Auth",
  rbac: "RBAC",
  "rate limiting": "Rate Limiting",
  cors: "CORS",
  helmet: "Helmet",
  stripe: "Stripe",
  mercadopago: "Mercado Pago",
  "mercado pago": "Mercado Pago",
  twilio: "Twilio",
  openai: "OpenAI",
  claude: "Claude",
  gemini: "Gemini",
  whatsapp: "WhatsApp",
  "google maps": "Google Maps",
  resend: "Resend",
  smtp: "SMTP",
  n8n: "n8n",
};

const ALIAS_CATEGORIA_JSON: Record<string, CategoriaStack> = {
  frontend: "frontend",
  front: "frontend",
  "front end": "frontend",
  ui: "frontend",
  web: "frontend",
  client: "frontend",
  cliente: "frontend",
  backend: "backend",
  back: "backend",
  "back end": "backend",
  server: "backend",
  servidor: "backend",
  api: "backend",
  basedatos: "baseDatos",
  "base datos": "baseDatos",
  "base de datos": "baseDatos",
  database: "baseDatos",
  db: "baseDatos",
  datos: "baseDatos",
  persistencia: "baseDatos",
  infraestructura: "infraestructura",
  infra: "infraestructura",
  devops: "infraestructura",
  deploy: "infraestructura",
  cloud: "infraestructura",
  hosting: "infraestructura",
  seguridad: "seguridad",
  security: "seguridad",
  auth: "seguridad",
  autenticacion: "seguridad",
  integraciones: "integraciones",
  integrations: "integraciones",
  servicios: "integraciones",
  terceros: "integraciones",
  apis: "integraciones",
  comandos: "comandos",
  commands: "comandos",
  scripts: "comandos",
  cli: "comandos",
};

export interface TecnologiaParseada {
  /** Nombre canónico base (ej. "Python", "Next.js"). */
  base: string;
  /** Variante o versión opcional (ej. "3.12", "16", "App Router"). */
  variante?: string;
  /** Clave normalizada sin acentos ni signos para deduplicar por tecnología base. */
  claveBase: string;
  /** Etiqueta final almacenada en proyecto.stack (ej. "Python (3.12)" o "Python"). */
  etiqueta: string;
}

export interface ItemCatalogoStack {
  base: string;
  claveBase: string;
  variantes: string[];
}

export type CatalogoStackPorCategoria = Record<
  CategoriaStack,
  ItemCatalogoStack[]
>;

export interface ConfigCatalogoStack {
  id: "stack_catalogo_estado";
  tipo: "stack_catalogo_estado";
  /**
   * Soft-delete temporal: los proyectos cuya última actualización sea anterior
   * a este timestamp NO alimentan las sugerencias, sin modificar sus stacks.
   */
  ignorarProyectosAntesDe: number;
  /** Soft-delete de presets por defecto para empezar con inputs vacíos. */
  ocultarPresetsDefault: boolean;
  /** Soft-delete individual por claveBase dentro de cada categoría. */
  archivadasPorCategoria: Partial<Record<CategoriaStack, string[]>>;
  /** Catálogo limpio acumulado para proyectos nuevos (agrupado por base + variantes). */
  catalogoActivo: Partial<Record<CategoriaStack, ItemCatalogoStack[]>>;
  actualizadoEn: number;
}

export function normalizarClaveComparacion(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9.+]+/g, " ")
    .trim();
}

export function crearStackVacio(): StackTecnologico {
  return {
    frontend: [],
    backend: [],
    baseDatos: [],
    infraestructura: [],
    seguridad: [],
    integraciones: [],
    comandos: [],
  };
}

export function crearCatalogoStackVacio(): CatalogoStackPorCategoria {
  return {
    frontend: [],
    backend: [],
    baseDatos: [],
    infraestructura: [],
    seguridad: [],
    integraciones: [],
    comandos: [],
  };
}

function resolverNombreCanonico(baseRaw: string): string {
  const limpio = baseRaw.trim().replace(/\s+/g, " ");
  const clave = normalizarClaveComparacion(limpio);
  const sinPuntos = clave.replace(/\./g, "");
  return ALIAS_CANONICOS[clave] ?? ALIAS_CANONICOS[sinPuntos] ?? limpio;
}

/**
 * Parsea una tecnología en `{ base, variante, claveBase, etiqueta }`.
 * - "Python 3.12"      -> base: "Python", variante: "3.12", etiqueta: "Python (3.12)"
 * - "Python (3.12)"    -> base: "Python", variante: "3.12", etiqueta: "Python (3.12)"
 * - "NextJS 16"        -> base: "Next.js", variante: "16", etiqueta: "Next.js (16)"
 * - "PostgreSQL"       -> base: "PostgreSQL", variante: undefined, etiqueta: "PostgreSQL"
 * - En `comandos`, no extrae versión: agrupa por el comando antes de ":".
 */
export function parsearTecnologiaStack(
  raw: string,
  categoria: CategoriaStack
): TecnologiaParseada {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed) {
    return { base: "", claveBase: "", etiqueta: "" };
  }

  if (categoria === "comandos") {
    const idxDosPuntos = trimmed.indexOf(":");
    const cmdBase =
      idxDosPuntos > 0 ? trimmed.slice(0, idxDosPuntos).trim() : trimmed;
    const desc =
      idxDosPuntos > 0 ? trimmed.slice(idxDosPuntos + 1).trim() : undefined;
    return {
      base: cmdBase,
      variante: desc || undefined,
      claveBase: normalizarClaveComparacion(cmdBase),
      etiqueta: desc ? `${cmdBase}: ${desc}` : cmdBase,
    };
  }

  // 1. Formato explícito con paréntesis: "Python (3.12)" o "Next.js (16 / App Router)"
  const matchParen = /^([^(]+?)\s*\(([^)]+)\)\s*$/.exec(trimmed);
  if (matchParen) {
    const base = resolverNombreCanonico(matchParen[1]);
    const variante = matchParen[2].trim();
    const claveBase = normalizarClaveComparacion(base).replace(/\./g, "");
    return {
      base,
      variante: variante || undefined,
      claveBase,
      etiqueta: variante ? `${base} (${variante})` : base,
    };
  }

  // 2. Formato con versión al final: "Python 3.12", "Next.js v16", "Node.js 20 LTS", "React 19.1"
  const matchVersion =
    /^(.+?)\s+(?:v)?(\d+(?:\.\d+)*(?:\s*(?:LTS|beta|rc|alpha|x))?)$/i.exec(
      trimmed
    );
  if (matchVersion) {
    const posibleBase = matchVersion[1].trim();
    const posibleVer = matchVersion[2].trim();
    // Evitar partir nombres que llevan número intrínseco como "OAuth 2" o "HTML 5"
    const claveEntera = normalizarClaveComparacion(trimmed).replace(/\s+/g, "");
    if (!ALIAS_CANONICOS[claveEntera] && posibleBase.length >= 2) {
      const base = resolverNombreCanonico(posibleBase);
      const claveBase = normalizarClaveComparacion(base).replace(/\./g, "");
      return {
        base,
        variante: posibleVer,
        claveBase,
        etiqueta: `${base} (${posibleVer})`,
      };
    }
  }

  const base = resolverNombreCanonico(trimmed);
  const claveBase = normalizarClaveComparacion(base).replace(/\./g, "");
  return {
    base,
    claveBase,
    etiqueta: base,
  };
}

/**
 * Formatea una etiqueta limpia a partir de base y variante opcional.
 */
export function formatearEtiquetaTecnologia(
  base: string,
  variante?: string,
  categoria: CategoriaStack = "frontend"
): string {
  const b = base.trim();
  const v = (variante || "").trim();
  if (!b) return "";
  if (categoria === "comandos") {
    return v ? `${b}: ${v}` : b;
  }
  return v ? `${b} (${v})` : b;
}

/**
 * Inserta o actualiza una tecnología dentro de una categoría:
 * - Si ya existe la misma `claveBase` y llega una variante nueva (ej. Python -> Python (3.12)
 *   o Python (3.11) -> Python (3.12)), actualiza el chip existente en lugar de duplicar.
 * - Si no existe, la agrega normalizada.
 */
export function agregarOActualizarTecnologia(
  listaActual: string[],
  rawItem: string,
  categoria: CategoriaStack
): {
  lista: string[];
  accion: "agregada" | "actualizada" | "sin_cambio";
  parseada: TecnologiaParseada;
} {
  const parseada = parsearTecnologiaStack(rawItem, categoria);
  if (!parseada.etiqueta) {
    return { lista: listaActual, accion: "sin_cambio", parseada };
  }

  const idxExistente = listaActual.findIndex(
    (item) =>
      parsearTecnologiaStack(item, categoria).claveBase === parseada.claveBase
  );

  if (idxExistente === -1) {
    return {
      lista: [...listaActual, parseada.etiqueta],
      accion: "agregada",
      parseada,
    };
  }

  const existente = parsearTecnologiaStack(
    listaActual[idxExistente],
    categoria
  );
  // Si el entrante trae variante distinta (o reemplaza a uno sin variante), actualizamos in-place
  if (parseada.variante && parseada.variante !== existente.variante) {
    const copia = [...listaActual];
    copia[idxExistente] = parseada.etiqueta;
    return { lista: copia, accion: "actualizada", parseada };
  }

  // Si el existente estaba escrito con un alias no canónico (ej. "nextjs"), normalizamos
  if (listaActual[idxExistente] !== existente.etiqueta && !parseada.variante) {
    const copia = [...listaActual];
    copia[idxExistente] = existente.etiqueta;
    return { lista: copia, accion: "actualizada", parseada: existente };
  }

  return { lista: listaActual, accion: "sin_cambio", parseada: existente };
}

export function deduplicarListaCategoria(
  lista: string[],
  categoria: CategoriaStack
): string[] {
  let acc: string[] = [];
  for (const item of lista) {
    acc = agregarOActualizarTecnologia(acc, item, categoria).lista;
  }
  return acc;
}

/**
 * Fusiona tecnologías en un catálogo por categoría, agrupando variantes
 * (ej. Python -> ["3.11", "3.12"]) sin duplicar la tecnología base.
 */
export function registrarStackEnCatalogo(
  catalogoActual: Partial<Record<CategoriaStack, ItemCatalogoStack[]>>,
  stack: Partial<StackTecnologico>
): Partial<Record<CategoriaStack, ItemCatalogoStack[]>> {
  const siguiente: Partial<Record<CategoriaStack, ItemCatalogoStack[]>> = {};

  for (const cat of CATEGORIAS_STACK) {
    const items = (catalogoActual[cat] ?? []).map((it) => ({
      ...it,
      variantes: [...it.variantes],
    }));

    for (const raw of stack[cat] ?? []) {
      const p = parsearTecnologiaStack(raw, cat);
      if (!p.claveBase) continue;

      const existente = items.find((it) => it.claveBase === p.claveBase);
      if (!existente) {
        items.push({
          base: p.base,
          claveBase: p.claveBase,
          variantes: p.variante ? [p.variante] : [],
        });
      } else if (
        p.variante &&
        !existente.variantes.some(
          (v) =>
            normalizarClaveComparacion(v) ===
            normalizarClaveComparacion(p.variante!)
        )
      ) {
        existente.variantes.push(p.variante);
      }
    }

    if (items.length > 0) {
      siguiente[cat] = items;
    }
  }

  return siguiente;
}

function extraerStringsDeValor(val: unknown): string[] {
  if (typeof val === "string") {
    return val
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (!Array.isArray(val)) return [];
  const salida: string[] = [];
  for (const elem of val) {
    if (typeof elem === "string") {
      const t = elem.trim();
      if (t) salida.push(t);
    } else if (elem && typeof elem === "object") {
      const obj = elem as Record<string, unknown>;
      const nombre =
        typeof obj.nombre === "string"
          ? obj.nombre.trim()
          : typeof obj.name === "string"
            ? obj.name.trim()
            : typeof obj.tecnologia === "string"
              ? obj.tecnologia.trim()
              : "";
      const version =
        typeof obj.version === "string"
          ? obj.version.trim()
          : typeof obj.variante === "string"
            ? obj.variante.trim()
            : "";
      if (nombre) {
        salida.push(version ? `${nombre} (${version})` : nombre);
      }
    }
  }
  return salida;
}

export type ResultadoParseoStackIA =
  | {
      ok: true;
      stack: Partial<StackTecnologico>;
      categoriasDetectadas: CategoriaStack[];
      totalItems: number;
    }
  | { ok: false; error: string };

/**
 * Parser tolerante para JSON de Stack devuelto por una IA:
 * - Limpia cercas ```json ... ``` y texto suelto alrededor.
 * - Desenvuelve `{ stack: { ... } }` automáticamente.
 * - Acepta alias de categorías (`base_datos`, `database`, `db`, `infra`, etc.).
 * - Normaliza y deduplica cada tecnología (Base + Variante).
 */
export function parsearStackIA(rawText: string): ResultadoParseoStackIA {
  const limpio = rawText.trim();
  if (!limpio) {
    return { ok: false, error: "Pegá el bloque JSON generado por la IA." };
  }

  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(limpio);
  let candidato = fenceMatch ? fenceMatch[1].trim() : limpio;

  const primerLlave = candidato.indexOf("{");
  const ultimaLlave = candidato.lastIndexOf("}");
  if (primerLlave !== -1 && ultimaLlave > primerLlave) {
    candidato = candidato.slice(primerLlave, ultimaLlave + 1);
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(candidato);
  } catch {
    return {
      ok: false,
      error:
        "No se pudo leer el JSON. Revisá que las llaves y comillas estén cerradas.",
    };
  }

  if (!parsedRaw || typeof parsedRaw !== "object" || Array.isArray(parsedRaw)) {
    return {
      ok: false,
      error: "El JSON debe ser un objeto con las capas del stack.",
    };
  }

  const raiz = parsedRaw as Record<string, unknown>;
  const origen =
    raiz.stack && typeof raiz.stack === "object" && !Array.isArray(raiz.stack)
      ? (raiz.stack as Record<string, unknown>)
      : raiz;

  const stackResultado: Partial<StackTecnologico> = {};
  const categoriasDetectadas: CategoriaStack[] = [];
  let totalItems = 0;

  for (const [claveRaw, valor] of Object.entries(origen)) {
    const claveNorm = normalizarClaveComparacion(claveRaw.replace(/_/g, " "));
    const cat =
      ALIAS_CATEGORIA_JSON[claveNorm] ??
      ALIAS_CATEGORIA_JSON[claveRaw.toLowerCase()];
    if (!cat) continue;

    const listaRaw = extraerStringsDeValor(valor);
    const listaLimpia = deduplicarListaCategoria(
      [...(stackResultado[cat] ?? []), ...listaRaw],
      cat
    );
    stackResultado[cat] = listaLimpia;
    if (!categoriasDetectadas.includes(cat)) {
      categoriasDetectadas.push(cat);
    }
  }

  for (const cat of categoriasDetectadas) {
    totalItems += (stackResultado[cat] ?? []).length;
  }

  if (categoriasDetectadas.length === 0) {
    return {
      ok: false,
      error:
        "No se encontraron capas válidas (frontend, backend, baseDatos, infraestructura, seguridad, integraciones o comandos).",
    };
  }

  return {
    ok: true,
    stack: stackResultado,
    categoriasDetectadas,
    totalItems,
  };
}

/**
 * Fusiona un stack parcial importado con el stack actual del proyecto en modo
 * "sumar" (mantiene las capas no enviadas y actualiza variantes por base) o
 * "reemplazar" (sustituye solo las capas presentes o todas si se indica).
 */
export function combinarStacks(
  actual: StackTecnologico,
  entrante: Partial<StackTecnologico>,
  modo: "sumar" | "reemplazar"
): StackTecnologico {
  const resultado = crearStackVacio();

  for (const cat of CATEGORIAS_STACK) {
    const tieneEntrante = entrante[cat] !== undefined;
    if (modo === "reemplazar") {
      resultado[cat] = tieneEntrante
        ? deduplicarListaCategoria(entrante[cat] ?? [], cat)
        : (actual[cat] ?? []);
    } else {
      const baseLista = [...(actual[cat] ?? [])];
      resultado[cat] = deduplicarListaCategoria(
        [...baseLista, ...(entrante[cat] ?? [])],
        cat
      );
    }
  }

  return resultado;
}

/**
 * Genera el prompt listo para copiar a la IA con tu catálogo limpio actual
 * agrupado por categoría, evitando que invente sinónimos o duplique versiones.
 */
export function generarPromptStackIA(
  catalogo: CatalogoStackPorCategoria,
  stackActualProyecto?: Partial<StackTecnologico>
): string {
  const lineasCatalogo: string[] = [];
  for (const cat of CATEGORIAS_STACK) {
    const items = catalogo[cat] ?? [];
    if (items.length === 0) continue;
    const formateados = items.map((it) =>
      it.variantes.length > 0
        ? `${it.base} [variantes usadas: ${it.variantes.join(", ")}]`
        : it.base
    );
    lineasCatalogo.push(`- ${cat}: ${formateados.join(" · ")}`);
  }

  const lineasActual: string[] = [];
  if (stackActualProyecto) {
    for (const cat of CATEGORIAS_STACK) {
      const arr = stackActualProyecto[cat] ?? [];
      if (arr.length > 0) {
        lineasActual.push(`- ${cat}: ${arr.join(", ")}`);
      }
    }
  }

  return `<rol>
Sos mi arquitecto de software. Definí o actualizá el stack tecnológico de este proyecto devolviendo un JSON limpio y sin duplicados para importar en MateCode.
</rol>

<catalogo_stack_existente>
Tecnologías que ya uso en mis proyectos (REUTILIZÁ estos nombres base exactos cuando aplique para no crear duplicados):
${
  lineasCatalogo.length > 0
    ? lineasCatalogo.join("\n")
    : "- (catálogo limpio: proponé nombres canónicos estándar como Next.js, Python, PostgreSQL, Docker)"
}
</catalogo_stack_existente>

${
  lineasActual.length > 0
    ? `<stack_actual_del_proyecto>\n${lineasActual.join("\n")}\n</stack_actual_del_proyecto>\n\n`
    : ""
}<reglas>
1. Usá nombres canónicos cortos y consistentes (ej. "Next.js", "Python", "PostgreSQL", "Tailwind", no "NextJS" ni "Postgres").
2. Si especificás una versión o variante, usá SIEMPRE el formato "Tecnología (versión)" — ej. "Python (3.12)", "Next.js (16)", "Node.js (22 LTS)". Así el sistema la agrupa como variante de la misma tecnología base sin duplicar.
3. Ubicá cada tecnología estrictamente en su capa correspondiente. Si una capa no aplica, dejala como array vacío [].
4. En "comandos" usá formato "comando: descripción breve" (ej. "npm run dev: Levanta servidor local").
5. No uses emojis de colores.
</reglas>

<salida_requerida>
Devolvé ÚNICAMENTE un bloque JSON con estas 7 claves exactas (sin texto alrededor):
\`\`\`json
{
  "frontend": ["Next.js (16)", "Tailwind"],
  "backend": ["Python (3.12)", "FastAPI"],
  "baseDatos": ["PostgreSQL", "Supabase"],
  "infraestructura": ["Vercel", "Docker"],
  "seguridad": ["Supabase Auth", "CORS"],
  "integraciones": ["Mercado Pago", "Resend"],
  "comandos": [
    "npm run dev: Inicia el servidor de desarrollo",
    "npm run build: Construcción de producción"
  ]
}
\`\`\`
</salida_requerida>`;
}
