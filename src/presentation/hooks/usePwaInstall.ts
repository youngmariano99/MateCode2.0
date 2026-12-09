"use client";

import { useCallback, useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

function detectarStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    nav.standalone === true
  );
}

function detectarIOS(): boolean {
  if (typeof window === "undefined") return false;
  return /iPhone|iPad|iPod/i.test(window.navigator.userAgent);
}

/**
 * Maneja el flujo de instalación PWA en Android/Chrome/Edge (via
 * `beforeinstallprompt`) y detecta iOS Safari para mostrar la guía rápida
 * de "Compartir → Agregar a pantalla de inicio".
 */
export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [instalada, setInstalada] = useState<boolean>(detectarStandalone);
  const [esIOS] = useState<boolean>(detectarIOS);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onInstalled = () => {
      setInstalada(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const instalar = useCallback(async (): Promise<
    "accepted" | "dismissed" | "ios_manual" | "unavailable"
  > => {
    if (instalada) return "accepted";
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setInstalada(true);
        setDeferredPrompt(null);
      }
      return outcome;
    }
    if (esIOS) return "ios_manual";
    return "unavailable";
  }, [deferredPrompt, esIOS, instalada]);

  return {
    /** True cuando el navegador ofrece instalación en 1 clic (Android/Desktop) o guía iOS. */
    puedeInstalar: !instalada && (deferredPrompt !== null || esIOS),
    instalacionNativa: !instalada && deferredPrompt !== null,
    esIOS,
    instalada,
    instalar,
  };
}
