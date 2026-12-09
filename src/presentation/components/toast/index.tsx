"use client";

import React, { createContext, useContext, useState, useCallback } from "react";
import { Icono } from "../icons";

export type ToastTipo = "exito" | "advertencia" | "error" | "info";

export interface ToastItem {
  id: string;
  mensaje: string;
  tipo: ToastTipo;
}

interface ToastContextType {
  mostrarToast: (mensaje: string, tipo?: ToastTipo) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const mostrarToast = useCallback(
    (mensaje: string, tipo: ToastTipo = "info") => {
      const id = Math.random().toString(36).substring(2, 9);
      setToasts((prev) => [...prev, { id, mensaje, tipo }]);

      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  const removerToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const IconosMap = {
    exito: Icono.Check,
    advertencia: Icono.Alert,
    error: Icono.Close,
    info: Icono.Info,
  };

  const ColoresMap = {
    exito: "bg-emerald-500/10 border-emerald-500/20 text-emerald-400",
    advertencia: "bg-amber-500/10 border-amber-500/20 text-amber-400",
    error: "bg-red-500/10 border-red-500/20 text-red-400",
    info: "bg-blue-500/10 border-blue-500/20 text-blue-400",
  };

  return (
    <ToastContext.Provider value={{ mostrarToast }}>
      {children}

      <div className="pointer-events-none fixed inset-x-4 bottom-20 z-50 flex flex-col gap-2.5 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-full sm:max-w-sm">
        {toasts.map((toast) => {
          const ActiveIcon = IconosMap[toast.tipo];
          return (
            <div
              key={toast.id}
              className={`animate-in slide-in-from-bottom pointer-events-auto flex items-center justify-between gap-2 rounded-xl border p-3.5 shadow-2xl backdrop-blur-md duration-300 sm:p-4 ${
                ColoresMap[toast.tipo]
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                <ActiveIcon className="h-5 w-5 flex-shrink-0" />
                <span className="text-sm font-semibold break-words">
                  {toast.mensaje}
                </span>
              </div>
              <button
                type="button"
                onClick={() => removerToast(toast.id)}
                aria-label="Cerrar notificación"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-all hover:bg-black/20 hover:text-zinc-200 focus:outline-none"
              >
                <Icono.Close className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast debe usarse dentro de un ToastProvider");
  }
  return context;
};
