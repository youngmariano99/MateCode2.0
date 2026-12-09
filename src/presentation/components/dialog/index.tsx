import React, { useEffect } from "react";
import { Icono } from "../icons";

interface DialogProps {
  abierto: boolean;
  onClose: () => void;
  titulo?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: "sm" | "md" | "lg" | "xl" | "2xl" | "4xl" | "5xl" | "6xl";
}

export const Dialog: React.FC<DialogProps> = ({
  abierto,
  onClose,
  titulo,
  children,
  footer,
  maxWidth = "md",
}) => {
  const Close = Icono.Close;

  useEffect(() => {
    if (abierto) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }
    return () => {
      document.body.style.overflow = "unset";
    };
  }, [abierto]);

  if (!abierto) return null;

  const maxWClass = {
    sm: "max-w-sm",
    md: "max-w-md",
    lg: "max-w-lg",
    xl: "max-w-xl",
    "2xl": "max-w-2xl",
    "4xl": "max-w-4xl",
    "5xl": "max-w-5xl",
    "6xl": "max-w-6xl",
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="absolute inset-0" onClick={onClose} />

      <div
        role="dialog"
        aria-modal="true"
        className={`relative w-full ${
          maxWClass[maxWidth]
        } animate-in fade-in slide-in-from-bottom-4 sm:zoom-in-95 z-10 flex max-h-[92dvh] flex-col overflow-hidden rounded-t-3xl border border-[#2A2A2E] bg-[#18181B] shadow-2xl duration-200 sm:rounded-3xl`}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#2A2A2E] bg-[#111113]/40 px-4 py-3.5 sm:px-6 sm:py-4">
          {titulo ? (
            <h3 className="min-w-0 flex-1 pr-2 text-base font-bold break-words text-zinc-100 sm:text-lg">
              {titulo}
            </h3>
          ) : (
            <div />
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-400 transition-all hover:bg-zinc-800/80 hover:text-zinc-200 focus:outline-none"
          >
            <Close className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
          {children}
        </div>
        {footer && (
          <div className="pb-safe flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-[#2A2A2E] bg-[#111113]/40 px-4 py-3 sm:px-6 sm:py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

interface DrawerProps {
  abierto: boolean;
  onClose: () => void;
  titulo?: string;
  children: React.ReactNode;
  posicion?: "left" | "right";
  footer?: React.ReactNode;
}

export const Drawer: React.FC<DrawerProps> = ({
  abierto,
  onClose,
  titulo,
  children,
  posicion = "right",
  footer,
}) => {
  const Close = Icono.Close;

  useEffect(() => {
    if (abierto) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }
    return () => {
      document.body.style.overflow = "unset";
    };
  }, [abierto]);

  if (!abierto) return null;

  const posClass = posicion === "left" ? "left-0 border-r" : "right-0 border-l";

  return (
    <div className="fixed inset-0 z-50 flex bg-black/60 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onClose} />

      <div
        role="dialog"
        aria-modal="true"
        className={`pt-safe pb-safe absolute top-0 bottom-0 z-10 flex w-full max-w-md flex-col justify-between border-[#2A2A2E] bg-[#18181B] shadow-2xl ${posClass}`}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#2A2A2E] bg-[#111113]/40 px-4 py-3.5 sm:px-6 sm:py-4">
          {titulo ? (
            <h3 className="min-w-0 flex-1 pr-2 text-base font-bold break-words text-zinc-100 sm:text-lg">
              {titulo}
            </h3>
          ) : (
            <div />
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-400 transition-all hover:bg-zinc-800/80 hover:text-zinc-200 focus:outline-none"
          >
            <Close className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
          {children}
        </div>
        {footer && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-[#2A2A2E] bg-[#111113]/40 px-4 py-3 sm:px-6 sm:py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
