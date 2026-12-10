import type { RadarFuente } from "./radar.entity";

// ============================================================================
// Seed inicial de fuentes gratuitas / open-source (sin API key).
// IDs determinísticos para garantizar idempotencia entre dispositivos y
// sincronizaciones con Supabase.
// ============================================================================

export const RADAR_FUENTES_SEED: RadarFuente[] = [
  // 1. HN Algolia
  {
    id: "rf_hn_algolia",
    nombre: "Hacker News (Algolia)",
    tipo: "hn_algolia",
    urlOQuery: "tags=(story,show_hn)&numericFilters=points>=100",
    ejeSugerido: "Dev, IDEs y Datos",
    activa: true,
    ultimaSincronizacion: null,
  },

  // 2. Dev, IDEs con IA y Datos
  {
    id: "rf_simon_willison",
    nombre: "Simon Willison's Weblog",
    tipo: "rss",
    urlOQuery: "https://simonwillison.net/atom/everything/",
    ejeSugerido: "Dev, IDEs y Datos",
    activa: true,
    ultimaSincronizacion: null,
  },
  {
    id: "rf_huggingface_blog",
    nombre: "Hugging Face Blog",
    tipo: "rss",
    urlOQuery: "https://huggingface.co/blog/feed.xml",
    ejeSugerido: "Dev, IDEs y Datos",
    activa: true,
    ultimaSincronizacion: null,
  },
  {
    id: "rf_supabase_blog",
    nombre: "Supabase Blog",
    tipo: "rss",
    urlOQuery: "https://supabase.com/rss.xml",
    ejeSugerido: "Dev, IDEs y Datos",
    activa: true,
    ultimaSincronizacion: null,
  },
  {
    id: "rf_vercel_blog",
    nombre: "Vercel Blog",
    tipo: "rss",
    urlOQuery: "https://vercel.com/atom",
    ejeSugerido: "Dev, IDEs y Datos",
    activa: true,
    ultimaSincronizacion: null,
  },
  {
    id: "rf_gnews_ides_ia",
    nombre: "Google News: IDEs IA y SDKs",
    tipo: "google_news_rss",
    urlOQuery:
      '("Claude Code" OR "Cursor IDE" OR "Antigravity" OR "Anthropic" OR "OpenAI API") (lanzamiento OR actualización OR SDK)',
    ejeSugerido: "Dev, IDEs y Datos",
    activa: true,
    ultimaSincronizacion: null,
  },

  // 3. IA Comercios y Automatización
  {
    id: "rf_n8n_blog",
    nombre: "n8n Blog",
    tipo: "rss",
    urlOQuery: "https://blog.n8n.io/rss/",
    ejeSugerido: "IA Comercios",
    activa: true,
    ultimaSincronizacion: null,
  },
  {
    id: "rf_gnews_ia_pymes",
    nombre: "Google News: Automatización e IA PyMEs",
    tipo: "google_news_rss",
    urlOQuery:
      '("automatización" OR "agentes IA") ("pymes" OR "comercios" OR "WhatsApp")',
    ejeSugerido: "IA Comercios",
    activa: true,
    ultimaSincronizacion: null,
  },

  // 4. ERP y Benchmarking
  {
    id: "rf_gnews_erp_global",
    nombre: "Google News: ERP Global y Benchmarking",
    tipo: "google_news_rss",
    urlOQuery:
      '("Odoo" OR "SAP" OR "Oracle NetSuite" OR "Microsoft Dynamics") (actualización OR ERP OR IA)',
    ejeSugerido: "ERP y Benchmarking",
    activa: true,
    ultimaSincronizacion: null,
  },
  {
    id: "rf_gnews_erp_argentina",
    nombre: "Google News: ERP Argentina",
    tipo: "google_news_rss",
    urlOQuery:
      '("Tango Gestión" OR "Contabilium" OR "ERP Argentina") (actualización OR integración OR facturación)',
    ejeSugerido: "ERP y Benchmarking",
    activa: true,
    ultimaSincronizacion: null,
  },

  // 5. Normativa Legal y ARCA
  {
    id: "rf_gnews_arca_normativa",
    nombre: "Google News: ARCA y Facturación Electrónica",
    tipo: "google_news_rss",
    urlOQuery:
      '("ARCA" OR "AFIP") ("facturación electrónica" OR "webservice" OR "resolución general" OR "compliance")',
    ejeSugerido: "Normativa y ARCA",
    activa: true,
    ultimaSincronizacion: null,
  },

  // 6. Ciberseguridad
  {
    id: "rf_the_hacker_news",
    nombre: "The Hacker News",
    tipo: "rss",
    urlOQuery: "https://feeds.feedburner.com/TheHackersNews",
    ejeSugerido: "Ciberseguridad",
    activa: true,
    ultimaSincronizacion: null,
  },
  {
    id: "rf_github_security",
    nombre: "GitHub Security Blog",
    tipo: "rss",
    urlOQuery: "https://github.blog/category/security/feed/",
    ejeSugerido: "Ciberseguridad",
    activa: true,
    ultimaSincronizacion: null,
  },

  // 7. Algoritmo y Formatos de Redes
  {
    id: "rf_social_media_today",
    nombre: "Social Media Today",
    tipo: "rss",
    urlOQuery: "https://www.socialmediatoday.com/feeds/news/",
    ejeSugerido: "Algoritmo Redes",
    activa: true,
    ultimaSincronizacion: null,
  },
  {
    id: "rf_buffer_resources",
    nombre: "Buffer Resources",
    tipo: "rss",
    urlOQuery: "https://buffer.com/resources/rss/",
    ejeSugerido: "Algoritmo Redes",
    activa: true,
    ultimaSincronizacion: null,
  },
  {
    id: "rf_later_blog",
    nombre: "Later Blog",
    tipo: "rss",
    urlOQuery: "https://later.com/blog/feed/",
    ejeSugerido: "Algoritmo Redes",
    activa: true,
    ultimaSincronizacion: null,
  },
];
