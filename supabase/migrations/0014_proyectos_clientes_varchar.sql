-- ============================================================================
-- Migración 0014: Alinear clientes.id y proyectos.cliente_id a varchar(255)
-- + columnas CRM/JSONB de clientes y proyectos para sync completo PC <-> Celular.
-- Seguro de ejecutar múltiples veces (idempotente) en Supabase SQL Editor.
-- ============================================================================

-- 1. Soltar dinámicamente todas las FKs que apunten a public.clientes(id)
--    para poder cambiar el tipo de columna de uuid a varchar(255) sin errores.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN (
    SELECT tc.table_name, tc.constraint_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.constraint_column_usage ccu
      ON tc.constraint_name = ccu.constraint_name
     AND tc.table_schema = ccu.table_schema
    WHERE tc.constraint_type = 'FOREIGN KEY'
      AND tc.table_schema = 'public'
      AND ccu.table_name = 'clientes'
      AND ccu.column_name = 'id'
  ) LOOP
    EXECUTE format(
      'ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I',
      r.table_name,
      r.constraint_name
    );
  END LOOP;
END $$;

-- 2. Convertir clientes.id a varchar(255) y flexibilizar columnas legacy multi-tenant
ALTER TABLE public.clientes ALTER COLUMN id DROP DEFAULT;
ALTER TABLE public.clientes ALTER COLUMN id TYPE varchar(255) USING id::text;
ALTER TABLE public.clientes ALTER COLUMN agencia_id DROP NOT NULL;
ALTER TABLE public.clientes ALTER COLUMN nombre_comercial DROP NOT NULL;

-- Agregar columnas del CRM offline-first si no existen
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS nombre varchar(255);
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS correo varchar(255);
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS empresa varchar(255);
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS cargo varchar(120);
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS telefono varchar(100);
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS whatsapp varchar(100);
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS redes text;
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS direccion text;
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS observaciones text;
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS origen_contacto varchar(100);
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS responsable varchar(120);
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS etiquetas jsonb;
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS favorito boolean DEFAULT false;
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS latitud double precision;
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS longitud double precision;
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS fecha_seguimiento timestamp;
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS nota_seguimiento text;

-- 3. Convertir cliente_id a varchar(255) en proyectos y tablas relacionadas existentes
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'proyectos',
    'contactos',
    'direcciones',
    'cliente_etiquetas',
    'pagos',
    'contratos',
    'visitas',
    'propuestas',
    'llamadas',
    'seguimientos'
  ] LOOP
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = t
        AND column_name = 'cliente_id'
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ALTER COLUMN cliente_id TYPE varchar(255) USING cliente_id::text',
        t
      );
    END IF;
  END LOOP;
END $$;

-- 4. Agregar columnas JSONB de ingeniería/stack a proyectos para sync bidireccional
ALTER TABLE public.proyectos ADD COLUMN IF NOT EXISTS stack jsonb;
ALTER TABLE public.proyectos ADD COLUMN IF NOT EXISTS estandares jsonb;
ALTER TABLE public.proyectos ADD COLUMN IF NOT EXISTS product_owner jsonb;
ALTER TABLE public.proyectos ADD COLUMN IF NOT EXISTS financiero jsonb;

-- 5. Recrear FK en proyectos -> clientes como NOT VALID (permite proyectos sin cliente
--    o sincronización resiliente sin bloquear por orden de eventos antiguos).
ALTER TABLE public.proyectos
  DROP CONSTRAINT IF EXISTS proyectos_cliente_id_clientes_id_fk;
ALTER TABLE public.proyectos
  ADD CONSTRAINT proyectos_cliente_id_clientes_id_fk
  FOREIGN KEY (cliente_id) REFERENCES public.clientes(id)
  ON DELETE SET NULL
  NOT VALID;
