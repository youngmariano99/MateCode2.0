-- Migración 0010: Categoría de rutinas de entrenamiento (Fuerza, Aeróbico, Pausa Activa, Movilidad)
-- Seguro de ejecutar múltiples veces (idempotente y defensivo).

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'plantilla_rutina'
  ) THEN
    ALTER TABLE public.plantilla_rutina
      ADD COLUMN IF NOT EXISTS "categoria" varchar(30);
  ELSE
    RAISE NOTICE 'Tabla public.plantilla_rutina no encontrada.';
  END IF;
END $$;
