-- ============================================================================
-- Migración 0011: Biblioteca / Base de Conocimiento (Manuales y Bibliografía)
-- Idempotente y segura para ejecutar manualmente en Supabase SQL Editor.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.biblioteca_documento (
  id varchar(255) PRIMARY KEY,
  titulo varchar(255) NOT NULL,
  tipo varchar(30) NOT NULL DEFAULT 'manual',
  categoria varchar(100) NOT NULL DEFAULT 'Personal',
  etiquetas jsonb NOT NULL DEFAULT '[]'::jsonb,
  contenido text NOT NULL DEFAULT '',
  nombre_archivo_original varchar(255),
  formato_origen varchar(30) NOT NULL DEFAULT 'markdown',
  url_externa text,
  autor_fuente varchar(255),
  documentos_relacionados_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  area_id varchar(255),
  procedimiento_id varchar(255),
  fijado boolean NOT NULL DEFAULT false,
  creado_en timestamp NOT NULL DEFAULT now(),
  actualizado_en timestamp NOT NULL DEFAULT now(),
  eliminado_en timestamp
);

CREATE INDEX IF NOT EXISTS idx_biblioteca_documento_tipo
  ON public.biblioteca_documento (tipo);

CREATE INDEX IF NOT EXISTS idx_biblioteca_documento_categoria
  ON public.biblioteca_documento (categoria);

CREATE INDEX IF NOT EXISTS idx_biblioteca_documento_fijado
  ON public.biblioteca_documento (fijado);

CREATE INDEX IF NOT EXISTS idx_biblioteca_documento_actualizado
  ON public.biblioteca_documento (actualizado_en DESC);
