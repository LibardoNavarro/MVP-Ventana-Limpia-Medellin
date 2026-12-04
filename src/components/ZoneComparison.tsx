"use client";

import { useMemo } from "react";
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
import { Info, MapPin } from "lucide-react";
import type { ComunasGeoJson, HistoricalSummary, HourlyPoint, ZoneForecast } from "@/lib/types";

interface ZoneComparisonProps {
  zones: ZoneForecast[];
  selectedZone: ZoneForecast;
  onSelectZone: (zoneId: string) => void;
  comunasGeoJson: ComunasGeoJson;
  historical: HistoricalSummary;
}

const URBAN_COMUNA_CODES = new Set([
  "01",
  "02",
  "03",
  "04",
  "05",
  "06",
  "07",
  "08",
  "09",
  "10",
  "11",
  "12",
  "13",
  "14",
  "15",
  "16",
]);

interface ProjectedFeature {
  comuna: string;
  nombre: string;
  isUrban: boolean;
  pathD: string;
}

function projectRing(
  ring: number[][],
  minLon: number,
  maxLon: number,
  minLat: number,
  maxLat: number,
  width: number,
  height: number,
  pad: number
): string {
  const lonSpan = maxLon - minLon || 1;
  const latSpan = maxLat - minLat || 1;
  const usableW = width - pad * 2;
  const usableH = height - pad * 2;
  const scale = Math.min(usableW / lonSpan, usableH / latSpan);
  const offsetX = pad + (usableW - lonSpan * scale) / 2;
  const offsetY = pad + (usableH - latSpan * scale) / 2;

  return (
    ring
      .map(([lon, lat], idx) => {
        const x = offsetX + (lon - minLon) * scale;
        const y = offsetY + (maxLat - lat) * scale;
        return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ") + " Z"
  );
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: HourlyPoint }>;
}

function HourlyChartTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur-xs">
      <p className="font-bold text-slate-900">
        {pt.dayLabel} · {pt.hourLabel}
      </p>
      <div className="mt-1.5 space-y-1 tabular-nums">
        <p className="flex items-center justify-between gap-4">
          <span className="text-slate-600">PM2.5:</span>
          <span className="font-semibold text-emerald-700">
            {pt.pm2_5} µg/m³ ({pt.ica.category})
          </span>
        </p>
        <p className="flex items-center justify-between gap-4">
          <span className="text-slate-600">Prob. lluvia:</span>
          <span className="font-semibold text-sky-700">
            {pt.precipitation_probability}% ({pt.precipitation} mm)
          </span>
        </p>
        <p className="flex items-center justify-between gap-4">
          <span className="text-slate-600">UV / Temp.:</span>
          <span className="font-semibold text-amber-700">
            UV {pt.uv_index} · {pt.temperature_2m}°C
          </span>
        </p>
        <p className="flex items-center justify-between gap-4 border-t border-slate-100 pt-1">
          <span className="font-medium text-slate-700">Ventana Score:</span>
          <span className="font-bold text-slate-900">{pt.outdoor_score}/100</span>
        </p>
      </div>
    </div>
  );
}

