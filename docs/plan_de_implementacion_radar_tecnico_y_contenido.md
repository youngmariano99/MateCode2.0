# Plan Maestro de Implementación: Radar Técnico, Base de Conocimiento Viva e Integración con Contenido

> **Cómo usar este archivo:** Guardalo en la raíz de tu proyecto (o en `/docs/plan-radar.md`) y pegá el **Prompt de Arranque (Fase 1)** en tu IA de programación adjuntando o referenciando este archivo.

---

## Prompt de Arranque para tu IA de Programación (Copiar y Pegar)

```text
Actuá como Arquitecto de Software Senior y Frontend Engineer experto en Next.js, TypeScript, Dexie (IndexedDB), Supabase y diseño PWA Mobile-First.

Adjunto/referencio el documento `plan_radar_tecnico_y_contenido.md` que contiene la arquitectura completa en 5 fases para refaccionar nuestro módulo `ModalDiarioTecnico` y su endpoint `/api/noticias`, transformándolo en un Radar de Inteligencia Técnica y Comercial con Memoria Viva conectado a nuestro módulo de Contenido (`NODEXA-SOP-MKT-01`).

TU MISIÓN AHORA (SOLO FASE 1):
1. Antes de escribir código, inspeccioná los archivos existentes del proyecto para reciclar patrones, tipos y servicios reales:
   - Configuración actual de Dexie (tablas, versiones, índices).
   - `QueueService` y cómo se registra la sincronización offline-first con Supabase.
   - `api/noticias/route.ts` y `gemini-fallback.ts`.
   - `ModalDiarioTecnico` y componentes UI/tokens de diseño actuales.
   - `armar-contexto-contenido.service.ts` y `contenido-ia.entity.ts` (solo para lectura de contexto en esta fase).
2. Implementá ÚNICAMENTE la **FASE 1** siguiendo 1:1 las especificaciones del plan.
3. No toques todavía la UI de `ModalDiarioTecnico` ni la lógica de `/api/noticias` (eso corresponde a Fases 2 y 3).
4. Al finalizar la Fase 1:
   - Verificá que el tipado (`tsc`) y el build pasen sin errores.
   - Entregame el script SQL completo (`CREATE TABLE`, índices y políticas RLS acordes a mis otras tablas) para ejecutarlo manualmente en Supabase.
   - Entregame un resumen breve de los archivos creados/modificados y **DETENETE**. No avances a la Fase 2 hasta que yo pruebe, corra el SQL en Supabase y te dé el OK explícito.
```

---

## Reglas Globales de Arquitectura y Diseño (Obligatorias en todas las fases)

1. **Reciclar antes de crear:** Usar la instancia existente de Dexie, `QueueService` para sincronización con Supabase, `generarConGeminiFallback` (`gemini-fallback.ts`), Zod para validación y los componentes UI/tokens de color ya presentes en la app (Tailwind / tema claro-oscuro actual). No inventar paletas externas que rompan la estética del proyecto.
2. **PWA Mobile-First obligatoria:** Toda nueva interfaz debe ser 100% responsive y cómoda en celular (`360px–430px`) y desktop, respetando `100dvh`, áreas seguras (`pb-safe`), targets táctiles mínimos de `44x44px` y scroll horizontal suave para filtros.
3. **Cero emojis de colores ni ruido visual:** Prohibido usar emojis decorativos. Usar exclusivamente iconos vectoriales de la librería ya instalada en el proyecto (ej. Lucide, `strokeWidth={1.75}`), jerarquía tipográfica limpia, bordes sutiles (`border-border/60`) y acentos cromáticos sobrios.
4. **Eficiencia extrema de API (Consumo mínimo):**
   - Ingesta diaria: deduplicación previa en servidor (0 tokens en repetidos) + 1 sola llamada batch a Gemini Flash/Flash-Lite.
   - Búsqueda de herramientas: 100% local en Dexie (0 tokens, < 50ms).
   - Informes y Digest: enfoque híbrido (Descarga directa `.md`/`.json` + Copiar Prompt con Contexto [0 tokens] + Generación opcional con Gemini).
5. **SQL manual en Supabase:** No asumir migraciones automáticas. Generar el script SQL para ejecución manual al cierre de la Fase 1.
6. **Ejecución estricta por fases:** Completar una fase, validar build sin errores y esperar confirmación del usuario antes de iniciar la siguiente.

---

## FASE 1: Modelo de Datos, Memoria Viva (Compresión) y Seed de Fuentes

