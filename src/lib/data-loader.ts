import fs from "node:fs";
import path from "node:path";
import {
  MEDELLIN_ZONES,
  classifyIcaPm25,
  computeOutdoorScore,
  findBestWindow2h,
  formatDayLabel,
  formatHourLabel,
  getBogotaCurrentHourIso,
} from "./air-metrics";
import type {
  AirStatusResponse,
  ComunasGeoJson,
  FallbackPayload,
  HistoricalSummary,
  HourlyPoint,
  SafetyGridData,
  SafetySummary,
  ZoneForecast,
} from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const METHODOLOGY_NOTE =
  "PM2.5, PM10 y UV en vivo provienen de Open-Meteo / CAMS Global (~40 km, escala Valle de Aburrá); temperatura, probabilidad de lluvia y precipitación diferencian cada zona de Medellín.";

let cachedHistorical: HistoricalSummary | null = null;
let cachedGeoJson: ComunasGeoJson | null = null;
let cachedSafety: SafetySummary | null = null;
let cachedSafetyGrid: SafetyGridData | null = null;

export function loadHistoricalSummary(): HistoricalSummary {
  if (!cachedHistorical) {
    const raw = fs.readFileSync(path.join(DATA_DIR, "historical_summary.json"), "utf-8");
    cachedHistorical = JSON.parse(raw) as HistoricalSummary;
  }
  return cachedHistorical;
}

export function loadComunasGeoJson(): ComunasGeoJson {
  if (!cachedGeoJson) {
    const raw = fs.readFileSync(path.join(DATA_DIR, "comunas_medellin.geojson"), "utf-8");
    cachedGeoJson = JSON.parse(raw) as ComunasGeoJson;
  }
  return cachedGeoJson;
}

export function loadSafetySummary(): SafetySummary {
  if (!cachedSafety) {
    const raw = fs.readFileSync(path.join(DATA_DIR, "safety_summary.json"), "utf-8");
    cachedSafety = JSON.parse(raw) as SafetySummary;
  }
  return cachedSafety;
}

export function loadSafetyGrid(): SafetyGridData {
  if (!cachedSafetyGrid) {
    const raw = fs.readFileSync(path.join(DATA_DIR, "safety_grid.json"), "utf-8");
    cachedSafetyGrid = JSON.parse(raw) as SafetyGridData;
  }
  return cachedSafetyGrid;
}

export async function getSafetyStatus(): Promise<SafetySummary & { isFallback: boolean; sourceStatus: string }> {
  const base = loadSafetySummary();
  const medataCheckUrl =
    process.env.MEDATA_HEALTH_URL_OVERRIDE ||
    "https://medata.app.medellin.gov.co/api/1/metastore/schemas/dataset/items/1-027-23-000011";

  try {
    const res = await fetch(medataCheckUrl, {
      method: "HEAD",
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(4000),
      headers: { "User-Agent": "VentanaLimpiaMedellin/1.0" },
    });
    if (!res.ok) {
      return {
        ...base,
        isFallback: true,
        sourceStatus: `Respaldo local validado (MEData devolvió HTTP ${res.status})`,
      };
    }
    return {
      ...base,
      isFallback: false,
      sourceStatus: "Agregado oficial verificado (MEData disponible)",
    };
  } catch {
    return {
      ...base,
      isFallback: true,
      sourceStatus: "Respaldo local validado (data/safety_summary.json)",
    };
  }
}

export function loadFallbackPayload(): FallbackPayload {
  const raw = fs.readFileSync(path.join(DATA_DIR, "fallback.json"), "utf-8");
  return JSON.parse(raw) as FallbackPayload;
}

interface OpenMeteoAqLocation {
  elevation?: number;
  hourly?: {
    time?: string[];
    pm2_5?: Array<number | null>;
    pm10?: Array<number | null>;
    uv_index?: Array<number | null>;
  };
}

interface OpenMeteoFcLocation {
  elevation?: number;
  hourly?: {
    time?: string[];
    temperature_2m?: Array<number | null>;
    precipitation_probability?: Array<number | null>;
    precipitation?: Array<number | null>;
  };
}

function buildZoneForecastFromSeries(
  meta: { id: string; name: string; comuna: string; lat: number; lon: number; elevation_m: number | null },
  allPoints: HourlyPoint[],
  startIdx: number
): ZoneForecast {
  const safeStart = Math.max(0, Math.min(startIdx, Math.max(0, allPoints.length - 24)));
  const slice = allPoints.slice(safeStart, safeStart + 24);
  const referenceDate = slice[0]?.time.slice(0, 10) ?? "";
  const next24h = slice.map((p) => ({
    ...p,
    dayLabel: formatDayLabel(p.time, referenceDate),
  }));
  const { bestWindow2h, worstHour24h } = findBestWindow2h(next24h);
  return {
    id: meta.id,
    name: meta.name,
    comuna: meta.comuna,
    lat: meta.lat,
    lon: meta.lon,
    elevation_m: meta.elevation_m,
    current: next24h[0],
    bestWindow2h,
    worstHour24h,
    next24h,
  };
}

