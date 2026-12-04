"use client";

import { useState } from "react";
import { Wind } from "lucide-react";
import { hourToFranjaId } from "@/lib/air-metrics";
import type {
  AirStatusResponse,
  ComunasGeoJson,
  HistoricalSummary,
  SafetyGridData,
  SafetySummary,
} from "@/lib/types";
import { SafetyGridMap } from "./SafetyGridMap";
import { TodayTrafficLight } from "./TodayTrafficLight";
import { ZoneComparison } from "./ZoneComparison";
import { HistoricalInsights } from "./HistoricalInsights";
import { FooterSources } from "./FooterSources";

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

  const selectedZone = airStatus.zones.find((z) => z.id === selectedZoneId) ?? airStatus.zones[0];
  const selectedZoneSafety = safetySummary.zones.find((z) => z.id === selectedZone.id) ?? safetySummary.zones[0];
  const currentFranja = hourToFranjaId(Number(airStatus.bogotaNowIso.slice(11, 13)));

  const handleSyncZoneByComuna = (comunaCode: string) => {
    const match = airStatus.zones.find((z) => z.comuna === comunaCode);
    if (match) setSelectedZoneId(match.id);
  };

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
    <div className="min-h-screen flex flex-col">
      {/* Header limpio */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
              <Wind className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-extrabold tracking-tight text-slate-900 sm:text-base">
                Muévete Informado · Medellín
              </h1>
              <p className="text-[11px] text-slate-500">Seguridad peatonal, aire (PM2.5), lluvia y UV</p>
            </div>
          </div>

          <nav aria-label="Navegación de secciones" className="hidden items-center gap-4 text-xs font-semibold text-slate-600 md:flex">
            <a href="#mapa-seguridad" className="transition hover:text-emerald-700">
              Mapa seguridad
            </a>
            <a href="#semaforo" className="transition hover:text-emerald-700">
              Semáforo de hoy
            </a>
            <a href="#mapa" className="transition hover:text-emerald-700">
              Aire y 24 h
            </a>
            <a href="#hallazgos" className="transition hover:text-emerald-700">
              Últimos 90 días
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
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
          </div>
        </div>
      </header>

      {/* Contenido principal */}
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-10 px-4 py-6 sm:px-6 sm:py-8">
        {/* Mapa interactivo principal estilo Muévete Informado (grilla ~355 m + 16 comunas + ubicación) */}
        <div id="mapa-seguridad" className="scroll-mt-20">
          <SafetyGridMap
            safetyGrid={safetyGrid}
            comunasGeoJson={comunasGeoJson}
            initialFranja={currentFranja}
            onSyncZoneByComuna={handleSyncZoneByComuna}
          />
        </div>

        {/* Hero compacto con la pregunta central */}
        <div className="rounded-2xl border border-slate-200/90 bg-white px-5 py-5 shadow-xs sm:px-6">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Planea tu salida al aire libre en el Valle de Aburrá
              </p>
              <h2 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
                ¿A qué hora y en qué zona de Medellín conviene salir hoy?
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
                Cruza pronóstico horario de <strong>PM2.5</strong>, <strong>probabilidad de lluvia</strong> y{" "}
                <strong>radiación UV</strong> con el patrón de los últimos 90 días, 7 estaciones oficiales SIATA y el
                perfil histórico de <strong>seguridad peatonal</strong> de MEData.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-[11px] text-slate-600 tabular-nums">
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium">
                Hora local Medellín: <strong>{airStatus.bogotaNowIso.slice(11, 16)}</strong>
              </span>
              <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
                -{historical.findings.open_meteo_90d.morning_to_afternoon_pm25_reduction_pct}% PM2.5 evitando pico AM
              </span>
            </div>
          </div>
        </div>

        <div id="semaforo" className="scroll-mt-20">
          <TodayTrafficLight
            airStatus={airStatus}
            selectedZone={selectedZone}
            zoneSafety={selectedZoneSafety}
            safetySummary={safetySummary}
            onSelectZone={setSelectedZoneId}
            onRefresh={handleRefresh}
            isRefreshing={isRefreshing}
          />
        </div>

        <div id="mapa" className="scroll-mt-20">
          <ZoneComparison
            zones={airStatus.zones}
            selectedZone={selectedZone}
            onSelectZone={setSelectedZoneId}
            comunasGeoJson={comunasGeoJson}
            historical={historical}
          />
        </div>

        <div id="hallazgos" className="scroll-mt-20">
          <HistoricalInsights historical={historical} />
        </div>
      </main>

      <FooterSources airStatus={airStatus} historical={historical} safetySummary={safetySummary} />
    </div>
  );
}
