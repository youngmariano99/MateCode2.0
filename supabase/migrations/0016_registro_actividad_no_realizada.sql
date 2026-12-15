-- ============================================================================
-- Migración 0016: Soporte de sesiones de entrenamiento marcadas como "no realizadas"
-- Columna: public.registro_actividad.no_realizada
-- Seguro de ejecutar múltiples veces (idempotente) en Supabase SQL Editor.
-- ============================================================================

ALTER TABLE public.registro_actividad
  ADD COLUMN IF NOT EXISTS no_realizada boolean NOT NULL DEFAULT false;