**Objetivo:** Crear la base offline-first en Dexie + registro en `QueueService` para Supabase, con lógica de compresión por entidad y poda automática, sin alterar aún el frontend ni el endpoint actual.

### 1.1. Entidades y esquemas Zod (`radar.entity.ts`)

Definir dos tablas nuevas en Dexie y registrarlas en `QueueService`:

#### A. Tabla `radar_capsula` (Base de conocimiento comprimida — "Ficha Viva")

- `id`: `string` (UUID)
- `entidadClave`: `string` (**indexado** — slug normalizado, ej: `openai-api`, `arca-wsfe`, `ig-reels-retencion`, `imgly-bg-removal`). Permite sobrescribir versiones viejas y evitar acumulación obsoleta.
- `urlHash`: `string` (**indexado** — hash de la URL normalizada para deduplicación previa a la IA).
- `url`: `string`
- `fuenteNombre`: `string`
- `titulo`: `string` (en español, directo, sin clickbait, máx. 110 chars)
- `queEs`: `string` (1–2 frases técnicas concretas, máx. 240 chars)
- `aplicacionComercial`: `string` (1–2 frases: cómo aplicarlo a desarrollo, servicios PyME o contenido, máx. 240 chars)
- `problemaQueResuelve`: `string` (texto rico en sinónimos funcionales para búsqueda local, ej: `"quitar fondo imagen browser cliente sin servidor ocr factura"`)
- `cambioRespectoAnterior`: `string | null` (si reemplazó una cápsula previa con igual `entidadClave`, resume qué cambió)
- `eje`: enum extensible:
  - `"IA Comercios"`
  - `"Dev, IDEs y Datos"`
  - `"ERP y Benchmarking"`
  - `"Normativa y ARCA"`
  - `"Ciberseguridad"`
  - `"Servicios PyME"`
  - `"Algoritmo Redes"`
  - `"Otros"`
- `tags`: `string[]` (2 a 4 tags cortos en minúscula)
- `relevancia`: `number` (1 a 10)
- `esHerramienta`: `boolean` (`true` si es librería, repo, SDK, SaaS o herramienta instalable/usable)
- `guardadaEnBanco`: `boolean` (`true` = protegida contra poda automática, disponible para informes y consultas)
- `vista`: `boolean` (default `false`)
- `enviadaAContenido`: `boolean` (default `false`)
- `fechaPublicacion`: `string` (ISO)
- `fechaActualizacion`: `string` (ISO — se actualiza al reemplazar una entidad)
- `version`: `number` (default `1`, se incrementa al reemplazar)

#### B. Tabla `radar_fuente` (Fuentes configurables por el usuario)

- `id`: `string`
- `nombre`: `string`
- `tipo`: `"rss" | "google_news_rss" | "hn_algolia"`
- `urlOQuery`: `string` (URL del feed RSS o query de búsqueda)
- `ejeSugerido`: `EjeTematico`
- `activa`: `boolean`
- `ultimaSincronizacion`: `string | null`

### 1.2. Servicio de Memoria Viva (`radar-memoria.service.ts`)

- **Upsert por `entidadClave` (Compresión automática):**
  - Al guardar una cápsula nueva, buscar si ya existe una con igual `entidadClave`.
  - Si **existe**: actualizar `titulo`, `url`, `urlHash`, `queEs`, `aplicacionComercial`, `problemaQueResuelve`, `cambioRespectoAnterior`, `tags`, `relevancia`, `fechaActualizacion`, incrementar `version + 1`, setear `vista: false` (para que vuelva a aparecer como novedad actualizada) y **preservar** `guardadaEnBanco` si ya era `true`.
  - Si **no existe**: insertar nuevo registro.
- **Poda automática (`podarCapsulasObsoletas()`):**
  - Eliminar registros donde `guardadaEnBanco === false && vista === true` con más de **30 días** desde `fechaActualizacion`.
  - Eliminar registros con `relevancia < 7 && guardadaEnBanco === false` con más de **7 días**.
- **Helpers de consulta rápida:**
  - `obtenerUrlsConocidas(dias = 45): Promise<string[]>`
  - `obtenerEntidadesExistentes(limite = 80): Promise<string[]>`
  - `buscarEnBancoLocal(query: string, filtros): Promise<RadarCapsula[]>` (búsqueda rápida sin API sobre `problemaQueResuelve`, `titulo`, `queEs`, `aplicacionComercial` y `tags`).

### 1.3. Seed inicial de fuentes gratuitas (`radar-fuentes.seed.ts`)

Función idempotente (solo inserta si `radar_fuente` está vacía) con fuentes gratuitas sin API key:

