"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Calculator, CalendarDays, Flame, Layers, TrendingDown, TrendingUp } from "lucide-react";
import { computeExposureChange } from "@/lib/air-metrics";
import type { HistoricalSummary } from "@/lib/types";

interface HistoricalInsightsProps {
  historical: HistoricalSummary;
}

type HeatmapMode = "score_90d" | "rain_90d" | "siata_pm25";
type CalcSource = "open_meteo" | "siata";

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

export function HistoricalInsights({ historical }: HistoricalInsightsProps) {
  const [heatmapMode, setHeatmapMode] = useState<HeatmapMode>("score_90d");
  const [activeCellInfo, setActiveCellInfo] = useState<string | null>(null);

  const omFindings = historical.findings.open_meteo_90d;
  const siataFindings = historical.findings.siata_medellin_stations;

  const [calcSource, setCalcSource] = useState<CalcSource>("open_meteo");
  const [siataStationCode, setSiataStationCode] = useState<string>("city_avg");
  const [fromHour, setFromHour] = useState<number>(omFindings.worst_morning_hour.hour);
  const [toHour, setToHour] = useState<number>(omFindings.best_afternoon_hour.hour);

  const handleSourceSwitch = (next: CalcSource) => {
    setCalcSource(next);
    if (next === "open_meteo") {
      setFromHour(omFindings.worst_morning_hour.hour);
      setToHour(omFindings.best_afternoon_hour.hour);
    } else {
      setFromHour(siataFindings.worst_morning_hour.hour);
      setToHour(siataFindings.best_afternoon_hour.hour);
    }
  };

  const calcResult = useMemo(() => {
    let fromPm = 0;
    let toPm = 0;
    let sourceLabel = "";

    if (calcSource === "open_meteo") {
      const a = historical.hourly_90d[fromHour];
      const b = historical.hourly_90d[toHour];
      fromPm = a?.pm2_5_mean ?? 0;
      toPm = b?.pm2_5_mean ?? 0;
      sourceLabel = "Open-Meteo últimos 90 días (Valle de Aburrá)";
    } else if (siataStationCode === "city_avg") {
      const a = historical.siata_medellin.hourly_pm2_5[fromHour];
      const b = historical.siata_medellin.hourly_pm2_5[toHour];
      fromPm = a?.pm2_5_mean ?? 0;
      toPm = b?.pm2_5_mean ?? 0;
      sourceLabel = "Promedio 7 estaciones oficiales SIATA en Medellín";
    } else {
      const st = historical.siata_medellin.stations.find((s) => String(s.code) === siataStationCode);
      fromPm = st?.hourly_pm2_5[fromHour]?.pm2_5_mean ?? 0;
      toPm = st?.hourly_pm2_5[toHour]?.pm2_5_mean ?? 0;
      sourceLabel = `Estación SIATA ${st?.short_name ?? ""}`;
    }

    const { deltaPm25, reductionPct } = computeExposureChange(fromPm, toPm);
    const targetWeather = historical.hourly_90d[toHour];

    return {
      fromPm,
      toPm,
      deltaPm25,
      reductionPct,
      sourceLabel,
      targetRainProb: targetWeather?.precip_prob_mean ?? 0,
      targetUv: targetWeather?.uv_mean ?? 0,
      targetScore: targetWeather?.outdoor_score ?? 0,
    };
  }, [calcSource, siataStationCode, fromHour, toHour, historical]);

  const hours24 = Array.from({ length: 24 }, (_, i) => i);

  return (
    <section aria-labelledby="hallazgos-heading" className="space-y-5">
      <div>
        <h2 id="hallazgos-heading" className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
          3. Lo que revelan los últimos 90 días (y la red oficial SIATA)
        </h2>
        <p className="text-xs text-slate-600 sm:text-sm">
          Análisis reproducible sobre{" "}
          <strong className="text-slate-800">
            {omFindings.total_zone_hours.toLocaleString("es-CO")} zona-horas
          </strong>{" "}
          recientes de Open-Meteo y{" "}
          <strong className="text-slate-800">
            {historical.profiling.siata_medellin.valid_records.toLocaleString("es-CO")} registros validados
          </strong>{" "}
          de 7 estaciones SIATA en Medellín.
        </p>
      </div>

      {/* 4 tarjetas de hallazgos verificables */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Ciclo horario · 90 días</p>
          <p className="mt-1.5 text-3xl font-black tabular-nums text-emerald-950">
            -{omFindings.morning_to_afternoon_pm25_reduction_pct}%
          </p>
          <p className="mt-1 text-xs leading-relaxed text-emerald-900">
            menos PM2.5 al mover la salida de las <strong>{omFindings.worst_morning_hour.label}</strong> (
            {omFindings.worst_morning_hour.pm2_5_mean} µg/m³) a las{" "}
            <strong>{omFindings.best_afternoon_hour.label}</strong> ({omFindings.best_afternoon_hour.pm2_5_mean} µg/m³).
          </p>
        </div>

        <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">Estaciones en tierra · SIATA</p>
          <p className="mt-1.5 text-3xl font-black tabular-nums text-teal-950">
            -{siataFindings.morning_to_afternoon_pm25_reduction_pct}%
          </p>
          <p className="mt-1 text-xs leading-relaxed text-teal-900">
            menos PM2.5 entre el pico de las <strong>{siataFindings.worst_morning_hour.label}</strong> (
            {siataFindings.worst_morning_hour.pm2_5_mean} µg/m³) y las{" "}
            <strong>{siataFindings.best_afternoon_hour.label}</strong> ({siataFindings.best_afternoon_hour.pm2_5_mean}{" "}
            µg/m³).
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Brecha entre zonas · SIATA</p>
          <p className="mt-1.5 text-3xl font-black tabular-nums text-amber-950">
            -{siataFindings.cleanest_vs_most_polluted_reduction_pct}%
          </p>
          <p className="mt-1 text-xs leading-relaxed text-amber-900">
            menos PM2.5 en <strong>{siataFindings.cleanest_station.short_name}</strong> (
            {siataFindings.cleanest_station.pm2_5_mean} µg/m³) frente a{" "}
            <strong>{siataFindings.most_polluted_station.short_name}</strong> (
            {siataFindings.most_polluted_station.pm2_5_mean} µg/m³).
          </p>
        </div>

        <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-sky-800">Lluvia en la tarde (13–19 h)</p>
          <p className="mt-1.5 text-3xl font-black tabular-nums text-sky-950">
            {omFindings.rainiest_afternoon_day.afternoon_precip_prob_mean}%
          </p>
          <p className="mt-1 text-xs leading-relaxed text-sky-900">
            <strong>{omFindings.rainiest_afternoon_day.day_name}</strong> es el día más lluvioso en la tarde y{" "}
            <strong>{omFindings.rainiest_afternoon_zone.name.split(" / ")[0]}</strong> (
            {omFindings.rainiest_afternoon_zone.afternoon_precip_prob_mean}%) supera a{" "}
            {omFindings.driest_afternoon_zone.name.split(" / ")[0]} (
            {omFindings.driest_afternoon_zone.afternoon_precip_prob_mean}%).
          </p>
        </div>
      </div>

      {/* Heatmap interactivo hora x zona/estación */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Layers className="h-4 w-4 text-emerald-600" />
              Heatmap interactivo: hora del día (00–23 h) × zona
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Toca o pasa el cursor sobre cualquier celda para inspeccionar el valor exacto por hora y sector.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-100 p-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setHeatmapMode("score_90d");
                setActiveCellInfo(null);
              }}
              className={`rounded-lg px-2.5 py-1.5 font-semibold transition ${
                heatmapMode === "score_90d" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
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
              className={`rounded-lg px-2.5 py-1.5 font-semibold transition ${
                heatmapMode === "rain_90d" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Lluvia 90d (%)
            </button>
            <button
              type="button"
              onClick={() => {
                setHeatmapMode("siata_pm25");
                setActiveCellInfo(null);
              }}
              className={`rounded-lg px-2.5 py-1.5 font-semibold transition ${
                heatmapMode === "siata_pm25"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              PM2.5 SIATA (real)
            </button>
          </div>
        </div>

        {/* Matriz desplazable horizontalmente en móvil */}
        <div className="mt-4 overflow-x-auto pb-2">
          <div className="min-w-[680px]">
            {/* Encabezado de horas */}
            <div className="grid grid-cols-[145px_repeat(24,minmax(0,1fr))] gap-1 text-center text-[10px] font-semibold text-slate-500">
              <div className="text-left">
                {heatmapMode === "siata_pm25" ? "Estación SIATA" : "Zona Medellín"}
              </div>
              {hours24.map((h) => (
                <div key={h} className="tabular-nums">
                  {String(h).padStart(2, "0")}
                </div>
              ))}
            </div>

            {/* Filas */}
            <div className="mt-1.5 space-y-1">
              {heatmapMode !== "siata_pm25"
                ? historical.zones_90d.map((z) => (
                    <div
                      key={z.id}
                      className="grid grid-cols-[145px_repeat(24,minmax(0,1fr))] items-center gap-1"
                    >
                      <div className="truncate pr-2 text-xs font-medium text-slate-700" title={z.name}>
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
                        const detail = `${z.name} · ${String(cell.hour).padStart(2, "0")}:00 → Score ${cell.outdoor_score}/100 · PM2.5 ${cell.pm2_5_mean} µg/m³ · Lluvia ${cell.precip_prob_mean}% · UV ${cell.uv_mean} · Temp ${cell.temp_mean}°C`;
                        return (
                          <button
                            key={cell.hour}
                            type="button"
                            onMouseEnter={() => setActiveCellInfo(detail)}
                            onFocus={() => setActiveCellInfo(detail)}
                            onClick={() => setActiveCellInfo(detail)}
                            title={detail}
                            className={`flex h-7 items-center justify-center rounded-sm text-[10px] font-semibold tabular-nums transition hover:scale-105 hover:ring-2 hover:ring-slate-900 ${cls}`}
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
                      className="grid grid-cols-[145px_repeat(24,minmax(0,1fr))] items-center gap-1"
                    >
                      <div className="truncate pr-2 text-xs font-medium text-slate-700" title={st.name}>
                        {st.short_name}
                      </div>
                      {st.hourly_pm2_5.map((cell) => {
                        const detail = `SIATA ${st.short_name} · ${String(cell.hour).padStart(2, "0")}:00 → PM2.5 promedio ${cell.pm2_5_mean} µg/m³ (serie validada 2023-07 a 2024-07, ${st.valid_hours.toLocaleString("es-CO")} h válidas)`;
                        return (
                          <button
                            key={cell.hour}
                            type="button"
                            onMouseEnter={() => setActiveCellInfo(detail)}
                            onFocus={() => setActiveCellInfo(detail)}
                            onClick={() => setActiveCellInfo(detail)}
                            title={detail}
                            className={`flex h-7 items-center justify-center rounded-sm text-[10px] font-semibold tabular-nums transition hover:scale-105 hover:ring-2 hover:ring-slate-900 ${siataPmCellClass(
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

        {/* Barra de inspección + leyenda */}
        <div className="mt-3 flex flex-col gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between">
          <p className="font-medium text-slate-700">
            {activeCellInfo ??
              (heatmapMode === "score_90d"
                ? "Verde oscuro = mejor puntaje Ventana Limpia (≥84/100). Las 08:00–09:00 lideran los últimos 90 días."
                : heatmapMode === "rain_90d"
                  ? "Azul intenso = probabilidad de lluvia ≥65%. El pico vespertino se concentra entre 15:00 y 17:00."
                  : "Verde ≤15 µg/m³ (guía OMS) · Naranja/Rojo >22–30 µg/m³. Nota la inversión térmica de 07:00–10:00 y la limpieza a las 16:00–17:00.")}
          </p>
          <span className="shrink-0 text-[11px] text-slate-500">
            {heatmapMode === "siata_pm25" ? "SIATA 2023-07 a 2024-07 (µg/m³)" : "Open-Meteo últimos 90 días"}
          </span>
        </div>
      </div>

      {/* Calculadora de exposición + Lluvia por día de la semana */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Calculadora rápida de exposición a PM2.5 */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <Calculator className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                  Calculadora rápida de exposición a PM2.5
                </h3>
                <p className="text-xs text-slate-500">
                  Simula cuánto reduces tu exposición cambiando tu hora habitual de salida.
                </p>
              </div>
            </div>
          </div>

          {/* Selector de base de datos */}
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-600">Base verificada:</span>
            <button
              type="button"
              onClick={() => handleSourceSwitch("open_meteo")}
              className={`rounded-full border px-3 py-1 font-semibold transition ${
                calcSource === "open_meteo"
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              Últimos 90 días (Open-Meteo)
            </button>
            <button
              type="button"
              onClick={() => handleSourceSwitch("siata")}
              className={`rounded-full border px-3 py-1 font-semibold transition ${
                calcSource === "siata"
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              Estaciones en tierra (SIATA)
            </button>
          </div>

          {calcSource === "siata" && (
            <div className="mt-3">
              <label htmlFor="siata-station-select" className="block text-xs font-medium text-slate-600">
                Estación oficial SIATA en Medellín
              </label>
              <select
                id="siata-station-select"
                value={siataStationCode}
                onChange={(e) => setSiataStationCode(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none sm:text-sm"
              >
                <option value="city_avg">Promedio Medellín (7 estaciones oficiales)</option>
                {historical.siata_medellin.stations.map((st) => (
                  <option key={st.code} value={String(st.code)}>
                    {st.short_name} — prom. {st.pm2_5_mean} µg/m³ ({st.zone_label})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Selectores de hora X -> hora Y */}
          <div className="mt-4 grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
            <div>
              <label htmlFor="from-hour" className="block text-xs font-semibold text-slate-700">
                Si hoy sales a las (X)
              </label>
              <select
                id="from-hour"
                value={fromHour}
                onChange={(e) => setFromHour(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold tabular-nums text-slate-900 focus:border-emerald-500 focus:outline-none"
              >
                {hours24.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, "0")}:00
                  </option>
                ))}
              </select>
            </div>

            <div className="hidden justify-center pt-5 sm:flex">
              <ArrowRight className="h-5 w-5 text-slate-400" />
            </div>

            <div>
              <label htmlFor="to-hour" className="block text-xs font-semibold text-slate-700">
                Y la mueves a las (Y)
              </label>
              <select
                id="to-hour"
                value={toHour}
                onChange={(e) => setToHour(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold tabular-nums text-slate-900 focus:border-emerald-500 focus:outline-none"
              >
                {hours24.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, "0")}:00
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Atajos rápidos verificados */}
          <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
            <span className="self-center text-slate-500">Atajos:</span>
            <button
              type="button"
              onClick={() => {
                setCalcSource("open_meteo");
                setFromHour(6);
                setToHour(13);
              }}
              className="rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-700 hover:bg-emerald-100 hover:text-emerald-900"
            >
              06:00 → 13:00 (90d)
            </button>
            <button
              type="button"
              onClick={() => {
                setCalcSource("open_meteo");
                setFromHour(20);
                setToHour(13);
              }}
              className="rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-700 hover:bg-emerald-100 hover:text-emerald-900"
            >
              20:00 → 13:00 (pico nocturno)
            </button>
            <button
              type="button"
              onClick={() => {
                setCalcSource("siata");
                setSiataStationCode("city_avg");
                setFromHour(9);
                setToHour(17);
              }}
              className="rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-700 hover:bg-emerald-100 hover:text-emerald-900"
            >
              09:00 → 17:00 (SIATA)
            </button>
          </div>

          {/* Resultado calculado */}
          <div
            className={`mt-4 rounded-2xl border p-4 ${
              calcResult.reductionPct > 0
                ? "border-emerald-200 bg-emerald-50/80"
                : calcResult.reductionPct < 0
                  ? "border-rose-200 bg-rose-50/80"
                  : "border-slate-200 bg-slate-50"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                {calcResult.reductionPct >= 0 ? (
                  <TrendingDown className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                ) : (
                  <TrendingUp className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
                )}
                <div>
                  <p className="text-sm font-bold text-slate-900 sm:text-base">
                    {calcResult.reductionPct > 0 ? (
                      <>
                        Si mueves tu salida de las{" "}
                        <span className="tabular-nums">{String(fromHour).padStart(2, "0")}:00</span> a las{" "}
                        <span className="tabular-nums">{String(toHour).padStart(2, "0")}:00</span>, reduces tu exposición
                        a PM2.5 en un{" "}
                        <span className="text-emerald-700 tabular-nums">{calcResult.reductionPct}%</span>.
                      </>
                    ) : calcResult.reductionPct < 0 ? (
                      <>
                        Cambiar de las <span className="tabular-nums">{String(fromHour).padStart(2, "0")}:00</span> a
                        las <span className="tabular-nums">{String(toHour).padStart(2, "0")}:00</span>{" "}
                        <span className="text-rose-700">
                          aumentaría tu exposición a PM2.5 en {Math.abs(calcResult.reductionPct)}%
                        </span>
                        .
                      </>
                    ) : (
                      <>Ambas horas tienen exactamente el mismo promedio de PM2.5 ({calcResult.fromPm} µg/m³).</>
                    )}
                  </p>
                  <p className="mt-1 text-xs text-slate-600 tabular-nums">
                    {calcResult.fromPm} µg/m³ → <strong>{calcResult.toPm} µg/m³</strong> ({calcResult.sourceLabel}).
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-200/70 pt-2.5 text-[11px] text-slate-700 tabular-nums">
              <span className="rounded-md bg-white/80 px-2 py-1">
                Lluvia prom. a las {String(toHour).padStart(2, "0")}:00:{" "}
                <strong className="text-sky-700">{calcResult.targetRainProb}%</strong>
              </span>
              <span className="rounded-md bg-white/80 px-2 py-1">
                UV prom.: <strong className="text-amber-700">{calcResult.targetUv}</strong>
              </span>
              <span className="rounded-md bg-white/80 px-2 py-1">
                Ventana Score 90d: <strong>{calcResult.targetScore}/100</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Lluvia por día de la semana + Entre semana vs Fin de semana */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
          <div>
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-sky-600" />
              <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                Lluvia vespertina por día (13:00–19:00)
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Probabilidad promedio de lluvia en la tarde durante los últimos 90 días.
            </p>

            <div className="mt-4 space-y-2.5">
              {historical.day_of_week_90d.map((d) => {
                const isRainiest = d.day_name === omFindings.rainiest_afternoon_day.day_name;
                return (
                  <div key={d.day_index} className="space-y-1">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className={`font-medium ${isRainiest ? "font-bold text-sky-900" : "text-slate-700"}`}>
                        {d.day_name}
                        {isRainiest && (
                          <span className="ml-1.5 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
                            Más lluvioso
                          </span>
                        )}
                      </span>
                      <span className="font-semibold text-slate-800">
                        {d.afternoon_precip_prob_mean}%{" "}
                        <span className="font-normal text-slate-400">({d.afternoon_precip_mean_mm} mm/h)</span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${isRainiest ? "bg-sky-600" : "bg-sky-400/80"}`}
                        style={{ width: `${Math.min(100, d.afternoon_precip_prob_mean)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Entre semana vs fin de semana */}
          <div className="mt-5 rounded-xl border border-slate-100 bg-slate-50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Flame className="h-3.5 w-3.5 text-amber-600" />
              Entre semana vs. Fin de semana (PM2.5)
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs tabular-nums">
              <div className="rounded-lg bg-white p-2.5 shadow-2xs">
                <p className="text-[11px] text-slate-500">Lun – Vie</p>
                <p className="mt-0.5 text-base font-bold text-slate-900">
                  {historical.weekday_vs_weekend_90d.weekday.pm2_5_mean} µg/m³
                </p>
                <p className="text-[10px] text-slate-500">SIATA: {siataFindings.weekday_pm25_mean} µg/m³</p>
              </div>
              <div className="rounded-lg bg-white p-2.5 shadow-2xs">
                <p className="text-[11px] text-slate-500">Sáb – Dom</p>
                <p className="mt-0.5 text-base font-bold text-emerald-700">
                  {historical.weekday_vs_weekend_90d.weekend.pm2_5_mean} µg/m³
                </p>
                <p className="text-[10px] text-slate-500">SIATA: {siataFindings.weekend_pm25_mean} µg/m³</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
