-- ============================================================================
-- Migración 0015: Ampliar habito_registro.nivel_ejecutado de varchar(10) a varchar(20)
-- "NO_CUMPLIDO" tiene 11 caracteres y disparaba error 22001 al sincronizar.
-- Seguro de ejecutar múltiples veces (idempotente) en Supabase SQL Editor.
-- ============================================================================

ALTER TABLE public.habito_registro
  ALTER COLUMN nivel_ejecutado TYPE varchar(20);