- **HN Algolia (`hn_algolia`):** `tags=(story,show_hn)&numericFilters=points>=100` → Eje `"Dev, IDEs y Datos"`.
- **Dev, IDEs con IA y Datos (`rss` / `google_news_rss`):**
  - Simon Willison's Weblog (`https://simonwillison.net/atom/everything/`)
  - Hugging Face Blog (`https://huggingface.co/blog/feed.xml`)
  - Supabase Blog (`https://supabase.com/rss.xml`)
  - Vercel Blog (`https://vercel.com/atom`)
  - Google News RSS: `("Claude Code" OR "Cursor IDE" OR "Antigravity" OR "Anthropic" OR "OpenAI API") (lanzamiento OR actualización OR SDK)`
- **IA Comercios y Automatización:**
  - n8n Blog (`https://blog.n8n.io/rss/`)
  - Google News RSS: `("automatización" OR "agentes IA") ("pymes" OR "comercios" OR "WhatsApp")`
- **ERP y Benchmarking (`google_news_rss`):**
  - `("Odoo" OR "SAP" OR "Oracle NetSuite" OR "Microsoft Dynamics") (actualización OR ERP OR IA)`
  - `("Tango Gestión" OR "Contabilium" OR "ERP Argentina") (actualización OR integración OR facturación)`
- **Normativa Legal y ARCA (`google_news_rss`):**
  - `("ARCA" OR "AFIP") ("facturación electrónica" OR "webservice" OR "resolución general" OR "compliance")`
- **Ciberseguridad (`rss`):**
  - The Hacker News (`https://feeds.feedburner.com/TheHackersNews`)
  - GitHub Security Blog (`https://github.blog/category/security/feed/`)
- **Algoritmo y Formatos de Redes (`rss`):**
  - Social Media Today (`https://www.socialmediatoday.com/feeds/news/`)
  - Buffer Resources (`https://buffer.com/resources/rss/`)
  - Later Blog (`https://later.com/blog/feed/`)

### 1.4. Criterio de Cierre de Fase 1

- Build y tipos en verde.
- Entregar script SQL listo para Supabase (`radar_capsula` y `radar_fuente` con índices y RLS).
- **FRENAR y esperar OK del usuario.**

---

## FASE 2: Backend de Ingesta Inteligente y Filtro Portero (`POST /api/noticias`)

**Objetivo:** Reemplazar la lógica actual de Firebase HN en `api/noticias/route.ts` por el agregador multi-fuente con deduplicación previa y extracción enriquecida.

### 2.1. Especificación del endpoint

1. Instalar `rss-parser`.
2. Payload de entrada en `POST /api/noticias`:
   ```ts
   {
     fuentesActivas: RadarFuente[];
     urlsConocidas: string[];       // urlHashes de los últimos 45 días en Dexie
     entidadesExistentes: string[]; // hasta 80 entidadClave vigentes para fomentar reemplazo
     soloModoAhorro?: boolean;      // fallback sin IA si el usuario lo fuerza
     forzarRefresh?: boolean;
   }
   ```
3. **Recolección paralela segura (`Promise.allSettled`, timeout `5000ms` por fuente):**
   - `hn_algolia`: `https://hn.algolia.com/api/v1/search_by_date?tags=(story,show_hn)&numericFilters=points>=100,created_at_i>${hace72Horas}&hitsPerPage=15`.
   - `google_news_rss`: `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=es-419&gl=AR&ceid=AR:es-419` parseado con `rss-parser`.
   - `rss`: parsear con `rss-parser`, tomando máximo los 4 ítems más recientes por fuente.
4. **Deduplicación y balanceo antes de IA (Costo $0):**
   - Normalizar URLs (remover parámetros `utm_*`, trailing slash) y descartar todo lo que coincida con `urlsConocidas`.
   - Seleccionar máximo **15 candidatos nuevos** por sincronización, balanceando entre los ejes activos para que una sola fuente no monopolice el lote.
   - Si no hay candidatos nuevos, retornar `{ capsulas: [], sinNovedades: true }` sin llamar a Gemini.
   - Extraer `snippet`: usar `item.contentSnippet` recortado a 450 caracteres.
