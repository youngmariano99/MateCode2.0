"use client";

import React from "react";

/**
 * Primitivas de layout responsivo unificadas para todos los módulos actuales
 * y futuros de MateCode 2.0 (mobile-first, 360px → desktop, touch targets ≥ 40px).
 */

interface PageHeaderProps {
  titulo: string;
  descripcion?: string;
  acciones?: React.ReactNode;
  className?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  titulo,
  descripcion,
  acciones,
  className = "",
}) => (
  <div
    className={`flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between ${className}`}
  >
    <div className="min-w-0">
      <h1 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
        {titulo}
      </h1>
      {descripcion && (
        <p className="mt-1 text-xs text-zinc-400 sm:text-sm">{descripcion}</p>
      )}
    </div>
    {acciones && (
      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
        {acciones}
      </div>
    )}
  </div>
);

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
  /** Etiqueta más corta opcional para pantallas angostas (< 640px). */
  shortLabel?: string;
  icono?: React.ReactNode;
  badge?: number | string;
}

interface SegmentedTabsProps<T extends string> {
  items: SegmentedTabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  ariaLabel?: string;
}

/**
 * Barra de pestañas unificada: en celular hace scroll horizontal táctil suave
 * sin apretar ni cortar textos; en escritorio distribuye el ancho en partes iguales.
 */
export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  className = "",
  ariaLabel = "Secciones",
}: SegmentedTabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`no-scrollbar flex gap-1 overflow-x-auto rounded-2xl border border-[#2A2A2E] bg-[#18181B] p-1 ${className}`}
    >
      {items.map((item) => {
        const activo = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={activo}
            onClick={() => onChange(item.id)}
            className={`flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap transition-all sm:flex-1 sm:gap-2 sm:text-sm ${
              activo
                ? "bg-[#10B981] text-zinc-950 shadow-sm"
                : "text-zinc-400 hover:bg-[#232326] hover:text-zinc-200"
            }`}
          >
            {item.icono && <span className="shrink-0">{item.icono}</span>}
            {item.shortLabel ? (
              <>
                <span className="sm:hidden">{item.shortLabel}</span>
                <span className="hidden sm:inline">{item.label}</span>
              </>
            ) : (
              <span>{item.label}</span>
            )}
            {item.badge !== undefined && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  activo
                    ? "bg-zinc-950/20 text-zinc-950"
                    : "bg-[#2A2A2E] text-zinc-300"
                }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface ResponsiveCardProps {
  children: React.ReactNode;
  className?: string;
  compact?: boolean;
}

export const ResponsiveCard: React.FC<ResponsiveCardProps> = ({
  children,
  className = "",
  compact = false,
}) => (
  <div
    className={`rounded-2xl border border-[#2A2A2E] bg-[#18181B] ${
      compact ? "p-3 sm:p-4" : "p-3.5 sm:p-5"
    } ${className}`}
  >
    {children}
  </div>
);

interface ResponsiveToolbarProps {
  children: React.ReactNode;
  className?: string;
}

export const ResponsiveToolbar: React.FC<ResponsiveToolbarProps> = ({
  children,
  className = "",
}) => (
  <div
    className={`flex flex-wrap items-center justify-between gap-2 sm:gap-3 ${className}`}
  >
    {children}
  </div>
);

interface TouchIconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** En táctil siempre visible; en escritorio aparece al pasar el mouse sobre el `group`. */
  soloDesktopHover?: boolean;
  peligro?: boolean;
}

export const TouchIconButton: React.FC<TouchIconButtonProps> = ({
  soloDesktopHover = false,
  peligro = false,
  className = "",
  children,
  ...props
}) => (
  <button
    type="button"
    className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-transparent transition-all focus:outline-none sm:h-8 sm:w-8 ${
      peligro
        ? "text-zinc-400 hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-400"
        : "text-zinc-400 hover:border-[#2A2A2E] hover:bg-[#232326] hover:text-zinc-100"
    } ${
      soloDesktopHover
        ? "opacity-100 md:opacity-0 md:group-hover:opacity-100"
        : ""
    } ${className}`}
    {...props}
  >
    {children}
  </button>
);
