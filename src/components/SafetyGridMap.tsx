"use client";

import dynamic from "next/dynamic";
import type { ComunasGeoJson, FranjaId, SafetyGridData } from "@/lib/types";

const SafetyGridMapCanvas = dynamic(() => import("./SafetyGridMapCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[460px] w-full items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 text-sm font-medium text-slate-500 sm:h-[560px] lg:h-[620px]">
      Cargando mapa interactivo de Medellín...
    </div>
  ),
});

interface SafetyGridMapProps {
  safetyGrid: SafetyGridData;
  comunasGeoJson: ComunasGeoJson;
  initialFranja: FranjaId;
  onSyncZoneByComuna?: (comunaCode: string) => void;
}

export function SafetyGridMap(props: SafetyGridMapProps) {
  return <SafetyGridMapCanvas {...props} />;
}