5. **Procesamiento Batch con `generarConGeminiFallback`:**
   - Prompt estructurado con salida JSON validada con Zod que incluya:
     - Perfil: desarrollador full-stack y creador de software modular/ERP para PyMEs y comercios en Argentina; busca herramientas concretas, librerías, alertas ARCA/compliance, benchmarking ERP, ciberseguridad práctica y reglas reales de distribución en redes (cero humo/clickbait).
     - Lista `entidadesExistentes`: instruir que si un ítem actualiza una herramienta o regla ya listada, reutilice exactamente el mismo `entidadClave` y complete `cambioRespectoAnterior`.
     - Filtro estricto: asignar `relevancia < 7` a opiniones vacías, drama corporativo, clickbait tipo "X IA mató a Y app" o ciencia sin aplicación práctica.
   - Si falla Gemini o `soloModoAhorro: true`, degradar limpiamente al clasificador local sin romper el flujo.

### 2.2. Criterio de Cierre de Fase 2

- Build y tipos en verde.
- Endpoint probado y validado con Zod.
- **FRENAR y esperar OK del usuario.**

---

## FASE 3: Rediseño UX/UI Editorial de `ModalDiarioTecnico` (PWA Mobile-First)

**Objetivo:** Rediseñar el modal existente para que sea rápido, claro, libre de humo y genere hábito positivo de lectura diaria tanto en celular como en desktop.

### 3.1. Requisitos No Funcionales de Diseño (Estrictos)

- **Estética editorial limpia:** Cero emojis de colores. Iconos Lucide (`strokeWidth={1.75}`), bordes `border-border/60`, contraste claro entre fondo del modal y tarjetas, respetando 100% los tokens de tema existentes en la app.
- **Psicología de hábito positivo (Lote finito):**
  - En la pestaña **Hoy**, mostrar encabezado compacto con progreso real (_"5 novedades de alto impacto hoy · 2 revisadas"_) + barra de progreso minimalista de `2px`.
  - Al terminar las pendientes, mostrar estado vacío satisfactorio (_"Estás al día. Sin ruido pendiente."_) con timestamp de última sincronización.
  - Al pulsar **"Listo"**, colapsar la tarjeta suavemente y ofrecer toast con **"Deshacer"** (5s).
- **Ergonomía PWA:**
  - Mobile (`< 640px`): modal full-screen (`100dvh` x `100vw`, `rounded-none`), header sticky, chips con scroll horizontal (`overflow-x-auto no-scrollbar snap-x`), botones de acción con altura mínima `44px`.
  - Desktop (`>= 640px`): modal amplio (`max-w-5xl h-[88dvh]`), columna editorial centrada (`max-w-2xl`) en _Hoy_ y grilla de 2 columnas en _Banco_.
- **Carga instantánea (0ms):** Leer inmediatamente desde Dexie al abrir. Sincronizar en segundo plano con `/api/noticias` solo si pasaron > 12 horas desde la última sync o si el usuario toca **"Actualizar"**.

### 3.2. Las 4 Pestañas del Modal

1. **`Hoy` (Feed de Decisión):**
   - Muestra `vista === false && relevancia >= 7`, ordenado por `relevancia DESC, fechaActualizacion DESC`.
   - Toggle discreto para ver ítems de baja relevancia si se desea.
   - Si `version > 1` y existe `cambioRespectoAnterior`, mostrar etiqueta sobria `Actualizado` + 1 línea con el cambio.
   - **Anatomía de tarjeta (lectura en 8s):**
     - Meta: Badge de Eje + Fuente + Tiempo relativo + Score (`9/10` monospace) + badge `Herramienta` (si `esHerramienta`).
     - Titular: semibold, máx. 2 líneas.
     - `Qué es`: 1–2 líneas en texto secundario.
     - `Aplicación`: bloque con borde lateral de acento (`bg-muted/40 border-l-2 pl-3 py-1.5`).
     - Acciones (4 botones claros): `Guardar` (bookmark) · `+ Idea` (placeholder hasta Fase 5) · `Fuente` (link externo) · `Listo` (marca vista).
2. **`Banco` (Base de Conocimiento y Buscador de Herramientas):**
   - Input prominente de búsqueda local instantánea (0 tokens): _"Buscar herramienta o solución (ej: quitar fondo imagen, webservice ARCA, OCR)..."_.
   - Chips de filtro: `Solo Herramientas`, `Guardadas`, `Todas`, filtro por `Eje` y rango temporal real (`Semana`, `Mes`, `Año`, `Todo` sobre `fechaActualizacion`).
   - Edición persistente de tags (Dexie + Supabase) y selección múltiple para enviar cápsulas a _Informes_.
3. **`Informes`:** Tab placeholder limpio (se implementa en Fase 4).
4. **`Fuentes`:** Lista de `radar_fuente` con switch On/Off y formulario compacto para agregar nuevas fuentes RSS o búsquedas de Google News.

### 3.3. Criterio de Cierre de Fase 3

