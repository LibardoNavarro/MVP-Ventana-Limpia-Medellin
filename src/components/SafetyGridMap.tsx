"use client";

import dynamic from "next/dynamic";
import type { UrbanAtlasProps } from "./SafetyGridMapCanvas";

const SafetyGridMapCanvas = dynamic(() => import("./SafetyGridMapCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[380px] w-full items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 text-xs font-medium text-slate-500 lg:h-[560px]">
      Cargando Atlas Urbano de Medellín...
    </div>
  ),
});

export function SafetyGridMap(props: UrbanAtlasProps) {
  return <SafetyGridMapCanvas {...props} />;
}
