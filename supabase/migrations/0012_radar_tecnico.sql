-- ============================================================================
-- Migración 0012: Radar Técnico y Base de Conocimiento Viva (Fase 1)
-- Tablas: public.radar_capsula y public.radar_fuente
-- Seguro de ejecutar múltiples veces (idempotente) en Supabase SQL Editor.
-- ============================================================================

-- 1. Tabla de cápsulas comprimidas por entidadClave (Memoria Viva)
CREATE TABLE IF NOT EXISTS public.radar_capsula (
  id varchar(255) PRIMARY KEY,
  entidad_clave varchar(120) NOT NULL,
  url_hash varchar(64) NOT NULL,
  url text NOT NULL,
  fuente_nombre varchar(255) NOT NULL,
  titulo varchar(160) NOT NULL,
  que_es text NOT NULL,
  aplicacion_comercial text NOT NULL,
  problema_que_resuelve text NOT NULL DEFAULT '',
  cambio_respecto_anterior text,
  eje varchar(60) NOT NULL DEFAULT 'Otros',
  tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  relevancia integer NOT NULL CHECK (relevancia >= 1 AND relevancia <= 10),
  es_herramienta boolean NOT NULL DEFAULT false,
  guardada_en_banco boolean NOT NULL DEFAULT false,
  vista boolean NOT NULL DEFAULT false,
  enviada_a_contenido boolean NOT NULL DEFAULT false,
  fecha_publicacion timestamp NOT NULL DEFAULT now(),
  fecha_actualizacion timestamp NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1)
);

CREATE INDEX IF NOT EXISTS idx_radar_capsula_entidad_clave
  ON public.radar_capsula (entidad_clave);

CREATE INDEX IF NOT EXISTS idx_radar_capsula_url_hash
  ON public.radar_capsula (url_hash);

CREATE INDEX IF NOT EXISTS idx_radar_capsula_eje
  ON public.radar_capsula (eje);

CREATE INDEX IF NOT EXISTS idx_radar_capsula_fecha_actualizacion
  ON public.radar_capsula (fecha_actualizacion DESC);

CREATE INDEX IF NOT EXISTS idx_radar_capsula_guardada_vista
  ON public.radar_capsula (guardada_en_banco, vista);

CREATE INDEX IF NOT EXISTS idx_radar_capsula_relevancia
  ON public.radar_capsula (relevancia DESC);

-- 2. Tabla de fuentes configurables del Radar
CREATE TABLE IF NOT EXISTS public.radar_fuente (
  id varchar(255) PRIMARY KEY,
  nombre varchar(255) NOT NULL,
  tipo varchar(30) NOT NULL CHECK (tipo IN ('rss', 'google_news_rss', 'hn_algolia')),
  url_o_query text NOT NULL,
  eje_sugerido varchar(60) NOT NULL,
  activa boolean NOT NULL DEFAULT true,
  ultima_sincronizacion timestamp
);

CREATE INDEX IF NOT EXISTS idx_radar_fuente_activa
  ON public.radar_fuente (activa);

CREATE INDEX IF NOT EXISTS idx_radar_fuente_eje_sugerido
  ON public.radar_fuente (eje_sugerido);

-- 3. Políticas RLS
-- Nota: El backend Next.js sincroniza mediante Drizzle conectado como rol
-- postgres (que bypasea RLS). Habilitar RLS con política para `authenticated`
-- protege las tablas frente a acceso anónimo (anon) en PostgREST sin interferir
-- con el flujo de sincronización existente.
ALTER TABLE public.radar_capsula ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.radar_fuente ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "radar_capsula_authenticated_all" ON public.radar_capsula;
CREATE POLICY "radar_capsula_authenticated_all"
  ON public.radar_capsula
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "radar_fuente_authenticated_all" ON public.radar_fuente;
CREATE POLICY "radar_fuente_authenticated_all"
  ON public.radar_fuente
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
