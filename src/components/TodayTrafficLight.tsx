"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CloudRain,
  Clock,
  Footprints,
  Info,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Thermometer,
  Wind,
} from "lucide-react";
import {
  classifyUv,
  classifyWhoPm25,
  evaluateTrafficLight,
  findBestBalancedWindow2h,
  getSafetyFranjaForHour,
  hourToFranjaId,
} from "@/lib/air-metrics";
import type {
  AirStatusResponse,
  FranjaId,
  RiskLevel,
  SafetySummary,
  SafetyZoneSummary,
  ZoneForecast,
} from "@/lib/types";

interface TodayTrafficLightProps {
  airStatus: AirStatusResponse;
  selectedZone: ZoneForecast;
  zoneSafety: SafetyZoneSummary;
  safetySummary: SafetySummary;
  onSelectZone: (zoneId: string) => void;
  onRefresh: () => void;
  isRefreshing: boolean;
}

const RISK_STYLES: Record<RiskLevel, { badge: string; dot: string; border: string; text: string }> = {
  Bajo: {
    badge: "bg-emerald-100 text-emerald-900 border-emerald-200",
    dot: "bg-emerald-500",
    border: "border-emerald-200 bg-emerald-50/40",
    text: "text-emerald-800",
  },
  Medio: {
    badge: "bg-amber-100 text-amber-900 border-amber-200",
    dot: "bg-amber-500",
    border: "border-amber-200 bg-amber-50/40",
    text: "text-amber-800",
  },
  Alto: {
    badge: "bg-rose-100 text-rose-900 border-rose-200",
    dot: "bg-rose-600",
    border: "border-rose-200 bg-rose-50/40",
    text: "text-rose-800",
  },
};

