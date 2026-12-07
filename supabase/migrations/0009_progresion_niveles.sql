-- Migración 0009: Sistema de Progresión por Niveles (Tabla Desacoplada B2)
-- Seguro de ejecutar múltiples veces (idempotente y defensivo) desde Supabase SQL Editor.

-- 1. Nueva tabla desacoplada para escaleras de niveles (Personal + Entrenamiento)
CREATE TABLE IF NOT EXISTS public.progresion_niveles (
  "id" varchar(255) PRIMARY KEY NOT NULL,
  "entidad_tipo" varchar(30) NOT NULL,
  "entidad_id" varchar(255) NOT NULL,
  "nombre" varchar(255) NOT NULL,
  "nivel_actual" integer DEFAULT 1 NOT NULL,
  "racha_semanas_nivel_actual" integer DEFAULT 0 NOT NULL,
  "niveles" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "reglas" jsonb NOT NULL,
  "semana_activa" jsonb,
  "historial" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "activo" boolean DEFAULT true NOT NULL,
  "creado_en" timestamp DEFAULT now() NOT NULL,
  "actualizado_en" timestamp DEFAULT now() NOT NULL,
  "eliminado_en" timestamp
);

CREATE INDEX IF NOT EXISTS "idx_progresion_niveles_entidad"
  ON public.progresion_niveles ("entidad_tipo", "entidad_id");

-- 2. Alteraciones defensivas (solo se aplican si la tabla existe en public)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'actividad_personal'
  ) THEN
    ALTER TABLE public.actividad_personal ADD COLUMN IF NOT EXISTS "nivel_origen" integer;
    ALTER TABLE public.actividad_personal ADD COLUMN IF NOT EXISTS "progresion_nivel_id" varchar(255);
    ALTER TABLE public.actividad_personal ADD COLUMN IF NOT EXISTS "porcentaje_parcial" integer;
  ELSE
    RAISE NOTICE 'Tabla public.actividad_personal no encontrada (revisá estar en el proyecto Supabase de MateCode2.0).';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'registro_actividad'
  ) THEN
    ALTER TABLE public.registro_actividad ADD COLUMN IF NOT EXISTS "nivel_rutina_usado" integer;
    ALTER TABLE public.registro_actividad ADD COLUMN IF NOT EXISTS "nivel_rutina_planificado" integer;
  ELSE
    RAISE NOTICE 'Tabla public.registro_actividad no encontrada.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'entregable'
  ) THEN
    ALTER TABLE public.entregable ALTER COLUMN "dia_inicio" DROP NOT NULL;
    ALTER TABLE public.entregable ALTER COLUMN "dia_limite" DROP NOT NULL;
  ELSE
    RAISE NOTICE 'Tabla public.entregable no encontrada.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'bloque_entrenamiento'
  ) THEN
    ALTER TABLE public.bloque_entrenamiento ALTER COLUMN "dia_inicio" DROP NOT NULL;
    ALTER TABLE public.bloque_entrenamiento ALTER COLUMN "dia_fin" DROP NOT NULL;
  ELSE
    RAISE NOTICE 'Tabla public.bloque_entrenamiento no encontrada.';
  END IF;
END $$;
