"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icono, type IconType } from "../icons";
import type { AreaMateCode } from "./menu-items";

interface BottomItem {
  label: string;
  href: string;
  icono: IconType;
}

const ITEMS_PERSONAL: BottomItem[] = [
  { label: "Plan", href: "/dashboard/personal/hoy", icono: Icono.Sunrise },
  {
    label: "Oficina",
    href: "/dashboard/personal/oficina",
    icono: Icono.Briefcase,
  },
  {
    label: "Entreno",
    href: "/dashboard/personal/entrenamiento",
    icono: Icono.Dumbbell,
  },
  {
    label: "Biblio",
    href: "/dashboard/personal/biblioteca",
    icono: Icono.BookOpen,
  },
];

const ITEMS_PROFESIONAL: BottomItem[] = [
  { label: "Inicio", href: "/dashboard", icono: Icono.Inicio },
  { label: "Clientes", href: "/dashboard/clientes", icono: Icono.Clientes },
  { label: "Proyectos", href: "/dashboard/proyectos", icono: Icono.Proyectos },
  {
    label: "Frío",
    href: "/dashboard/contacto-frio",
    icono: Icono.Contactos,
  },
];

interface MobileBottomNavProps {
  area: AreaMateCode;
  onOpenMenu: () => void;
}

/**
 * Barra de navegación inferior fija para celular (`md:hidden`) con soporte de
 * safe-area (`env(safe-area-inset-bottom)`), diseñada para navegar con el
 * pulgar entre las 4 secciones principales del área activa + acceso al menú.
 */
export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  area,
  onOpenMenu,
}) => {
  const pathname = usePathname();
  const items = area === "personal" ? ITEMS_PERSONAL : ITEMS_PROFESIONAL;

  return (
    <nav
      aria-label="Navegación móvil"
      className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-[#2A2A2E] bg-[#111113]/95 backdrop-blur-md md:hidden"
    >
      <div className="grid grid-cols-5 items-stretch">
        {items.map((item) => {
          const ItemIcon = item.icono;
          const activo = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold transition-colors select-none ${
                activo
                  ? "text-emerald-400"
                  : "text-zinc-400 active:text-zinc-200"
              }`}
            >
              {activo && (
                <span className="absolute top-0 h-0.5 w-8 rounded-full bg-emerald-400" />
              )}
              <ItemIcon className="h-5 w-5 shrink-0" />
              <span className="max-w-full truncate leading-tight">
                {item.label}
              </span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={onOpenMenu}
          className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold text-zinc-400 transition-colors select-none active:text-zinc-200"
        >
          <Icono.Menu className="h-5 w-5 shrink-0" />
          <span className="leading-tight">Menú</span>
        </button>
      </div>
    </nav>
  );
};
