import type {
  BalancedBestWindow,
  BestWindow,
  FranjaId,
  HourlyPoint,
  IcaClassification,
  SafetyFranjaMetrics,
  SafetyZoneSummary,
} from "./types";

export const MEDELLIN_ZONES = [
  { id: "aranjuez", name: "Aranjuez / Norte", comuna: "04", lat: 6.2818, lon: -75.5628 },
  { id: "centro", name: "Centro / La Candelaria", comuna: "10", lat: 6.2518, lon: -75.5636 },
  { id: "robledo", name: "Robledo / Fac. de Minas", comuna: "07", lat: 6.2736, lon: -75.5917 },
  { id: "laureles", name: "Laureles / Estadio", comuna: "11", lat: 6.245, lon: -75.595 },
  { id: "belen", name: "Belén", comuna: "16", lat: 6.2294, lon: -75.5978 },
  { id: "poblado", name: "El Poblado", comuna: "14", lat: 6.2088, lon: -75.568 },
] as const;

export function classifyIcaPm25(pm25: number): IcaClassification {
  if (pm25 <= 12) return { category: "Buena", color: "green", code: "buena" };
  if (pm25 <= 37) return { category: "Aceptable", color: "yellow", code: "aceptable" };
  if (pm25 <= 55) return { category: "Dañina a grupos sensibles", color: "orange", code: "sensibles" };
  if (pm25 <= 150) return { category: "Dañina a la salud", color: "red", code: "danina" };
  if (pm25 <= 250) return { category: "Muy dañina", color: "purple", code: "muy_danina" };
  return { category: "Peligrosa", color: "maroon", code: "peligrosa" };
}

export function classifyWhoPm25(pm25: number): string {
  if (pm25 <= 5) return "Cumple guía anual OMS (≤5 µg/m³)";
  if (pm25 <= 15) return "Cumple guía 24 h OMS (≤15 µg/m³)";
  return "Supera guía 24 h OMS (>15 µg/m³)";
}

export function classifyUv(uv: number): { label: string; advice: string; tone: "low" | "moderate" | "high" | "extreme" } {
  if (uv < 3) return { label: "Bajo", advice: "Sin riesgo solar relevante", tone: "low" };
  if (uv < 6) return { label: "Moderado", advice: "Usa bloqueador si entrenas >30 min", tone: "moderate" };
  if (uv < 8) return { label: "Alto", advice: "Bloqueador FPS 50+, gorra y gafas", tone: "high" };
  if (uv < 11) return { label: "Muy alto", advice: "Busca sombra y evita sol directo prolongado", tone: "extreme" };
  return { label: "Extremo", advice: "Evita exposición solar directa; protección máxima", tone: "extreme" };
}

export function computeOutdoorScore(pm25: number, precipProb: number, uv: number): number {
  const pmPen = Math.min(50, (Math.max(0, pm25) / 37) * 50);
  const rainPen = Math.min(30, (Math.max(0, precipProb) / 100) * 30);
  const uvPen = uv <= 6 ? 0 : Math.min(20, ((uv - 6) / 5) * 20);
  return Math.max(0, Math.min(100, Math.round(100 - pmPen - rainPen - uvPen)));
}

export interface TrafficLightStatus {
  level: "green" | "amber" | "red";
  headline: string;
  badge: string;
  summary: string;
  alerts: string[];
}