export function ZoneComparison({
  zones,
  selectedZone,
  onSelectZone,
  comunasGeoJson,
  historical,
}: ZoneComparisonProps) {
  const width = 420;
  const height = 390;
  const pad = 18;

  // Proyectamos centrados en las 16 comunas urbanas de Medellín para que las 6 zonas se vean nítidas y grandes
  const { projectedFeatures, projectPoint } = useMemo(() => {
    const urbanFeatures = comunasGeoJson.features.filter((f) => URBAN_COMUNA_CODES.has(f.properties.comuna));
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;

    const scanRing = (ring: number[][]) => {
      for (const [lon, lat] of ring) {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
    };

    for (const f of urbanFeatures) {
      if (f.geometry.type === "Polygon") {
        f.geometry.coordinates.forEach(scanRing);
      } else {
        f.geometry.coordinates.forEach((poly) => poly.forEach(scanRing));
      }
    }

    // Margen ligero para contexto urbano
    const lonPad = (maxLon - minLon) * 0.04;
    const latPad = (maxLat - minLat) * 0.04;
    minLon -= lonPad;
    maxLon += lonPad;
    minLat -= latPad;
    maxLat += latPad;

    const lonSpan = maxLon - minLon || 1;
    const latSpan = maxLat - minLat || 1;
    const usableW = width - pad * 2;
    const usableH = height - pad * 2;
    const scale = Math.min(usableW / lonSpan, usableH / latSpan);
    const offsetX = pad + (usableW - lonSpan * scale) / 2;
    const offsetY = pad + (usableH - latSpan * scale) / 2;

    const features: ProjectedFeature[] = urbanFeatures.map((f) => {
      const rings: string[] = [];
      if (f.geometry.type === "Polygon") {
        f.geometry.coordinates.forEach((ring) =>
          rings.push(projectRing(ring, minLon, maxLon, minLat, maxLat, width, height, pad))
        );
      } else {
        f.geometry.coordinates.forEach((poly) =>
          poly.forEach((ring) => rings.push(projectRing(ring, minLon, maxLon, minLat, maxLat, width, height, pad)))
        );
      }
      return {
        comuna: f.properties.comuna,
        nombre: f.properties.nombre,
        isUrban: true,
        pathD: rings.join(" "),
      };
    });

    const project = (lat: number, lon: number) => ({
      x: offsetX + (lon - minLon) * scale,
      y: offsetY + (maxLat - lat) * scale,
    });

    return { projectedFeatures: features, projectPoint: project };
  }, [comunasGeoJson]);

  const siataByZoneId = useMemo(() => {
    const map: Record<string, { mean: number; stationName: string; note: string }> = {};
    for (const hz of historical.zones_90d) {
      const st = historical.siata_medellin.stations.find((s) => s.code === hz.siata_station_code);
      if (st) {
        map[hz.id] = { mean: st.pm2_5_mean, stationName: st.short_name, note: hz.siata_station_note };
      }
    }
    return map;
  }, [historical]);

  const chartData = selectedZone.next24h.map((pt, i) => ({
    ...pt,
    xLabel: i === 0 ? `${pt.hourLabel}` : pt.hourLabel,
  }));

  const maxPm = Math.max(20, Math.ceil(Math.max(...chartData.map((d) => d.pm2_5)) / 5) * 5 + 5);
  const bestStartIdx = chartData.findIndex((d) => d.time === selectedZone.bestWindow2h.startTime);
  const bestEndIdx = chartData.findIndex((d) => d.time === selectedZone.bestWindow2h.endTime);

  return (
    <section aria-labelledby="comparativo-heading" className="space-y-4">
      <div>
        <h2 id="comparativo-heading" className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
          2. Mapa de Medellín y pronóstico hora a hora (24 h)
        </h2>
        <p className="text-xs text-slate-600 sm:text-sm">
          Haz clic en cualquiera de las 6 zonas del mapa para comparar su pronóstico de lluvia, temperatura y la curva
          de PM2.5 de las próximas 24 horas.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Mapa vectorial interactivo de comunas */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <MapPin className="h-4 w-4 text-emerald-600" />
              Comunas urbanas de Medellín (6 zonas)
            </div>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
              GeoJSON oficial · 16 comunas
            </span>
          </div>

          <div className="relative mt-3 overflow-hidden rounded-xl border border-slate-100 bg-slate-50/80">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              role="img"
              aria-label="Mapa interactivo de las 16 comunas urbanas de Medellín con 6 zonas seleccionables"
              className="mx-auto h-auto max-h-[360px] w-full"
            >
              {/* Polígonos reales de comunas */}
              {projectedFeatures.map((feat) => {
                const matchedZone = zones.find((z) => z.comuna === feat.comuna);
                const isSelected = selectedZone.comuna === feat.comuna;
                return (
                  <path
                    key={feat.comuna}
                    d={feat.pathD}
                    onClick={() => matchedZone && onSelectZone(matchedZone.id)}
                    className={`transition-colors duration-200 ${
                      isSelected
                        ? "cursor-pointer fill-emerald-200/85 stroke-emerald-700 stroke-[1.75]"
                        : matchedZone
                          ? "cursor-pointer fill-teal-50/90 stroke-slate-300 stroke-[1] hover:fill-emerald-100"
                          : "fill-slate-100/90 stroke-slate-300/80 stroke-[0.8]"
                    }`}
                  >
                    <title>
                      Comuna {feat.comuna}: {feat.nombre}
                    </title>
                  </path>
                );
              })}

              {/* Pines interactivos de las 6 zonas */}
              {zones.map((z) => {
                const { x, y } = projectPoint(z.lat, z.lon);
                const active = z.id === selectedZone.id;
                // Desplazamiento inteligente de etiquetas para evitar superposición
                const labelOffsets: Record<string, { dx: number; dy: number; anchor: "start" | "end" | "middle" }> = {
                  aranjuez: { dx: 12, dy: -4, anchor: "start" },
                  robledo: { dx: -12, dy: -4, anchor: "end" },
                  centro: { dx: 12, dy: 4, anchor: "start" },
                  laureles: { dx: -12, dy: 4, anchor: "end" },
                  belen: { dx: -12, dy: 12, anchor: "end" },
                  poblado: { dx: 12, dy: 6, anchor: "start" },
                };
                const off = labelOffsets[z.id] ?? { dx: 10, dy: 0, anchor: "start" };
                const shortTitle = z.name.split(" / ")[0];
                return (
                  <g
                    key={z.id}
                    transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)})`}
                    onClick={() => onSelectZone(z.id)}
                    className="cursor-pointer"
                    role="button"
                    tabIndex={0}
                    aria-label={`Seleccionar zona ${z.name}, puntaje ${z.current.outdoor_score}`}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectZone(z.id);
                      }
                    }}
                  >
                    {active && <circle r={15} className="fill-emerald-500/20" />}
                    <circle
                      r={active ? 9 : 7}
                      className={
                        active
                          ? "fill-slate-900 stroke-white stroke-[2.5]"
                          : "fill-emerald-600 stroke-white stroke-[2] hover:fill-slate-800"
                      }
                    />
                    <text
                      textAnchor="middle"
                      dy="3.5"
                      className="pointer-events-none select-none fill-white text-[8.5px] font-bold tabular-nums"
                    >
                      {z.current.outdoor_score}
                    </text>
                    <text
                      x={off.dx}
                      y={off.dy}
                      textAnchor={off.anchor}
                      className={`pointer-events-none select-none text-[10.5px] font-bold ${
                        active ? "fill-slate-950" : "fill-slate-700"
                      }`}
                      style={{ paintOrder: "stroke", stroke: "#ffffff", strokeWidth: 3 }}
                    >
                      {shortTitle}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Tabla compacta comparativa de las 6 zonas */}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] text-slate-500">
                  <th className="py-1.5 font-medium">Zona</th>
                  <th className="py-1.5 text-right font-medium">Lluvia hoy</th>
                  <th className="py-1.5 text-right font-medium">Temp.</th>
                  <th className="py-1.5 text-right font-medium">Ref. SIATA*</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {zones.map((z) => {
                  const active = z.id === selectedZone.id;
                  const siataRef = siataByZoneId[z.id];
                  return (
                    <tr
                      key={z.id}
                      onClick={() => onSelectZone(z.id)}
                      className={`cursor-pointer transition ${
                        active ? "bg-emerald-50/80 font-semibold text-slate-950" : "text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <td className="py-1.5 pr-2">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className={`h-2 w-2 rounded-full ${active ? "bg-emerald-600" : "bg-slate-300"}`}
                            aria-hidden="true"
                          />
                          {z.name.split(" / ")[0]}
                        </span>
                      </td>
                      <td className="py-1.5 text-right text-sky-700">{z.current.precipitation_probability}%</td>
                      <td className="py-1.5 text-right">{z.current.temperature_2m}°C</td>
                      <td className="py-1.5 text-right text-slate-600">
                        {siataRef ? `${siataRef.mean} µg/m³` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-1.5 text-[10px] leading-snug text-slate-500">
              *Ref. SIATA: promedio anual validado (`2023-07` a `2024-07`) de la estación oficial SIATA en o más cercana
              a cada zona.
            </p>
          </div>
        </div>

        {/* Gráfico combinado 24 h (PM2.5 + Probabilidad de lluvia + Mejor ventana) */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                  Curva de las próximas 24 h — {selectedZone.name}
                </h3>
                <p className="text-xs text-slate-500">
                  PM2.5 (µg/m³, línea verde) frente a probabilidad de lluvia (%, barras azules). Franja sombreada =
                  mejor ventana de 2 h.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> PM2.5
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-sky-400/70" /> Lluvia %
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs border border-emerald-400 bg-emerald-100" /> Mejor ventana
                </span>
              </div>
            </div>

            <div className="mt-4 h-[310px] w-full sm:h-[340px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 12, right: 8, left: -14, bottom: 4 }}>
                  <defs>
                    <linearGradient id="pm25Fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#059669" stopOpacity={0.28} />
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
                      value: "Guía 24 h OMS (15 µg/m³)",
                      position: "insideTopRight",
                      fill: "#b45309",
                      fontSize: 10,
                      fontWeight: 600,
                    }}
                  />
                  <Bar
                    yAxisId="rain"
                    dataKey="precipitation_probability"
                    name="Prob. lluvia"
                    fill="#38bdf8"
                    fillOpacity={0.42}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={18}
                  />
                  <Area
                    yAxisId="pm"
                    type="monotone"
                    dataKey="pm2_5"
                    name="PM2.5"
                    stroke="#059669"
                    strokeWidth={2.5}
                    fill="url(#pm25Fill)"
                    activeDot={{ r: 5, fill: "#059669", stroke: "#ffffff", strokeWidth: 2 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="mt-3 flex items-start gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-600">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
            <p>
              <strong>Transparencia de resolución:</strong> en tiempo real, Open-Meteo / CAMS Global (~40 km) entrega la
              tendencia horaria de PM2.5 y UV a escala Valle de Aburrá, mientras lluvia y temperatura sí cambian entre
              las 6 zonas. Abajo puedes explorar la brecha intraurbana real medida en tierra por las 7 estaciones SIATA.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
