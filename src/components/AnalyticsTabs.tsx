"use client";

import { useMemo, useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowRight, BarChart3, Calculator, TrendingDown, TrendingUp } from "lucide-react";
import { computeExposureChange } from "@/lib/air-metrics";
import type { HistoricalSummary, HourlyPoint, SafetySummary, ZoneForecast } from "@/lib/types";

interface AnalyticsTabsProps {
  zones: ZoneForecast[];
  selectedZone: ZoneForecast;
  onSelectZone: (zoneId: string) => void;
  historical: HistoricalSummary;
  safetySummary: SafetySummary;
}

type MainTab = "forecast24h" | "insights90d";
type HeatmapMode = "score_90d" | "rain_90d" | "siata_pm25";
type CalcSource = "open_meteo" | "siata";

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ payload: HourlyPoint }>;
}

function HourlyChartTooltip({ active, payload }: TooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white/95 p-2.5 text-xs shadow-lg">
      <p className="font-bold text-slate-900">
        {pt.dayLabel} · {pt.hourLabel}
      </p>
      <div className="mt-1 space-y-0.5 tabular-nums">
        <p className="flex justify-between gap-4">
          <span className="text-slate-500">PM2.5:</span>
          <span className="font-semibold text-emerald-700">
            {pt.pm2_5} µg/m³ ({pt.ica.category})
          </span>
        </p>
        <p className="flex justify-between gap-4">
          <span className="text-slate-500">Lluvia:</span>
          <span className="font-semibold text-sky-700">
            {pt.precipitation_probability}% ({pt.precipitation} mm)
          </span>
        </p>
        <p className="flex justify-between gap-4">
          <span className="text-slate-500">UV / Temp:</span>
          <span className="font-semibold text-amber-700">
            UV {pt.uv_index} · {pt.temperature_2m}°C
          </span>
        </p>
        <p className="flex justify-between gap-4 border-t border-slate-100 pt-1">
          <span className="text-slate-600">Score:</span>
          <span className="font-bold text-slate-900">{pt.outdoor_score}/100</span>
        </p>
      </div>
    </div>
  );
}

function scoreCellClass(score: number): string {
  if (score >= 84) return "bg-emerald-600 text-white";
  if (score >= 78) return "bg-emerald-400 text-emerald-950";
  if (score >= 72) return "bg-teal-200 text-teal-950";
  if (score >= 66) return "bg-amber-200 text-amber-950";
  return "bg-rose-300 text-rose-950";
}

function rainCellClass(prob: number): string {
  if (prob < 20) return "bg-slate-100 text-slate-600";
  if (prob < 35) return "bg-sky-100 text-sky-900";
  if (prob < 50) return "bg-sky-300 text-sky-950";
  if (prob < 65) return "bg-sky-500 text-white";
  return "bg-blue-700 text-white";
}

function siataPmCellClass(pm25: number): string {
  if (pm25 <= 12) return "bg-emerald-500 text-white";
  if (pm25 <= 15) return "bg-emerald-200 text-emerald-950";
  if (pm25 <= 22) return "bg-amber-200 text-amber-950";
  if (pm25 <= 30) return "bg-orange-400 text-white";
  return "bg-rose-600 text-white";
}

