"use client";

import dynamic from "next/dynamic";
import type { UrbanAtlasProps } from "./SafetyGridMapCanvas";

const SafetyGridMapCanvas = dynamic(() => import("./SafetyGridMapCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[560px] w-full items-center justify-center rounded-3xl border border-slate-200 bg-slate-100 text-sm font-medium text-slate-500">
      Cargando Atlas Urbano Interactivo de Medellín...
    </div>
  ),
});

export function SafetyGridMap(props: UrbanAtlasProps) {
  return <SafetyGridMapCanvas {...props} />;
}