export function TodayTrafficLight({
  airStatus,
  selectedZone,
  zoneSafety,
  safetySummary,
  onSelectZone,
  onRefresh,
  isRefreshing,
}: TodayTrafficLightProps) {
  const { current, bestWindow2h, worstHour24h } = selectedZone;
  const light = evaluateTrafficLight(current);
  const uvMeta = classifyUv(current.uv_index);
  const whoLabel = classifyWhoPm25(current.pm2_5);

  const currentHourNum = Number(current.time.slice(11, 13));
  const currentFranjaId = hourToFranjaId(currentHourNum);

  const [windowMode, setWindowMode] = useState<"air_weather" | "balanced">("balanced");
  const [selectedFranjaOverride, setSelectedFranjaOverride] = useState<FranjaId | null>(null);

  const activeFranjaId = selectedFranjaOverride ?? currentFranjaId;
  const activeFranjaSafety =
    zoneSafety.franjas.find((f) => f.franja_id === activeFranjaId) ?? zoneSafety.franjas[0];

  const balancedWindow2h = useMemo(
    () => findBestBalancedWindow2h(selectedZone.next24h, zoneSafety),
    [selectedZone.next24h, zoneSafety]
  );

  // Evaluamos el nivel de seguridad peatonal de la ventana "Solo Aire + Clima" para advertir choques
  const airWindowStartHour = Number(bestWindow2h.startTime.slice(11, 13));
  const airWindowSafety = getSafetyFranjaForHour(zoneSafety, airWindowStartHour);

  const displayedWindow = windowMode === "balanced" ? balancedWindow2h : bestWindow2h;
  const displayedSafetyLevel: RiskLevel =
    windowMode === "balanced" ? balancedWindow2h.safetyLevel : airWindowSafety.combined_risk.level;
  const displayedFranjaLabel =
    windowMode === "balanced" ? balancedWindow2h.franjaLabel : airWindowSafety.label;

  const hurtoCutoff =
    safetySummary.metadata.sources.find((s) => s.id === "medata_hurto_persona")?.cutoff_date ?? "2023-11-30";
  const vialCutoff =
    safetySummary.metadata.sources.find((s) => s.id === "medata_victimas_viales")?.cutoff_date ?? "2021-09-30";

  const lightStyles = {
    green: {
      ring: "ring-emerald-500/25 border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-teal-50/60",
      dot: "bg-emerald-500 shadow-[0_0_0_6px_rgba(16,185,129,0.2)]",
      badge: "bg-emerald-100 text-emerald-900 border-emerald-200",
      scoreText: "text-emerald-700",
    },
    amber: {
      ring: "ring-amber-500/25 border-amber-200 bg-gradient-to-br from-amber-50 via-white to-orange-50/50",
      dot: "bg-amber-500 shadow-[0_0_0_6px_rgba(245,158,11,0.2)]",
      badge: "bg-amber-100 text-amber-900 border-amber-200",
      scoreText: "text-amber-700",
    },
    red: {
      ring: "ring-rose-500/25 border-rose-200 bg-gradient-to-br from-rose-50 via-white to-orange-50/40",
      dot: "bg-rose-600 shadow-[0_0_0_6px_rgba(225,29,72,0.2)]",
      badge: "bg-rose-100 text-rose-900 border-rose-200",
      scoreText: "text-rose-700",
    },
  }[light.level];

  const icaBadgeStyles: Record<string, string> = {
    green: "bg-emerald-100 text-emerald-800",
    yellow: "bg-amber-100 text-amber-900",
    orange: "bg-orange-100 text-orange-900",
    red: "bg-rose-100 text-rose-900",
    purple: "bg-purple-100 text-purple-900",
    maroon: "bg-rose-200 text-rose-950",
  };

  const activeRiskStyle = RISK_STYLES[activeFranjaSafety.combined_risk.level];

  return (
    <section aria-labelledby="semaforo-heading" className="space-y-4">
      {/* Banner discreto cuando opera con datos de respaldo */}
      {airStatus.isFallback && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-950"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <strong>Modo respaldo activo:</strong> la fuente externa Open-Meteo no respondió a tiempo; mostrando el
              último snapshot real verificado ({airStatus.snapshotRange ?? airStatus.fetchedAtUtc.slice(0, 16)}).
            </span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${isRefreshing ? "animate-spin" : ""}`} />
            Reintentar en vivo
          </button>
        </div>
      )}

      {/* Encabezado y selector rápido de las 6 zonas */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="semaforo-heading" className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
            1. Semáforo de hoy y seguridad para caminar
          </h2>
          <p className="text-xs text-slate-600 sm:text-sm">
            Elige tu sector de Medellín para evaluar aire, lluvia, UV y perfil histórico de seguridad peatonal.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex w-fit items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-emerald-600 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Actualizando..." : "Actualizar pronóstico"}
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Zonas de Medellín"
        className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] sm:flex-wrap sm:overflow-visible"
      >
        {airStatus.zones.map((z) => {
          const active = z.id === selectedZone.id;
          return (
            <button
              key={z.id}
              role="tab"
              aria-selected={active}
              type="button"
              onClick={() => onSelectZone(z.id)}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition sm:text-sm ${
                active
                  ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/50"
              }`}
            >
              <span>{z.name}</span>
              <span
                className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                  active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {z.current.outdoor_score}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tarjetas principales: Semáforo actual + Mejor ventana 24h */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Semáforo actual */}
        <div className={`rounded-2xl border p-5 shadow-xs ring-1 lg:col-span-7 ${lightStyles.ring}`}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`inline-block h-3.5 w-3.5 rounded-full ${lightStyles.dot}`} aria-hidden="true" />
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${lightStyles.badge}`}
                >
                  {light.badge}
                </span>
                <span className="text-xs font-medium text-slate-500">
                  {selectedZone.name} · {current.dayLabel} {current.hourLabel}
                </span>
              </div>
              <h3 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{light.headline}</h3>
              <p className="max-w-xl text-sm leading-relaxed text-slate-700">{light.summary}</p>
            </div>

            <div className="flex flex-col items-center rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-3 text-center shadow-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Ventana Score</span>
              <span className={`text-3xl font-black tabular-nums ${lightStyles.scoreText}`}>
                {current.outdoor_score}
                <span className="text-sm font-semibold text-slate-400">/100</span>
              </span>
              <span className="text-[11px] text-slate-500">Aire + lluvia + UV</span>
            </div>
          </div>

          {/* 4 KPIs de la hora actual */}
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200/70 bg-white/90 p-3">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>PM2.5 actual</span>
                <Wind className="h-3.5 w-3.5 text-emerald-600" />
              </div>
              <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                {current.pm2_5} <span className="text-xs font-normal text-slate-500">µg/m³</span>
              </p>
              <span
                className={`mt-1 inline-block rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                  icaBadgeStyles[current.ica.color] ?? "bg-slate-100 text-slate-700"
                }`}
              >
                ICA: {current.ica.category}
              </span>
              <p className="mt-1 text-[10px] text-slate-500">{whoLabel}</p>
            </div>

            <div className="rounded-xl border border-slate-200/70 bg-white/90 p-3">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Prob. lluvia</span>
                <CloudRain className="h-3.5 w-3.5 text-sky-600" />
              </div>
              <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">{current.precipitation_probability}%</p>
              <p className="mt-1 text-[11px] font-medium text-slate-600 tabular-nums">
                {current.precipitation} mm esta hora
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500">Pronóstico por zona</p>
            </div>

            <div className="rounded-xl border border-slate-200/70 bg-white/90 p-3">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Índice UV</span>
                <Sun className="h-3.5 w-3.5 text-amber-500" />
              </div>
              <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">{current.uv_index}</p>
              <p className="mt-1 text-[11px] font-semibold text-slate-700">{uvMeta.label}</p>
              <p className="mt-0.5 line-clamp-2 text-[10px] text-slate-500">{uvMeta.advice}</p>
            </div>

            <div className="rounded-xl border border-slate-200/70 bg-white/90 p-3">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Temperatura</span>
                <Thermometer className="h-3.5 w-3.5 text-rose-500" />
              </div>
              <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">{current.temperature_2m}°C</p>
              <p className="mt-1 text-[11px] font-medium text-slate-600 tabular-nums">
                PM10: {current.pm10} µg/m³
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                {selectedZone.elevation_m ? `${Math.round(selectedZone.elevation_m)} m s. n. m.` : "Comuna " + selectedZone.comuna}
              </p>
            </div>
          </div>
        </div>

        {/* Mejor ventana continua de 2 horas con alternador Aire+Clima vs Aire+Clima+Seguridad */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900 p-5 text-white shadow-sm lg:col-span-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                Mejor ventana (24 h)
              </span>
              <span className="rounded-lg bg-white/10 px-2 py-0.5 text-xs font-bold tabular-nums text-emerald-300">
                {windowMode === "balanced"
                  ? `Balance ${balancedWindow2h.balancedScore}/100`
                  : `Score ${bestWindow2h.avgScore}/100`}
              </span>
            </div>

            {/* Selector de criterio: Aire+Clima vs Balance con Seguridad */}
            <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-white/10 p-1 text-[11px]">
              <button
                type="button"
                onClick={() => setWindowMode("balanced")}
                className={`rounded-lg px-2 py-1.5 font-semibold transition ${
                  windowMode === "balanced"
                    ? "bg-emerald-500 text-slate-950 shadow-xs"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                Aire + Clima + Seguridad
              </button>
              <button
                type="button"
                onClick={() => setWindowMode("air_weather")}
                className={`rounded-lg px-2 py-1.5 font-semibold transition ${
                  windowMode === "air_weather"
                    ? "bg-white text-slate-950 shadow-xs"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                Solo Aire + Clima
              </button>
            </div>

            <div className="mt-3.5 flex flex-wrap items-baseline gap-2">
              <Clock className="h-5 w-5 self-center text-emerald-400" />
              <p className="text-2xl font-extrabold tracking-tight tabular-nums sm:text-3xl">
                {displayedWindow.startLabel} – {displayedWindow.endLabel}
              </p>
              <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-medium text-slate-200">
                {displayedWindow.dayLabel}
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-300">
                Riesgo peatonal relativo ({displayedFranjaLabel}):
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  displayedSafetyLevel === "Bajo"
                    ? "bg-emerald-500/25 text-emerald-200"
                    : displayedSafetyLevel === "Medio"
                      ? "bg-amber-500/25 text-amber-200"
                      : "bg-rose-500/30 text-rose-200"
                }`}
              >
                {displayedSafetyLevel}
              </span>
            </div>

            <div className="mt-3.5 grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-white/5 p-2.5">
                <p className="text-[11px] text-slate-400">PM2.5 prom.</p>
                <p className="mt-0.5 text-base font-bold tabular-nums text-white">{displayedWindow.avgPm25} µg/m³</p>
              </div>
              <div className="rounded-xl bg-white/5 p-2.5">
                <p className="text-[11px] text-slate-400">Lluvia máx.</p>
                <p className="mt-0.5 text-base font-bold tabular-nums text-sky-300">{displayedWindow.maxPrecipProb}%</p>
              </div>
              <div className="rounded-xl bg-white/5 p-2.5">
                <p className="text-[11px] text-slate-400">UV máx. / Temp.</p>
                <p className="mt-0.5 text-base font-bold tabular-nums text-amber-300">
                  {displayedWindow.maxUv}{" "}
                  <span className="text-xs font-normal text-slate-300">/ {displayedWindow.avgTemp}°</span>
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            {displayedSafetyLevel === "Alto" && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-500/15 p-2.5 text-[11px] text-amber-100">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <p className="leading-relaxed">
                  <strong>Atención al caminar:</strong> esta franja ofrece buenas condiciones ambientales, pero{" "}
                  {selectedZone.name} presenta riesgo histórico relativo <strong>Alto</strong> en{" "}
                  {displayedFranjaLabel.toLowerCase()}. Prefiere corredores concurridos y bien iluminados.
                </p>
              </div>
            )}

            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-100">
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <p className="leading-relaxed">
                  Evitando la hora pico de PM2.5 (
                  <strong className="text-white">
                    {worstHour24h.dayLabel} {worstHour24h.hourLabel}
                  </strong>
                  , {worstHour24h.pm2_5} µg/m³), ahorras{" "}
                  <strong className="text-emerald-300">{displayedWindow.pm25SavingsVsWorstPct}%</strong> de PM2.5.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Nueva tarjeta integrada: Seguridad para caminar (perfil histórico relativo MEData) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Footprints className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                  Seguridad para caminar — {selectedZone.name} (Comuna {selectedZone.comuna})
                </h3>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${activeRiskStyle.badge}`}
                >
                  <span className={`h-2 w-2 rounded-full ${activeRiskStyle.dot}`} aria-hidden="true" />
                  Riesgo relativo: {activeFranjaSafety.combined_risk.level}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Perfil histórico relativo por franja horaria (no es alerta en tiempo real) · Cortes MEData:{" "}
                <strong className="text-slate-700">Hurto {hurtoCutoff}</strong> ·{" "}
                <strong className="text-slate-700">Vial {vialCutoff}</strong>.
              </p>
            </div>
          </div>

          {/* Selector de las 4 franjas horarias */}
          <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-100 p-1 text-xs">
            {zoneSafety.franjas.map((fr) => {
              const isSelected = fr.franja_id === activeFranjaId;
              const isNow = fr.franja_id === currentFranjaId;
              return (
                <button
                  key={fr.franja_id}
                  type="button"
                  onClick={() => setSelectedFranjaOverride(fr.franja_id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                    isSelected ? "bg-white text-slate-950 shadow-xs" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {isNow && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" title="Franja actual" />}
                  <span>{fr.label}</span>
                  <span className="hidden text-[10px] font-normal text-slate-400 sm:inline">
                    ({fr.hours_label.slice(0, 2)}–{fr.hours_label.slice(6, 8)}h)
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3 bloques de métricas de la franja seleccionada */}
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className={`rounded-xl border p-3.5 ${activeRiskStyle.border}`}>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Hurto a persona caminando · {activeFranjaSafety.label}
            </p>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <p className="text-2xl font-black tabular-nums text-slate-900">
                {activeFranjaSafety.hurto_caminata.suppressed
                  ? activeFranjaSafety.hurto_caminata.display
                  : Number(activeFranjaSafety.hurto_caminata.count).toLocaleString("es-CO")}
              </p>
              <span className="rounded-md bg-white/80 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700">
                {activeFranjaSafety.hurto_caminata.share_of_zone_pct}% de la zona
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-600">
              Acumulado 24 meses (2021-12 a 2023-11).{" "}
              {activeFranjaSafety.top_modalidades[0] && (
                <>
                  Modalidad principal: <strong>{activeFranjaSafety.top_modalidades[0].modalidad}</strong>.
                </>
              )}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Peatones en incidentes viales · {activeFranjaSafety.label}
            </p>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <p className="text-2xl font-black tabular-nums text-slate-900">
                {activeFranjaSafety.vial_peaton.suppressed
                  ? activeFranjaSafety.vial_peaton.display
                  : Number(activeFranjaSafety.vial_peaton.count).toLocaleString("es-CO")}
              </p>
              <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700">
                {activeFranjaSafety.vial_peaton.share_of_zone_pct}% de la zona
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-600">
              Peatones lesionados/fallecidos en 24 meses (2019-10 a 2021-09). Nivel vial:{" "}
              <strong>{activeFranjaSafety.vial_peaton.level}</strong>.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Patrón horario en {selectedZone.name.split(" / ")[0]}
            </p>
            <div className="mt-1.5 space-y-1.5 text-xs text-slate-700">
              <p>
                <span className="font-semibold text-emerald-700">Franja más tranquila:</span>{" "}
                <strong>{zoneSafety.safest_franja.label}</strong> ({zoneSafety.safest_franja.hours_label}) ·{" "}
                {zoneSafety.safest_franja.level}
              </p>
              <p>
                <span className="font-semibold text-rose-700">Mayor incidencia:</span>{" "}
                <strong>{zoneSafety.riskiest_franja.label}</strong> ({zoneSafety.riskiest_franja.hours_label}) ·{" "}
                {zoneSafety.riskiest_franja.level}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                Índice relativo combinado: <strong>{activeFranjaSafety.combined_risk.index_0_100}/100</strong> (terciles
                6 zonas × 4 franjas).
              </p>
            </div>
          </div>
        </div>

        {/* Hallazgo cruzado Aire vs Seguridad + nota Ley 1581 */}
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-sky-100 bg-sky-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
          <p>
            <strong className="text-slate-900">Hallazgo cruzado Aire vs. Seguridad:</strong>{" "}
            {safetySummary.findings.air_vs_safety_collision.summary}{" "}
            <span className="text-slate-500">
              (Privacidad Ley 1581: solo agregados por comuna/franja; conteos 1–4 suprimidos como &ldquo;&lt; 5&rdquo;).
            </span>
          </p>
        </div>
      </div>
    </section>
  );
}
