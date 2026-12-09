"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "../../providers/AuthProvider";
import { Icono } from "../icons";
import { SyncIndicator } from "./SyncIndicator";
import { BannerOffline } from "./BannerOffline";
import { MENU_POR_AREA, type AreaMateCode } from "./menu-items";
import { useAreaActiva } from "../../hooks/useAreaActiva";
import { usePwaInstall } from "../../hooks/usePwaInstall";
import { useToast } from "../../hooks/useToast";
import { MobileBottomNav } from "./MobileBottomNav";

interface BreadcrumbItem {
  label: string;
  href?: string;
}

export const Breadcrumb: React.FC<{ items: BreadcrumbItem[] }> = ({
  items,
}) => {
  const ChevronRight = Icono.ChevronRight;
  return (
    <nav className="flex min-w-0 items-center gap-1.5 overflow-hidden font-mono text-xs text-zinc-500">
      {items.map((item, index) => {
        const isLast = index === items.length - 1;
        return (
          <React.Fragment key={index}>
            {index > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
            {isLast || !item.href ? (
              <span
                className={`truncate ${isLast ? "font-bold text-zinc-300" : ""}`}
              >
                {item.label}
              </span>
            ) : (
              <Link
                href={item.href}
                className="truncate transition-all hover:text-zinc-300"
              >
                {item.label}
              </Link>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
};

/**
 * Toggle Profesional/Personal — separa la navegación en dos mundos sin
 * mezclar todo en un único menú largo. En modo colapsado se reduce a los
 * dos íconos apilados.
 */
const AreaSwitcher: React.FC<{
  area: AreaMateCode;
  setArea: (a: AreaMateCode) => void;
  colapsado: boolean;
}> = ({ area, setArea, colapsado }) => {
  const opciones: {
    valor: AreaMateCode;
    label: string;
    icono: typeof Icono.Briefcase;
  }[] = [
    { valor: "profesional", label: "Profesional", icono: Icono.Briefcase },
    { valor: "personal", label: "Personal", icono: Icono.Sunrise },
  ];

  return (
    <div
      className={`flex gap-1 p-3.5 pb-0 ${colapsado ? "flex-col" : "flex-row"}`}
    >
      {opciones.map((op) => {
        const OpIcon = op.icono;
        const activo = area === op.valor;
        return (
          <button
            key={op.valor}
            onClick={() => setArea(op.valor)}
            title={op.label}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-bold transition-all select-none ${
              activo
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                : "border-[#2A2A2E] text-zinc-500 hover:text-zinc-300"
            }`}
          >
            <OpIcon className="h-3.5 w-3.5 flex-shrink-0" />
            {!colapsado && <span>{op.label}</span>}
          </button>
        );
      })}
    </div>
  );
};

export const Sidebar: React.FC<{
  colapsado: boolean;
  setColapsado: (val: boolean) => void;
}> = ({ colapsado, setColapsado }) => {
  const pathname = usePathname();
  const { cerrarSesion } = useAuth();
  const [area, setArea] = useAreaActiva();
  const menuItems = MENU_POR_AREA[area];

  return (
    <aside
      className={`fixed top-0 bottom-0 left-0 z-40 flex flex-col justify-between border-r border-[#2A2A2E] bg-[#111113] transition-all duration-300 ${
        colapsado ? "w-16" : "w-64"
      } hidden md:flex`}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div
          className={`flex h-[65px] shrink-0 items-center justify-between border-b border-[#2A2A2E] p-5`}
        >
          {!colapsado && (
            <span className="bg-gradient-to-r from-emerald-400 to-teal-500 bg-clip-text text-lg font-extrabold tracking-wider text-transparent">
              MateCode
            </span>
          )}
          <button
            onClick={() => setColapsado(!colapsado)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 transition-all hover:bg-zinc-800 hover:text-zinc-300 focus:outline-none"
            aria-label={colapsado ? "Expandir menú" : "Colapsar menú"}
          >
            <Icono.Menu className="h-4 w-4" />
          </button>
        </div>

        <AreaSwitcher area={area} setArea={setArea} colapsado={colapsado} />

        <nav className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3.5">
          {menuItems.map((item) => {
            const ItemIcon = item.icono;
            const activo = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3.5 rounded-xl px-3 py-2 text-sm font-semibold transition-all select-none ${
                  activo
                    ? "bg-emerald-500/10 text-emerald-400"
                    : "text-zinc-400 hover:bg-[#18181B] hover:text-zinc-200"
                }`}
              >
                <ItemIcon className="h-4.5 w-4.5 flex-shrink-0" />
                {!colapsado && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-[#2A2A2E] p-3.5">
        <button
          onClick={() => void cerrarSesion()}
          className="flex w-full items-center gap-3.5 rounded-xl px-3 py-2 text-sm font-semibold text-red-400 transition-all hover:bg-red-500/5 hover:text-red-300 focus:outline-none"
        >
          <Icono.Logout className="h-4.5 w-4.5 flex-shrink-0" />
          {!colapsado && <span>Cerrar Sesión</span>}
        </button>
      </div>
    </aside>
  );
};

export const Header: React.FC<{
  onOpenMobile: () => void;
  breadcrumbs: BreadcrumbItem[];
}> = ({ onOpenMobile, breadcrumbs }) => {
  const { usuario, agenciaActiva, cerrarSesion } = useAuth();
  const { puedeInstalar, instalar } = usePwaInstall();
  const { mostrarToast } = useToast();
  const [profileOpen, setProfileOpen] = useState(false);

  const handleInstalar = async () => {
    setProfileOpen(false);
    const res = await instalar();
    if (res === "ios_manual") {
      mostrarToast(
        "En iPhone/iPad: tocá Compartir (↑) y elegí «Agregar a inicio».",
        "info"
      );
    } else if (res === "accepted") {
      mostrarToast("MateCode se está instalando como app.", "exito");
    }
  };

  return (
    <header className="pt-safe sticky top-0 z-30 flex min-h-[60px] w-full items-center justify-between gap-2 border-b border-[#2A2A2E] bg-[#09090B]/90 px-3 py-2.5 backdrop-blur-md sm:h-[65px] sm:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        <button
          onClick={onOpenMobile}
          aria-label="Abrir menú"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-400 transition-all hover:bg-zinc-800 hover:text-zinc-200 focus:outline-none md:hidden"
        >
          <Icono.Menu className="h-5 w-5" />
        </button>
        <Breadcrumb items={breadcrumbs} />
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-4">
        {agenciaActiva && (
          <span className="hidden max-w-[160px] truncate rounded border border-[#2A2A2E] bg-[#18181B] px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-400 sm:inline-flex">
            {agenciaActiva.nombreComercial}
          </span>
        )}

        <SyncIndicator />

        <div className="relative">
          <button
            onClick={() => setProfileOpen(!profileOpen)}
            aria-label="Menú de usuario"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#2A2A2E] bg-zinc-800 text-xs font-bold text-zinc-300 transition-all select-none hover:border-zinc-700 focus:outline-none"
          >
            {usuario?.nombre?.substring(0, 2).toUpperCase() || "MC"}
          </button>

          {profileOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setProfileOpen(false)}
              />

              <div className="animate-in fade-in absolute right-0 z-50 mt-2 w-56 rounded-xl border border-[#2A2A2E] bg-[#18181B] p-2.5 shadow-2xl duration-200">
                <div className="mb-1.5 border-b border-[#2A2A2E] px-3.5 py-2">
                  <span className="block truncate text-sm font-bold text-zinc-200">
                    {usuario?.nombre}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-zinc-500">
                    {usuario?.correo}
                  </span>
                  <span className="mt-2 inline-flex rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                    {usuario?.rol}
                  </span>
                </div>
                {puedeInstalar && (
                  <button
                    onClick={() => void handleInstalar()}
                    className="mb-1 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-emerald-400 transition-all hover:bg-emerald-500/10 focus:outline-none"
                  >
                    <Icono.Smartphone className="h-3.5 w-3.5" />
                    Instalar como App
                  </button>
                )}
                <button
                  onClick={() => {
                    setProfileOpen(false);
                    void cerrarSesion();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-red-400 transition-all hover:bg-red-500/5 hover:text-red-300 focus:outline-none"
                >
                  <Icono.Logout className="h-3.5 w-3.5" />
                  Cerrar sesión
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
};

interface MainLayoutProps {
  children: React.ReactNode;
  breadcrumbs?: BreadcrumbItem[];
}

export const MainLayout: React.FC<MainLayoutProps> = ({
  children,
  breadcrumbs = [],
}) => {
  const [colapsado, setColapsado] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const [area, setArea] = useAreaActiva();
  const { cerrarSesion } = useAuth();
  const { puedeInstalar, instalar } = usePwaInstall();
  const { mostrarToast } = useToast();
  const menuItems = MENU_POR_AREA[area];

  useEffect(() => {
    Promise.resolve().then(() => {
      setMobileOpen(false);
    });
  }, [pathname]);

  const handleInstalarDesdeDrawer = async () => {
    setMobileOpen(false);
    const res = await instalar();
    if (res === "ios_manual") {
      mostrarToast(
        "En iPhone/iPad: tocá Compartir (↑) y elegí «Agregar a inicio».",
        "info"
      );
    } else if (res === "accepted") {
      mostrarToast("MateCode se está instalando como app.", "exito");
    }
  };

  return (
    <div className="flex min-h-dvh w-full overflow-x-hidden bg-[#09090B] text-zinc-100">
      <Sidebar colapsado={colapsado} setColapsado={setColapsado} />

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex bg-black/60 backdrop-blur-sm md:hidden">
          <div
            className="absolute inset-0"
            onClick={() => setMobileOpen(false)}
          />
          <div className="animate-in slide-in-from-left pb-safe pt-safe absolute top-0 bottom-0 left-0 z-10 flex w-72 max-w-[85vw] flex-col justify-between border-r border-[#2A2A2E] bg-[#111113] duration-250">
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex shrink-0 items-center justify-between border-b border-[#2A2A2E] px-5 py-4">
                <span className="bg-gradient-to-r from-emerald-400 to-teal-500 bg-clip-text text-lg font-extrabold tracking-wider text-transparent">
                  MateCode
                </span>
                <button
                  onClick={() => setMobileOpen(false)}
                  aria-label="Cerrar menú"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-zinc-400 transition-all hover:bg-zinc-800 hover:text-zinc-200 focus:outline-none"
                >
                  <Icono.Close className="h-5 w-5" />
                </button>
              </div>
              <AreaSwitcher area={area} setArea={setArea} colapsado={false} />
              <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3.5">
                {menuItems.map((item) => {
                  const ItemIcon = item.icono;
                  const activo = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`flex min-h-11 items-center gap-3.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all select-none ${
                        activo
                          ? "bg-emerald-500/10 text-emerald-400"
                          : "text-zinc-400 hover:bg-[#18181B] hover:text-zinc-200"
                      }`}
                    >
                      <ItemIcon className="h-4.5 w-4.5 flex-shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>

            <div className="shrink-0 space-y-1.5 border-t border-[#2A2A2E] p-3.5">
              {puedeInstalar && (
                <button
                  onClick={() => void handleInstalarDesdeDrawer()}
                  className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm font-semibold text-emerald-400 transition-all hover:bg-emerald-500/15 focus:outline-none"
                >
                  <Icono.Smartphone className="h-4.5 w-4.5 flex-shrink-0" />
                  <span>Instalar como App</span>
                </button>
              )}
              <button
                onClick={() => {
                  setMobileOpen(false);
                  void cerrarSesion();
                }}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold text-red-400 transition-all hover:bg-red-500/5 hover:text-red-300 focus:outline-none"
              >
                <Icono.Logout className="h-4.5 w-4.5 flex-shrink-0" />
                <span>Cerrar Sesión</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <div
        className={`flex min-w-0 flex-1 flex-col overflow-x-hidden transition-all duration-300 ${
          colapsado ? "md:pl-16" : "md:pl-64"
        }`}
      >
        <BannerOffline />
        <Header
          onOpenMobile={() => setMobileOpen(true)}
          breadcrumbs={breadcrumbs}
        />
        <main className="mx-auto w-full max-w-7xl min-w-0 flex-1 px-3 pt-4 pb-24 sm:p-6 sm:pb-24 md:p-8 md:pb-8">
          {children}
        </main>
        <MobileBottomNav area={area} onOpenMenu={() => setMobileOpen(true)} />
      </div>
    </div>
  );
};
