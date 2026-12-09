"use client";

import React from "react";
import { MainLayout } from "../../../../presentation/components/layout";
import { VistaBiblioteca } from "../../../../presentation/components/personal/biblioteca/vista-biblioteca";

const breadcrumbs = [
  { label: "Personal", href: "/dashboard/personal/hoy" },
  { label: "Biblioteca" },
];

/**
 * Biblioteca / Base de Conocimiento Personal:
 * Manuales operativos (.md / .txt), criterios y bibliografía (con links a Drive
 * embebidos) siempre disponibles offline y sincronizados.
 */
export default function BibliotecaPage() {
  return (
    <MainLayout breadcrumbs={breadcrumbs}>
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            Biblioteca & Manuales
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Tus procedimientos largos, guías y bibliografía siempre a mano.
            Arrastrá archivos .md / .txt, vinculá PDFs de Drive y enlazá
            documentos con <code className="text-emerald-300">[[Título]]</code>.
          </p>
        </div>

        <VistaBiblioteca />
      </div>
    </MainLayout>
  );
}
