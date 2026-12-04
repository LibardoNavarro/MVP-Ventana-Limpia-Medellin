"use client";

import { useState } from "react";
import { AlertTriangle, BookOpen, RefreshCw, Wind } from "lucide-react";
import { hourToFranjaId } from "@/lib/air-metrics";
import type {
  AirStatusResponse,
  ComunasGeoJson,
  HistoricalSummary,
  SafetyGridData,
  SafetySummary,
} from "@/lib/types";
import { SafetyGridMap } from "./SafetyGridMap";
import { AnalyticsTabs } from "./AnalyticsTabs";
import { FooterSources } from "./FooterSources";
import { MethodologyModal } from "./MethodologyModal";

interface DashboardClientProps {
  initialAirStatus: AirStatusResponse;
  historical: HistoricalSummary;
  comunasGeoJson: ComunasGeoJson;
  safetySummary: SafetySummary;
  safetyGrid: SafetyGridData;
}

export function DashboardClient({
  initialAirStatus,
  historical,
  comunasGeoJson,
  safetySummary,
  safetyGrid,
}: DashboardClientProps) {
  const [airStatus, setAirStatus] = useState<AirStatusResponse>(initialAirStatus);
  const [selectedZoneId, setSelectedZoneId] = useState<string>(initialAirStatus.zones[1]?.id ?? "centro");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [methodologyOpen, setMethodologyOpen] = useState(false);

  const selectedZone = airStatus.zones.find((z) => z.id === selectedZoneId) ?? airStatus.zones[0];
  const currentFranja = hourToFranjaId(Number(airStatus.bogotaNowIso.slice(11, 13)));

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch("/api/air-status", { cache: "no-store" });
      if (res.ok) {
        const fresh = (await res.json()) as AirStatusResponse;
        if (fresh && Array.isArray(fresh.zones) && fresh.zones.length > 0) {
          setAirStatus(fresh);
        }
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col">
      {/* Header minimalista de 1 sola línea */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <Wind className="h-4 w-4" />
            </div>
            <h1 className="truncate text-sm font-extrabold tracking-tight text-slate-900 sm:text-base">
              Ventana Limpia Medellín
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                airStatus.isFallback
                  ? "border-amber-200 bg-amber-50 text-amber-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${airStatus.isFallback ? "bg-amber-500" : "bg-emerald-500"}`}
                aria-hidden="true"
              />
              {airStatus.isFallback ? "Respaldo" : "En vivo"}
            </span>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing}
              aria-label="Actualizar pronóstico en vivo"
              title="Actualizar pronóstico"
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-50 hover:text-slate-950 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            </button>

            <button
              type="button"
              onClick={() => setMethodologyOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-950"
            >
              <BookOpen className="h-3.5 w-3.5 text-slate-500" />
              <span className="hidden sm:inline">Metodología y fuentes</span>
              <span className="sm:hidden">Fuentes</span>
            </button>
          </div>
        </div>

        {/* Banner discreto de 1 línea solo cuando opera en modo respaldo */}
        {airStatus.isFallback && (
          <div
            role="status"
            className="border-t border-amber-200 bg-amber-50/95 px-4 py-1.5 text-[11px] text-amber-950 sm:px-6"
          >
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                Modo respaldo activo ({airStatus.snapshotRange ?? airStatus.fetchedAtUtc.slice(0, 16)}).
              </span>
              <button
                type="button"
                onClick={handleRefresh}
                disabled={isRefreshing}
                className="font-semibold underline hover:text-amber-800"
              >
                Reintentar
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Contenido compacto: Atlas arriba (above the fold) + 1 bloque analítico de 2 pestañas */}
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-3 py-4 sm:px-6 sm:py-5">
        <SafetyGridMap
          airStatus={airStatus}
          historical={historical}
          safetySummary={safetySummary}
          safetyGrid={safetyGrid}
          comunasGeoJson={comunasGeoJson}
          initialFranja={currentFranja}
          selectedZoneId={selectedZone.id}
          onSelectZone={setSelectedZoneId}
        />

        <AnalyticsTabs
          zones={airStatus.zones}
          selectedZone={selectedZone}
          onSelectZone={setSelectedZoneId}
          historical={historical}
          safetySummary={safetySummary}
        />
      </main>

      <FooterSources onOpenMethodology={() => setMethodologyOpen(true)} />

      <MethodologyModal
        open={methodologyOpen}
        onClose={() => setMethodologyOpen(false)}
        airStatus={airStatus}
        historical={historical}
        safetySummary={safetySummary}
        safetyGrid={safetyGrid}
      />
    </div>
  );
}