export function evaluateTrafficLight(point: HourlyPoint): TrafficLightStatus {
  const alerts: string[] = [];
  if (point.pm2_5 > 37) alerts.push(`PM2.5 alto (${point.pm2_5} µg/m³, ${point.ica.category})`);
  else if (point.pm2_5 > 15) alerts.push(`PM2.5 supera guía 24 h OMS (${point.pm2_5} µg/m³)`);

  if (point.precipitation_probability >= 65) alerts.push(`Alta probabilidad de lluvia (${point.precipitation_probability}%)`);
  else if (point.precipitation_probability >= 40) alerts.push(`Lluvia probable (${point.precipitation_probability}%)`);

  if (point.uv_index >= 8) alerts.push(`Radiación UV muy alta (${point.uv_index})`);
  else if (point.uv_index >= 6) alerts.push(`Radiación UV alta (${point.uv_index})`);

  if (point.outdoor_score >= 76 && point.pm2_5 <= 15 && point.precipitation_probability < 50 && point.uv_index < 8) {
    return {
      level: "green",
      headline: "Ventana limpia activa",
      badge: "Verde · Ideal para salir",
      summary: "Buena combinación de aire limpio, baja lluvia y radiación manejable para caminar o entrenar.",
      alerts,
    };
  }

  if (point.outdoor_score >= 58 && point.pm2_5 <= 37) {
    return {
      level: "amber",
      headline: "Sal con precaución",
      badge: "Amarillo · Condición intermedia",
      summary:
        alerts.length > 0
          ? `Puedes salir, pero considera: ${alerts.join(" · ")}.`
          : "Condiciones moderadas; revisa la mejor ventana de las próximas 24 h abajo.",
      alerts,
    };
  }

  return {
    level: "red",
    headline: "Mejor esperar otra ventana",
    badge: "Rojo · Condición desfavorable",
    summary:
      alerts.length > 0
        ? `Se acumulan factores adversos: ${alerts.join(" · ")}. Conviene mover la salida a la ventana sugerida.`
        : "Conviene reprogramar ejercicio intenso hacia una franja con mejor puntaje.",
    alerts,
  };
}

export function formatHourLabel(isoTime: string): string {
  const hh = isoTime.slice(11, 13);
  return `${hh}:00`;
}

export function formatDayLabel(isoTime: string, referenceDate: string): string {
  const datePart = isoTime.slice(0, 10);
  if (datePart === referenceDate) return "Hoy";
  return "Mañana";
}