export function AnalyticsTabs({
  zones,
  selectedZone,
  onSelectZone,
  historical,
  safetySummary,
}: AnalyticsTabsProps) {
  const [activeTab, setActiveTab] = useState<MainTab>("forecast24h");
  const [heatmapMode, setHeatmapMode] = useState<HeatmapMode>("score_90d");
  const [activeCellInfo, setActiveCellInfo] = useState<string | null>(null);

  const omFindings = historical.findings.open_meteo_90d;
  const siataFindings = historical.findings.siata_medellin_stations;
  const crossFindings = safetySummary.findings;

  const [calcSource, setCalcSource] = useState<CalcSource>("open_meteo");
  const [fromHour, setFromHour] = useState<number>(omFindings.worst_morning_hour.hour);
  const [toHour, setToHour] = useState<number>(omFindings.best_afternoon_hour.hour);

  const chartData = selectedZone.next24h.map((pt) => ({
    ...pt,
    xLabel: pt.hourLabel,
  }));

  const maxPm = Math.max(20, Math.ceil(Math.max(...chartData.map((d) => d.pm2_5)) / 5) * 5 + 5);
  const bestStartIdx = chartData.findIndex((d) => d.time === selectedZone.bestWindow2h.startTime);
  const bestEndIdx = chartData.findIndex((d) => d.time === selectedZone.bestWindow2h.endTime);

  const peakRainHour = useMemo(
    () =>
      selectedZone.next24h.reduce(
        (max, cur) => (cur.precipitation_probability > max.precipitation_probability ? cur : max),
        selectedZone.next24h[0]
      ),
    [selectedZone.next24h]
  );

  const calcResult = useMemo(() => {
    const fromPm =
      calcSource === "open_meteo"
        ? (historical.hourly_90d[fromHour]?.pm2_5_mean ?? 0)
        : (historical.siata_medellin.hourly_pm2_5[fromHour]?.pm2_5_mean ?? 0);
    const toPm =
      calcSource === "open_meteo"
        ? (historical.hourly_90d[toHour]?.pm2_5_mean ?? 0)
        : (historical.siata_medellin.hourly_pm2_5[toHour]?.pm2_5_mean ?? 0);
    const { reductionPct } = computeExposureChange(fromPm, toPm);
    const targetWeather = historical.hourly_90d[toHour];
    return {
      fromPm,
      toPm,
      reductionPct,
      targetRainProb: targetWeather?.precip_prob_mean ?? 0,
      targetUv: targetWeather?.uv_mean ?? 0,
    };
  }, [calcSource, fromHour, toHour, historical]);

  const hours24 = Array.from({ length: 24 }, (_, i) => i);

  return (
    <section
      aria-label="Análisis horario 24 h y hallazgos históricos de 90 días"
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
    >
      {/* Cabecera de pestañas + selector rápido de zona en Tab 1 */}
      <div className="flex flex-col gap-2.5 border-b border-slate-200 bg-slate-50/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div role="tablist" aria-label="Vistas analíticas" className="inline-flex rounded-xl bg-slate-200/70 p-1 text-xs">
          <button
            role="tab"
            aria-selected={activeTab === "forecast24h"}
            type="button"
            onClick={() => setActiveTab("forecast24h")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition ${
              activeTab === "forecast24h"
                ? "bg-white text-slate-950 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5 text-emerald-600" />
            Pronóstico 24 h
          </button>
          <button
            role="tab"
            aria-selected={activeTab === "insights90d"}
            type="button"
            onClick={() => setActiveTab("insights90d")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition ${
              activeTab === "insights90d"
                ? "bg-white text-slate-950 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Calculator className="h-3.5 w-3.5 text-sky-600" />
            Hallazgo 90 días y Calculadora
          </button>
        </div>

        {activeTab === "forecast24h" ? (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none]">
            {zones.map((z) => {
              const active = z.id === selectedZone.id;
              return (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => onSelectZone(z.id)}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? "bg-slate-900 text-white"
                      : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {z.name.split(" / ")[0]}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-900 tabular-nums">
              -{omFindings.morning_to_afternoon_pm25_reduction_pct}% / -{siataFindings.morning_to_afternoon_pm25_reduction_pct}% PM2.5
            </span>
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-900 tabular-nums">
              +{crossFindings.air_vs_safety_collision.vial_17h_vs_09h_diff_pct}% vial a las 17h
            </span>
            <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-900 tabular-nums">
              Pico hurto + PM2.5 a las {crossFindings.peak_hurto_hour.label}
            </span>
          </div>
        )}
      </div>

      {/* TAB 1: Pronóstico 24 h */}
      {activeTab === "forecast24h" && (
        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-900">
              {selectedZone.name} · PM2.5 (µg/m³) y probabilidad de lluvia (%)
            </span>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> PM2.5
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-sky-400/70" /> Lluvia %
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs border border-emerald-400 bg-emerald-100" /> Mejor ventana 2 h
              </span>
            </div>
          </div>

          <div className="h-[250px] w-full sm:h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 10, right: 6, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="pm25FillCompact" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.26} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="xLabel"
                  tick={{ fontSize: 11, fill: "#475569" }}
                  interval={2}
                  tickLine={false}
                  axisLine={{ stroke: "#cbd5e1" }}
                />
                <YAxis
                  yAxisId="pm"
                  domain={[0, maxPm]}
                  tick={{ fontSize: 11, fill: "#059669" }}
                  tickLine={false}
                  axisLine={false}
                  unit=" µg"
                />
                <YAxis
                  yAxisId="rain"
                  orientation="right"
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: "#0284c7" }}
                  tickLine={false}
                  axisLine={false}
                  unit="%"
                />
                <Tooltip content={<HourlyChartTooltip />} />
                {bestStartIdx >= 0 && bestEndIdx >= 0 && (
                  <ReferenceArea
                    yAxisId="pm"
                    x1={chartData[bestStartIdx].xLabel}
                    x2={chartData[bestEndIdx].xLabel}
                    fill="#10b981"
                    fillOpacity={0.14}
                    stroke="#10b981"
                    strokeOpacity={0.35}
                  />
                )}
                <ReferenceLine
                  yAxisId="pm"
                  y={15}
                  stroke="#d97706"
                  strokeDasharray="4 4"
                  label={{
                    value: "OMS 15 µg/m³",
                    position: "insideTopRight",
                    fill: "#b45309",
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                />
                <Bar
                  yAxisId="rain"
                  dataKey="precipitation_probability"
                  fill="#38bdf8"
                  fillOpacity={0.42}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={18}
                />
                <Area
                  yAxisId="pm"
                  type="monotone"
                  dataKey="pm2_5"
                  stroke="#059669"
                  strokeWidth={2.5}
                  fill="url(#pm25FillCompact)"
                  activeDot={{ r: 5, fill: "#059669", stroke: "#ffffff", strokeWidth: 2 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Tira compacta de 3 datos clave */}
          <div className="grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-3 text-xs sm:grid-cols-3 tabular-nums">
            <div className="flex items-center justify-between rounded-xl bg-emerald-50/80 px-3.5 py-2.5">
              <span className="text-emerald-900">Mejor ventana</span>
              <strong className="text-emerald-950">
                {selectedZone.bestWindow2h.dayLabel} {selectedZone.bestWindow2h.startLabel}–
                {selectedZone.bestWindow2h.endLabel} ({selectedZone.bestWindow2h.avgScore}/100)
              </strong>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-amber-50/80 px-3.5 py-2.5">
              <span className="text-amber-900">Pico PM2.5</span>
              <strong className="text-amber-950">
                {selectedZone.worstHour24h.hourLabel} ({selectedZone.worstHour24h.pm2_5} µg/m³ · -
                {selectedZone.bestWindow2h.pm25SavingsVsWorstPct}%)
              </strong>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-sky-50/80 px-3.5 py-2.5">
              <span className="text-sky-900">Lluvia pico</span>
              <strong className="text-sky-950">
                {peakRainHour.hourLabel} ({peakRainHour.precipitation_probability}% · {peakRainHour.precipitation} mm)
              </strong>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Hallazgo 90 días y Calculadora (2 columnas en escritorio) */}
      {activeTab === "insights90d" && (
        <div className="grid grid-cols-1 gap-5 p-4 sm:p-5 lg:grid-cols-12">
          {/* Izquierda: Calculadora rápida X h -> Y h */}
          <div className="flex flex-col justify-between space-y-3 lg:col-span-5">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">Calculadora de exposición PM2.5</h3>
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setCalcSource("open_meteo");
                      setFromHour(omFindings.worst_morning_hour.hour);
                      setToHour(omFindings.best_afternoon_hour.hour);
                    }}
                    className={`rounded-md px-2 py-1 font-semibold transition ${
                      calcSource === "open_meteo" ? "bg-slate-900 text-white" : "text-slate-600"
                    }`}
                  >
                    90d Open-Meteo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCalcSource("siata");
                      setFromHour(siataFindings.worst_morning_hour.hour);
                      setToHour(siataFindings.best_afternoon_hour.hour);
                    }}
                    className={`rounded-md px-2 py-1 font-semibold transition ${
                      calcSource === "siata" ? "bg-slate-900 text-white" : "text-slate-600"
                    }`}
                  >
                    SIATA (7 est.)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                <div>
                  <label htmlFor="calc-from" className="block text-[11px] font-semibold text-slate-500">
                    Sales a las (X)
                  </label>
                  <select
                    id="calc-from"
                    value={fromHour}
                    onChange={(e) => setFromHour(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm font-bold tabular-nums text-slate-900"
                  >
                    {hours24.map((h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, "0")}:00
                      </option>
                    ))}
                  </select>
                </div>

                <ArrowRight className="mb-2.5 h-4 w-4 text-slate-400" />

                <div>
                  <label htmlFor="calc-to" className="block text-[11px] font-semibold text-slate-500">
                    Mueves a las (Y)
                  </label>
                  <select
                    id="calc-to"
                    value={toHour}
                    onChange={(e) => setToHour(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm font-bold tabular-nums text-slate-900"
                  >
                    {hours24.map((h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, "0")}:00
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 2 atajos principales */}
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setCalcSource("open_meteo");
                    setFromHour(6);
                    setToHour(13);
                  }}
                  className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700 hover:bg-emerald-100 hover:text-emerald-950"
                >
                  06:00 → 13:00 (90d)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCalcSource("siata");
                    setFromHour(9);
                    setToHour(17);
                  }}
                  className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700 hover:bg-emerald-100 hover:text-emerald-950"
                >
                  09:00 → 17:00 (SIATA)
                </button>
              </div>
            </div>

            {/* Resultado calculado */}
            <div
              className={`rounded-xl border p-3.5 ${
                calcResult.reductionPct > 0
                  ? "border-emerald-200 bg-emerald-50/70"
                  : calcResult.reductionPct < 0
                    ? "border-rose-200 bg-rose-50/70"
                    : "border-slate-200 bg-slate-50"
              }`}
            >
              <div className="flex items-start gap-2">
                {calcResult.reductionPct >= 0 ? (
                  <TrendingDown className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                ) : (
                  <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                )}
                <div className="text-xs">
                  <p className="font-bold text-slate-900 tabular-nums">
                    {calcResult.reductionPct > 0
                      ? `Reduces tu PM2.5 en ${calcResult.reductionPct}% (${calcResult.fromPm} → ${calcResult.toPm} µg/m³).`
                      : calcResult.reductionPct < 0
                        ? `Aumenta tu PM2.5 en ${Math.abs(calcResult.reductionPct)}% (${calcResult.fromPm} → ${calcResult.toPm} µg/m³).`
                        : `Mismo nivel de PM2.5 (${calcResult.fromPm} µg/m³).`}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-600 tabular-nums">
                    A las {String(toHour).padStart(2, "0")}:00: lluvia prom. <strong>{calcResult.targetRainProb}%</strong> ·
                    UV <strong>{calcResult.targetUv}</strong>.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Derecha: Heatmap compacto hora x zona/estación */}
          <div className="space-y-2.5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Heatmap 00–23 h × sector</h3>
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setHeatmapMode("score_90d");
                    setActiveCellInfo(null);
                  }}
                  className={`rounded-md px-2 py-1 font-semibold transition ${
                    heatmapMode === "score_90d" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
                  }`}
                >
                  Score 90d
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHeatmapMode("rain_90d");
                    setActiveCellInfo(null);
                  }}
                  className={`rounded-md px-2 py-1 font-semibold transition ${
                    heatmapMode === "rain_90d" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
                  }`}
                >
                  Lluvia %
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHeatmapMode("siata_pm25");
                    setActiveCellInfo(null);
                  }}
                  className={`rounded-md px-2 py-1 font-semibold transition ${
                    heatmapMode === "siata_pm25" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
                  }`}
                >
                  SIATA PM2.5
                </button>
              </div>
            </div>

            <div className="overflow-x-auto pb-1">
              <div className="min-w-[540px]">
                <div className="grid grid-cols-[112px_repeat(24,minmax(0,1fr))] gap-0.5 text-center text-[9px] font-semibold text-slate-400">
                  <div className="text-left text-slate-500">
                    {heatmapMode === "siata_pm25" ? "Estación" : "Zona"}
                  </div>
                  {hours24.map((h) => (
                    <div key={h} className="tabular-nums">
                      {h % 2 === 0 ? String(h).padStart(2, "0") : ""}
                    </div>
                  ))}
                </div>

                <div className="mt-1 space-y-0.5">
                  {heatmapMode !== "siata_pm25"
                    ? historical.zones_90d.map((z) => (
                        <div
                          key={z.id}
                          className="grid grid-cols-[112px_repeat(24,minmax(0,1fr))] items-center gap-0.5"
                        >
                          <div className="truncate pr-1.5 text-[11px] font-medium text-slate-700">
                            {z.name.split(" / ")[0]}
                          </div>
                          {z.hourly.map((cell) => {
                            const val =
                              heatmapMode === "score_90d"
                                ? Math.round(cell.outdoor_score)
                                : Math.round(cell.precip_prob_mean);
                            const cls =
                              heatmapMode === "score_90d"
                                ? scoreCellClass(cell.outdoor_score)
                                : rainCellClass(cell.precip_prob_mean);
                            const detail = `${z.name.split(" / ")[0]} · ${String(cell.hour).padStart(2, "0")}:00 → Score ${cell.outdoor_score} · PM2.5 ${cell.pm2_5_mean} µg/m³ · Lluvia ${cell.precip_prob_mean}%`;
                            return (
                              <button
                                key={cell.hour}
                                type="button"
                                onMouseEnter={() => setActiveCellInfo(detail)}
                                onClick={() => setActiveCellInfo(detail)}
                                title={detail}
                                className={`flex h-6 items-center justify-center rounded-[3px] text-[9px] font-semibold tabular-nums transition hover:ring-1 hover:ring-slate-900 ${cls}`}
                              >
                                {val}
                              </button>
                            );
                          })}
                        </div>
                      ))
                    : historical.siata_medellin.stations.map((st) => (
                        <div
                          key={st.code}
                          className="grid grid-cols-[112px_repeat(24,minmax(0,1fr))] items-center gap-0.5"
                        >
                          <div className="truncate pr-1.5 text-[11px] font-medium text-slate-700">
                            {st.short_name}
                          </div>
                          {st.hourly_pm2_5.map((cell) => {
                            const detail = `SIATA ${st.short_name} · ${String(cell.hour).padStart(2, "0")}:00 → ${cell.pm2_5_mean} µg/m³ (prom. 2023–2024)`;
                            return (
                              <button
                                key={cell.hour}
                                type="button"
                                onMouseEnter={() => setActiveCellInfo(detail)}
                                onClick={() => setActiveCellInfo(detail)}
                                title={detail}
                                className={`flex h-6 items-center justify-center rounded-[3px] text-[9px] font-semibold tabular-nums transition hover:ring-1 hover:ring-slate-900 ${siataPmCellClass(
                                  cell.pm2_5_mean
                                )}`}
                              >
                                {Math.round(cell.pm2_5_mean)}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 tabular-nums">
              <span>
                {activeCellInfo ??
                  `Tarde más lluviosa: ${omFindings.rainiest_afternoon_day.day_name} (${omFindings.rainiest_afternoon_day.afternoon_precip_prob_mean}%) · Más seca: ${omFindings.driest_afternoon_day.day_name} (${omFindings.driest_afternoon_day.afternoon_precip_prob_mean}%)`}
              </span>
              <span className="text-slate-400">
                Brecha SIATA: -{siataFindings.cleanest_vs_most_polluted_reduction_pct}% ({siataFindings.cleanest_station.short_name} vs. {siataFindings.most_polluted_station.short_name})
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