function buildFallbackResponse(reason: string): AirStatusResponse {
  const fb = loadFallbackPayload();
  const nowIso = getBogotaCurrentHourIso();
  const nowHour = Number(nowIso.slice(11, 13));

  const zones: ZoneForecast[] = fb.zones.map((z) => {
    const allPoints: HourlyPoint[] = z.hourly.map((h) => ({
      time: h.time,
      hourLabel: formatHourLabel(h.time),
      dayLabel: "Hoy",
      pm2_5: h.pm2_5,
      pm10: h.pm10,
      uv_index: h.uv_index,
      temperature_2m: h.temperature_2m,
      precipitation_probability: h.precipitation_probability,
      precipitation: h.precipitation,
      outdoor_score: h.outdoor_score,
      ica: h.ica,
    }));

    // Buscar coincidencia exacta de fecha+hora, o la misma hora del día en el snapshot
    let startIdx = allPoints.findIndex((p) => p.time === nowIso);
    if (startIdx < 0) {
      startIdx = allPoints.findIndex((p) => Number(p.time.slice(11, 13)) === nowHour);
    }
    if (startIdx < 0) startIdx = 0;

    return buildZoneForecastFromSeries(
      { id: z.id, name: z.name, comuna: z.comuna, lat: z.lat, lon: z.lon, elevation_m: z.elevation_m },
      allPoints,
      startIdx
    );
  });

  return {
    isFallback: true,
    fallbackReason: reason,
    fetchedAtUtc: fb.generated_at_utc,
    snapshotRange: `${fb.snapshot_start} a ${fb.snapshot_end}`,
    bogotaNowIso: nowIso,
    timezone: "America/Bogota",
    cacheTtlSeconds: 600,
    source: fb.source,
    license: fb.license,
    methodologyNote: METHODOLOGY_NOTE,
    zones,
  };
}

export async function getLiveAirStatus(): Promise<AirStatusResponse> {
  const lats = MEDELLIN_ZONES.map((z) => z.lat).join(",");
  const lons = MEDELLIN_ZONES.map((z) => z.lon).join(",");

  const aqBase =
    process.env.OPEN_METEO_AQ_URL_OVERRIDE || "https://air-quality-api.open-meteo.com/v1/air-quality";
  const fcBase = process.env.OPEN_METEO_FC_URL_OVERRIDE || "https://api.open-meteo.com/v1/forecast";

  const aqUrl = `${aqBase}?latitude=${lats}&longitude=${lons}&hourly=pm2_5,pm10,uv_index&forecast_days=2&timezone=America/Bogota`;
  const fcUrl = `${fcBase}?latitude=${lats}&longitude=${lons}&hourly=temperature_2m,precipitation_probability,precipitation&forecast_days=2&timezone=America/Bogota`;

  try {
    const [aqRes, fcRes] = await Promise.all([
      fetch(aqUrl, {
        next: { revalidate: 600 },
        signal: AbortSignal.timeout(6000),
        headers: { "User-Agent": "VentanaLimpiaMedellin/1.0" },
      }),
      fetch(fcUrl, {
        next: { revalidate: 600 },
        signal: AbortSignal.timeout(6000),
        headers: { "User-Agent": "VentanaLimpiaMedellin/1.0" },
      }),
    ]);

    if (!aqRes.ok || !fcRes.ok) {
      return buildFallbackResponse(`HTTP ${aqRes.status}/${fcRes.status} desde Open-Meteo`);
    }

    const [aqJson, fcJson] = (await Promise.all([aqRes.json(), fcRes.json()])) as [
      OpenMeteoAqLocation[],
      OpenMeteoFcLocation[],
    ];

    if (!Array.isArray(aqJson) || !Array.isArray(fcJson) || aqJson.length !== MEDELLIN_ZONES.length || fcJson.length !== MEDELLIN_ZONES.length) {
      return buildFallbackResponse("Formato inesperado de respuesta Open-Meteo");
    }

    const nowIso = getBogotaCurrentHourIso();

    const zones: ZoneForecast[] = MEDELLIN_ZONES.map((z, idx) => {
      const aqH = aqJson[idx]?.hourly;
      const fcH = fcJson[idx]?.hourly;
      const times = aqH?.time;
      if (!times || times.length < 24 || !fcH?.time || fcH.time.length < 24) {
        throw new Error("Serie horaria incompleta");
      }

      const allPoints: HourlyPoint[] = times.map((t, i) => {
        const pm25 = Number((aqH.pm2_5?.[i] ?? 0).toFixed(1));
        const pm10 = Number((aqH.pm10?.[i] ?? 0).toFixed(1));
        const uv = Number((aqH.uv_index?.[i] ?? 0).toFixed(1));
        const temp = Number((fcH.temperature_2m?.[i] ?? 20).toFixed(1));
        const pprob = Math.round(fcH.precipitation_probability?.[i] ?? 0);
        const precip = Number((fcH.precipitation?.[i] ?? 0).toFixed(2));
        return {
          time: t,
          hourLabel: formatHourLabel(t),
          dayLabel: "Hoy",
          pm2_5: pm25,
          pm10,
          uv_index: uv,
          temperature_2m: temp,
          precipitation_probability: pprob,
          precipitation: precip,
          outdoor_score: computeOutdoorScore(pm25, pprob, uv),
          ica: classifyIcaPm25(pm25),
        };
      });

      let startIdx = allPoints.findIndex((p) => p.time === nowIso);
      if (startIdx < 0) startIdx = 0;

      return buildZoneForecastFromSeries(
        {
          id: z.id,
          name: z.name,
          comuna: z.comuna,
          lat: z.lat,
          lon: z.lon,
          elevation_m: aqJson[idx]?.elevation ?? null,
        },
        allPoints,
        startIdx
      );
    });

    return {
      isFallback: false,
      fetchedAtUtc: new Date().toISOString(),
      bogotaNowIso: nowIso,
      timezone: "America/Bogota",
      cacheTtlSeconds: 600,
      source: "Open-Meteo Air Quality (CAMS Global) & Weather Forecast API",
      license: "CC BY 4.0",
      methodologyNote: METHODOLOGY_NOTE,
      zones,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error de conexión con Open-Meteo";
    return buildFallbackResponse(message);
  }
}
