"use client";

import React, { useEffect, useState } from "react";
import { MainLayout } from "../../../../presentation/components/layout";
import { Icono } from "../../../../presentation/components/icons";
import {
  PageHeader,
  SegmentedTabs,
} from "../../../../presentation/components/ui-layout";
import { PanelBloques } from "../../../../presentation/components/personal/entrenamiento/panel-bloques";
import { GestionarBloquesUseCase } from "../../../../application/use-cases/personal/gestionar-bloques.use-case";
import { obtenerDiaTareaHoy } from "../../../../domain/entidades/personal.entity";
import { CalendarioEntrenamiento } from "../../../../presentation/components/personal/entrenamiento/calendario-entrenamiento";
import { EjecucionSesion } from "../../../../presentation/components/personal/entrenamiento/ejecucion-sesion";
import { CrearPlantilla } from "../../../../presentation/components/personal/entrenamiento/crear-plantilla";
import { PanelPausasActivas } from "../../../../presentation/components/personal/entrenamiento/panel-pausas-activas";
import { PanelEstadisticas } from "../../../../presentation/components/personal/entrenamiento/panel-estadisticas";
import { PanelResumenSemanal } from "../../../../presentation/components/personal/entrenamiento/panel-resumen-semanal";
import { PanelNivelesEntrenamiento } from "../../../../presentation/components/personal/entrenamiento/panel-niveles-entrenamiento";
import { ListadoRutinasPorTipo } from "../../../../presentation/components/personal/entrenamiento/listado-rutinas-por-tipo";
import { ModalResetearEntrenamiento } from "../../../../presentation/components/personal/entrenamiento/modal-resetear-entrenamiento";
import { PanelEquipamiento } from "../../../../presentation/components/personal/entrenamiento/panel-equipamiento";

type Estacion = "hoy" | "rutinas" | "progreso" | "equipo";

const ESTACIONES: { id: Estacion; label: string; icono: keyof typeof Icono }[] =
  [
    { id: "hoy", label: "Hoy", icono: "Dumbbell" },
    { id: "rutinas", label: "Rutinas", icono: "Plus" },
    { id: "progreso", label: "Progreso", icono: "TrendingUp" },
    { id: "equipo", label: "Equipo", icono: "Package" },
  ];

const breadcrumbs = [
  { label: "Personal", href: "/dashboard/personal/hoy" },
  { label: "Entrenamiento" },
];

const bloquesUseCase = new GestionarBloquesUseCase();

/**
 * Bienestar y Entrenamiento — estaciones separadas porque este módulo no
 * tiene el ritmo diario de "Hoy": el Búnker/hábitos se resuelven todos los
 * días, entrenar y planificar rutinas son acciones más espaciadas.
 */
export default function EntrenamientoPage() {
  const [estacion, setEstacion] = useState<Estacion>("hoy");
  const [modalResetAbierto, setModalResetAbierto] = useState(false);

  // Se corre una vez al entrar — mismo criterio que marcarVencidosSiCorresponde
  // en Planificación: si el Bloque activo se cerró y ya llegó la fecha de
  // inicio del siguiente "planificado", lo activa solo.
  useEffect(() => {
    void bloquesUseCase.activarPendientes(obtenerDiaTareaHoy());
  }, []);

  return (
    <MainLayout breadcrumbs={breadcrumbs}>
      <div className="flex flex-col gap-5 sm:gap-6">
        <PageHeader
          titulo="Entrenamiento"
          descripcion="Registrá con el mínimo esfuerzo — un tap si salió como el plan, solo editás lo que cambió."
          acciones={
            <button
              type="button"
              onClick={() => setModalResetAbierto(true)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-400 transition-colors hover:border-red-500/50 hover:bg-red-500/20 hover:text-red-300"
              title="Limpiar bloques, rutinas o niveles de entrenamiento"
            >
              <Icono.Trash className="h-3.5 w-3.5" />
              Resetear Entrenamiento
            </button>
          }
        />

        <SegmentedTabs
          ariaLabel="Estaciones de entrenamiento"
          value={estacion}
          onChange={setEstacion}
          items={ESTACIONES.map((e) => {
            const Icon = Icono[e.icono];
            return {
              id: e.id,
              label: e.label,
              icono: <Icon className="h-4 w-4" />,
            };
          })}
        />

        {estacion === "hoy" && (
          <div className="flex flex-col gap-4">
            <PanelNivelesEntrenamiento />
            <PanelBloques onIrARutinas={() => setEstacion("rutinas")} />
            <CalendarioEntrenamiento />
            <EjecucionSesion onIrARutinas={() => setEstacion("rutinas")} />
            <PanelResumenSemanal />
          </div>
        )}
        {estacion === "rutinas" && (
          <div className="flex flex-col gap-4">
            <ListadoRutinasPorTipo />
            <CrearPlantilla />
            <PanelPausasActivas />
          </div>
        )}
        {estacion === "progreso" && <PanelEstadisticas />}
        {estacion === "equipo" && <PanelEquipamiento />}

        <ModalResetearEntrenamiento
          abierto={modalResetAbierto}
          onClose={() => setModalResetAbierto(false)}
        />
      </div>
    </MainLayout>
  );
}
