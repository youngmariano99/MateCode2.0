-- ============================================================================
-- Migración 0013: Postulaciones Laborales
-- Tabla: public.postulacion_laboral
-- Seguro de ejecutar múltiples veces (idempotente) en Supabase SQL Editor.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.postulacion_laboral (
  id varchar(255) PRIMARY KEY,
  empresa varchar(180) NOT NULL,
  puesto varchar(220) NOT NULL,
  rol varchar(80) NOT NULL DEFAULT 'Otro',
  estado varchar(30) NOT NULL DEFAULT 'Postulada',
  fecha_postulacion varchar(10) NOT NULL,
  url_oferta text,
  plataforma varchar(40),
  modalidad varchar(30),
  cv_usado varchar(160),
  contacto varchar(200),
  dia_seguimiento varchar(10),
  proximo_paso varchar(280),
  remuneracion varchar(120),
  notas text,
  creado_en timestamp NOT NULL DEFAULT now(),
  actualizado_en timestamp NOT NULL DEFAULT now(),
  eliminado_en timestamp
);

CREATE INDEX IF NOT EXISTS idx_postulacion_laboral_estado
  ON public.postulacion_laboral (estado);

CREATE INDEX IF NOT EXISTS idx_postulacion_laboral_rol
  ON public.postulacion_laboral (rol);

CREATE INDEX IF NOT EXISTS idx_postulacion_laboral_fecha
  ON public.postulacion_laboral (fecha_postulacion DESC);

CREATE INDEX IF NOT EXISTS idx_postulacion_laboral_eliminado
  ON public.postulacion_laboral (eliminado_en);

-- Políticas RLS alineadas con el resto de tablas de MateCode
ALTER TABLE public.postulacion_laboral ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "postulacion_laboral_authenticated_all" ON public.postulacion_laboral;
CREATE POLICY "postulacion_laboral_authenticated_all"
  ON public.postulacion_laboral
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