- Verificar diseño en mobile (`375x812`) y desktop sin overflow horizontal.
- Build en verde.
- **FRENAR y esperar OK del usuario.**

---

## FASE 4: Informes, Consultor IA Híbrido y Digest Semanal Descargable

**Objetivo:** Transformar el banco guardado en entregables descargables e informes precisos con mínimo consumo de API.

### 4.1. Exportación y Digest Semanal (`radar-export.service.ts`) — 0 Tokens

- Botón **"Digest Semanal"** accesible en el header/pestaña _Informes_:
  - Toma cápsulas de los últimos 7 días con `relevancia >= 7` o `guardadaEnBanco === true`, agrupadas por Eje.
  - Descarga directa en **`.md`** (formato ejecutivo con links a fuentes primarias) y **`.json`** compacto (optimizado para subir a NotebookLM / Claude / ChatGPT).

### 4.2. Pestaña `Informes` (Consultor Híbrido)

- Selector de contexto: cápsulas elegidas manualmente desde _Banco_ o presets de 1 clic (_Última semana_, _Todo mi Banco guardado_, _Por Eje_).
- Indicador estimado de tamaño de contexto (ej. _"12 cápsulas · ~1.800 tokens"_).
- Input para objetivo o consulta (ej. _"Armar propuesta de automatización con IA para comercio"_).
- Dos acciones:
  1. **`Copiar Prompt + Contexto` (0 tokens):** Copia al portapapeles un prompt listo para IA externa con las cápsulas comprimidas y sus fuentes.
  2. **`Generar Informe Aquí` (Gemini):** Llama a `POST /api/noticias/informe` (usando `generarConGeminiFallback`) con únicamente las cápsulas seleccionadas y la consulta. Renderiza el Markdown resultante con botones de **Copiar** y **Descargar `.md`**, citando estrictamente las fuentes del contexto.

### 4.3. Criterio de Cierre de Fase 4

- Probar descarga `.md`/`.json`, copiado de prompt y generación de informe.
- Build en verde.
- **FRENAR y esperar OK del usuario.**

---

## FASE 5: Integración con el Módulo de Contenido (`NODEXA-SOP-MKT-01`)

**Objetivo:** Conectar el Radar con la cinta de producción de contenido sin romper esquemas Zod ni estaciones existentes.

### 5.1. Puente 1 — Inyección de Reglas de Algoritmo (`armar-contexto-contenido.service.ts`)

- Leer desde Dexie las cápsulas de `radar_capsula` con `eje === "Algoritmo Redes"` (priorizando `guardadaEnBanco === true` y más recientes, **límite estricto de 6 cápsulas**).
- Anexar al contexto de las **Etapas 2 (Plan) y 3 (Guiones)** en `estacion-planificar.tsx`:
  ```text
  === REGLAS VIGENTES DE FORMATO Y ALGORITMO (RADAR ACTUALIZADO) ===
  Aplicar estas pautas al diseñar ganchos, texto_pantalla, seo_audio y bucle,
  SIEMPRE subordinadas a las 4 Leyes "Cero" (sin emojis de colores, sin humo, sin urgencia falsa, sin tecnicismos):
  - [titulo]: [aplicacionComercial] (Act: YYYY-MM-DD)
  ```
- Mostrar en `estacion-planificar.tsx` un indicador sutil con switch rápido para incluir/excluir estas reglas.

### 5.2. Puente 2 — Botón `+ Idea` en tarjetas del Radar

- Al pulsar `+ Idea` en `ModalDiarioTecnico`:
  - Mapear automáticamente `pilar` según eje (`Normativa y ARCA` / `IA Comercios` / `Ciberseguridad` → `"Tips"`; `ERP y Benchmarking` / `Servicios PyME` → `"Clips"`; `Dev, IDEs y Datos` / `Algoritmo Redes` → `"Quips"`) y sugerir `persona` (`"Dueño Consolidado" | "Comerciante Desbordado" | "Emprendedor de Trinchera"`).
  - Insertar en la tabla Dexie `idea_contenido` (y encolar en `QueueService`) con `seleccionar: false` (entra al backlog de **① Planificar** sin alterar el ciclo activo).
  - Actualizar `enviadaAContenido: true` en la cápsula y mostrar estado `En Backlog`.

### 5.3. Criterio de Cierre de Fase 5

- Verificar que el flujo de **① Planificar** (Etapas 1, 2 y 3) siga validando con Zod sin errores y que `+ Idea` aparezca en el backlog de `idea_contenido`.
- Build final en verde.