export function getBogotaCurrentHourIso(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const hour = map.hour === "24" ? "00" : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hour}:00`;
}

export function findBestWindow2h(next24h: HourlyPoint[]): { bestWindow2h: BestWindow; worstHour24h: HourlyPoint } {
  const worstHour24h = next24h.reduce((worst, cur) => (cur.pm2_5 > worst.pm2_5 ? cur : worst), next24h[0]);

  // Preferimos franjas activas (05:00 a 21:00) para salir a caminar/ejercitarse
  const activePairs: Array<{ a: HourlyPoint; b: HourlyPoint; avgScore: number }> = [];
  const allPairs: Array<{ a: HourlyPoint; b: HourlyPoint; avgScore: number }> = [];

  for (let i = 0; i < next24h.length - 1; i++) {
    const a = next24h[i];
    const b = next24h[i + 1];
    const avgScore = (a.outdoor_score + b.outdoor_score) / 2;
    allPairs.push({ a, b, avgScore });
    const hA = Number(a.time.slice(11, 13));
    if (hA >= 5 && hA <= 20) {
      activePairs.push({ a, b, avgScore });
    }
  }

  const pool = activePairs.length > 0 ? activePairs : allPairs;
  const best = pool.reduce((acc, cur) => (cur.avgScore > acc.avgScore ? cur : acc), pool[0]);

  const avgPm25 = Number(((best.a.pm2_5 + best.b.pm2_5) / 2).toFixed(1));
  const avgTemp = Number(((best.a.temperature_2m + best.b.temperature_2m) / 2).toFixed(1));
  const maxPrecipProb = Math.max(best.a.precipitation_probability, best.b.precipitation_probability);
  const maxUv = Number(Math.max(best.a.uv_index, best.b.uv_index).toFixed(1));
  const endHourNum = (Number(best.b.time.slice(11, 13)) + 1) % 24;
  const endLabel = `${String(endHourNum).padStart(2, "0")}:00`;
  const savings =
    worstHour24h.pm2_5 > 0
      ? Number((((worstHour24h.pm2_5 - avgPm25) / worstHour24h.pm2_5) * 100).toFixed(1))
      : 0;

  return {
    worstHour24h,
    bestWindow2h: {
      startTime: best.a.time,
      endTime: best.b.time,
      startLabel: best.a.hourLabel,
      endLabel,
      dayLabel: best.a.dayLabel,
      avgScore: Math.round(best.avgScore),
      avgPm25,
      maxPrecipProb,
      maxUv,
      avgTemp,
      pm25SavingsVsWorstPct: Math.max(0, savings),
    },
  };
}

export function computeExposureChange(fromPm25: number, toPm25: number): {
  deltaPm25: number;
  reductionPct: number;
} {
  const deltaPm25 = Number((fromPm25 - toPm25).toFixed(2));
  const reductionPct = fromPm25 > 0 ? Number((((fromPm25 - toPm25) / fromPm25) * 100).toFixed(1)) : 0;
  return { deltaPm25, reductionPct };
}

export function hourToFranjaId(hour: number): FranjaId {
  if (hour >= 0 && hour <= 5) return "madrugada";
  if (hour >= 6 && hour <= 11) return "manana";
  if (hour >= 12 && hour <= 17) return "tarde";
  return "noche";
}

export function getSafetyFranjaForHour(zoneSafety: SafetyZoneSummary, hour: number): SafetyFranjaMetrics {
  const fid = hourToFranjaId(hour);
  return zoneSafety.franjas.find((f) => f.franja_id === fid) ?? zoneSafety.franjas[0];
}

/**
 * Encuentra la mejor ventana continua de 2 horas equilibrando:
 * 72% Ventana Score (PM2.5 + lluvia + UV) + 28% Seguridad peatonal relativa (100 - índice de riesgo relativo).
 */
export function findBestBalancedWindow2h(
  next24h: HourlyPoint[],
  zoneSafety: SafetyZoneSummary
): BalancedBestWindow {
  const worstHour24h = next24h.reduce((worst, cur) => (cur.pm2_5 > worst.pm2_5 ? cur : worst), next24h[0]);

  const evaluatePair = (a: HourlyPoint, b: HourlyPoint) => {
    const hA = Number(a.time.slice(11, 13));
    const hB = Number(b.time.slice(11, 13));
    const fA = getSafetyFranjaForHour(zoneSafety, hA);
    const fB = getSafetyFranjaForHour(zoneSafety, hB);
    const avgOutdoor = (a.outdoor_score + b.outdoor_score) / 2;
    const avgRiskIdx = (fA.combined_risk.index_0_100 + fB.combined_risk.index_0_100) / 2;
    const balancedScore = Math.round(avgOutdoor * 0.72 + (100 - avgRiskIdx) * 0.28);
    // Tomamos la franja de mayor riesgo entre las dos horas para ser conservadores con el peatón
    const primaryFranja = fA.combined_risk.index_0_100 >= fB.combined_risk.index_0_100 ? fA : fB;
    return { a, b, avgOutdoor, avgRiskIdx, balancedScore, primaryFranja };
  };

  const activePairs = [];
  const allPairs = [];

  for (let i = 0; i < next24h.length - 1; i++) {
    const item = evaluatePair(next24h[i], next24h[i + 1]);
    allPairs.push(item);
    const hA = Number(next24h[i].time.slice(11, 13));
    if (hA >= 5 && hA <= 20) {
      activePairs.push(item);
    }
  }

  const pool = activePairs.length > 0 ? activePairs : allPairs;
  const best = pool.reduce((acc, cur) => (cur.balancedScore > acc.balancedScore ? cur : acc), pool[0]);

  const avgPm25 = Number(((best.a.pm2_5 + best.b.pm2_5) / 2).toFixed(1));
  const avgTemp = Number(((best.a.temperature_2m + best.b.temperature_2m) / 2).toFixed(1));
  const maxPrecipProb = Math.max(best.a.precipitation_probability, best.b.precipitation_probability);
  const maxUv = Number(Math.max(best.a.uv_index, best.b.uv_index).toFixed(1));
  const endHourNum = (Number(best.b.time.slice(11, 13)) + 1) % 24;
  const endLabel = `${String(endHourNum).padStart(2, "0")}:00`;
  const savings =
    worstHour24h.pm2_5 > 0
      ? Number((((worstHour24h.pm2_5 - avgPm25) / worstHour24h.pm2_5) * 100).toFixed(1))
      : 0;

  return {
    startTime: best.a.time,
    endTime: best.b.time,
    startLabel: best.a.hourLabel,
    endLabel,
    dayLabel: best.a.dayLabel,
    avgScore: Math.round(best.avgOutdoor),
    balancedScore: best.balancedScore,
    avgPm25,
    maxPrecipProb,
    maxUv,
    avgTemp,
    pm25SavingsVsWorstPct: Math.max(0, savings),
    franjaId: best.primaryFranja.franja_id,
    franjaLabel: best.primaryFranja.label,
    safetyLevel: best.primaryFranja.combined_risk.level,
    safetyIndex: Number(best.avgRiskIdx.toFixed(1)),
  };
}
