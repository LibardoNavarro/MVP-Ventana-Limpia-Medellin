export type IcaColor = "green" | "yellow" | "orange" | "red" | "purple" | "maroon";

export interface IcaClassification {
  category: string;
  color: IcaColor;
  code: string;
}

export interface HourlyPoint {
  time: string;
  hourLabel: string;
  dayLabel: string;
  pm2_5: number;
  pm10: number;
  uv_index: number;
  temperature_2m: number;
  precipitation_probability: number;
  precipitation: number;
  outdoor_score: number;
  ica: IcaClassification;
}

export interface BestWindow {
  startTime: string;
  endTime: string;
  startLabel: string;
  endLabel: string;
  dayLabel: string;
  avgScore: number;
  avgPm25: number;
  maxPrecipProb: number;
  maxUv: number;
  avgTemp: number;
  pm25SavingsVsWorstPct: number;
}

export interface ZoneForecast {
  id: string;
  name: string;
  comuna: string;
  lat: number;
  lon: number;
  elevation_m: number | null;
  current: HourlyPoint;
  bestWindow2h: BestWindow;
  worstHour24h: HourlyPoint;
  next24h: HourlyPoint[];
}

export interface AirStatusResponse {
  isFallback: boolean;
  fallbackReason?: string;
  fetchedAtUtc: string;
  snapshotRange?: string;
  bogotaNowIso: string;
  timezone: string;
  cacheTtlSeconds: number;
  source: string;
  license: string;
  methodologyNote: string;
  zones: ZoneForecast[];
}

export interface FallbackRawZone {
  id: string;
  name: string;
  comuna: string;
  lat: number;
  lon: number;
  elevation_m: number | null;
  hourly: Array<{
    time: string;
    pm2_5: number;
    pm10: number;
    uv_index: number;
    temperature_2m: number;
    precipitation_probability: number;
    precipitation: number;
    outdoor_score: number;
    ica: IcaClassification;
  }>;
}

export interface FallbackPayload {
  generated_at_utc: string;
  snapshot_start: string;
  snapshot_end: string;
  timezone: string;
  source: string;
  license: string;
  zones: FallbackRawZone[];
}

export interface HistoricalHourly {
  hour: number;
  label: string;
  pm2_5_mean: number;
  pm2_5_median: number;
  pm10_mean: number;
  uv_mean: number;
  temp_mean: number;
  precip_prob_mean: number;
  precip_mean_mm: number;
  rain_hours_pct: number;
  outdoor_score: number;
  ica_colombia: string;
  who_2021: string;
}

export interface HistoricalZone {
  id: string;
  name: string;
  comuna: string;
  comuna_name: string;
  lat: number;
  lon: number;
  elevation_m: number | null;
  siata_station_code: number;
  siata_station_note: string;
  pm2_5_mean: number;
  pm10_mean: number;
  uv_peak_mean: number;
  temp_mean: number;
  precip_prob_mean: number;
  afternoon_precip_prob_mean: number;
  afternoon_precip_mean_mm: number;
  rain_hours_pct: number;
  outdoor_score_mean: number;
  ica_colombia: string;
  who_2021: string;
  who_exceedance_15_pct: number;
  hourly: Array<{
    hour: number;
    pm2_5_mean: number;
    precip_prob_mean: number;
    uv_mean: number;
    temp_mean: number;
    outdoor_score: number;
  }>;
}

export interface DayOfWeekStats {
  day_index: number;
  day_name: string;
  is_weekend: boolean;
  pm2_5_mean: number;
  precip_prob_mean: number;
  afternoon_precip_prob_mean: number;
  afternoon_precip_mean_mm: number;
  afternoon_rain_hours_pct: number;
  temp_mean: number;
  outdoor_score_mean: number;
}

export interface SiataStation {
  code: number;
  name: string;
  short_name: string;
  zone_label: string;
  lat: number;
  lon: number;
  valid_hours: number;
  pm2_5_mean: number;
  pm2_5_median: number;
  pm2_5_p95: number;
  weekday_mean: number;
  weekend_mean: number;
  ica_colombia: string;
  who_2021: string;
  who_exceedance_15_pct: number;
  hourly_pm2_5: Array<{
    hour: number;
    pm2_5_mean: number;
  }>;
}

export interface HistoricalSummary {
  metadata: {
    generated_at_utc: string;
    timezone: string;
    sources: Array<{
      name: string;
      url: string;
      license: string;
      cutoff: string;
      notes: string;
    }>;
    standards: {
      ica_colombia_pm25: string;
      who_2021_pm25: string;
    };
  };
  profiling: {
    open_meteo_90d: Record<
      string,
      {
        total: number;
        nulls: number;
        null_pct: number;
        valid: number;
        min: number;
        median: number;
        mean: number;
        p95: number;
        max: number;
        outliers_above_iqr: number;
        outliers_pct: number;
      }
    >;
    siata_medellin: {
      total_medellin_records: number;
      sentinel_minus_9999: number;
      rejected_quality_gt_2_5: number;
      valid_records: number;
      valid_pct: number;
      pm2_5_valid: {
        min: number;
        median: number;
        mean: number;
        p95: number;
        p99: number;
        max: number;
      };
    };
  };
  findings: {
    open_meteo_90d: {
      window_start: string;
      window_end: string;
      hours_per_zone: number;
      total_zone_hours: number;
      aq_spatially_uniform_cams_40km: boolean;
      worst_morning_hour: HistoricalHourly;
      best_afternoon_hour: HistoricalHourly;
      morning_to_afternoon_pm25_reduction_pct: number;
      worst_overall_hour: HistoricalHourly;
      best_overall_hour: HistoricalHourly;
      peak_to_trough_pm25_reduction_pct: number;
      best_outdoor_hour: HistoricalHourly;
      worst_outdoor_hour: HistoricalHourly;
      rainiest_afternoon_day: DayOfWeekStats;
      driest_afternoon_day: DayOfWeekStats;
      rainiest_afternoon_zone: {
        id: string;
        name: string;
        afternoon_precip_prob_mean: number;
        afternoon_precip_mean_mm: number;
      };
      driest_afternoon_zone: {
        id: string;
        name: string;
        afternoon_precip_prob_mean: number;
        afternoon_precip_mean_mm: number;
      };
    };
    siata_medellin_stations: {
      window_start: string;
      window_end: string;
      stations_count: number;
      worst_morning_hour: { hour: number; label: string; pm2_5_mean: number; ica_colombia: string };
      best_afternoon_hour: { hour: number; label: string; pm2_5_mean: number; ica_colombia: string };
      morning_to_afternoon_pm25_reduction_pct: number;
      most_polluted_station: {
        code: number;
        short_name: string;
        pm2_5_mean: number;
        who_exceedance_15_pct: number;
      };
      cleanest_station: {
        code: number;
        short_name: string;
        pm2_5_mean: number;
        who_exceedance_15_pct: number;
      };
      cleanest_vs_most_polluted_reduction_pct: number;
      weekday_pm25_mean: number;
      weekend_pm25_mean: number;
    };
  };
  hourly_90d: HistoricalHourly[];
  zones_90d: HistoricalZone[];
  day_of_week_90d: DayOfWeekStats[];
  weekday_vs_weekend_90d: {
    weekday: {
      label: string;
      pm2_5_mean: number;
      precip_prob_mean: number;
      outdoor_score_mean: number;
      ica_colombia: string;
    };
    weekend: {
      label: string;
      pm2_5_mean: number;
      precip_prob_mean: number;
      outdoor_score_mean: number;
      ica_colombia: string;
    };
  };
  siata_medellin: {
    hourly_pm2_5: Array<{ hour: number; label: string; pm2_5_mean: number; ica_colombia: string }>;
    stations: SiataStation[];
  };
}

export interface ComunaFeature {
  type: "Feature";
  properties: {
    comuna: string;
    nombre: string;
  };
  geometry:
    | { type: "Polygon"; coordinates: number[][][] }
    | { type: "MultiPolygon"; coordinates: number[][][][] };
}

export interface ComunasGeoJson {
  type: "FeatureCollection";
  metadata: {
    source: string;
    simplification_epsilon_deg: number;
    feature_count: number;
  };
  features: ComunaFeature[];
}

export type FranjaId = "madrugada" | "manana" | "tarde" | "noche";
export type RiskLevel = "Bajo" | "Medio" | "Alto";

export interface SuppressedCount {
  count: number | null;
  display: string;
  suppressed: boolean;
}

export interface SafetyFranjaMetrics {
  franja_id: FranjaId;
  label: string;
  hours_label: string;
  hurto_caminata: SuppressedCount & {
    share_of_zone_pct: number;
    percentile_6zones: number;
    percentile_city_16c: number;
    level: RiskLevel;
  };
  hurto_total_comuna: SuppressedCount;
  vial_peaton: SuppressedCount & {
    share_of_zone_pct: number;
    percentile_6zones: number;
    percentile_city_16c: number;
    level: RiskLevel;
  };
  combined_risk: {
    index_0_100: number;
    percentile_6zones: number;
    level: RiskLevel;
  };
  top_modalidades: Array<{
    modalidad: string;
    count: number;
  }>;
}

export interface SafetyZoneSummary {
  id: string;
  name: string;
  comuna: string;
  totals_24m: {
    hurto_caminata: SuppressedCount;
    vial_peaton: SuppressedCount;
  };
  safest_franja: {
    franja_id: FranjaId;
    label: string;
    hours_label: string;
    level: RiskLevel;
    index_0_100: number;
  };
  riskiest_franja: {
    franja_id: FranjaId;
    label: string;
    hours_label: string;
    level: RiskLevel;
    index_0_100: number;
  };
  franjas: SafetyFranjaMetrics[];
  hourly: Array<{
    hour: number;
    label: string;
    franja_id: FranjaId;
    hurto_caminata: SuppressedCount;
    vial_peaton: SuppressedCount;
  }>;
}

export interface SafetySummary {
  metadata: {
    generated_at_utc: string;
    is_realtime_alert: boolean;
    disclaimer: string;
    privacy_compliance: {
      law: string;
      aggregation_level: string;
      suppression_rule: string;
      dropped_sensitive_columns: Record<string, string[]>;
      suppressed_cells_audit: Record<string, number>;
    };
    methodology: {
      benchmark_universe: string;
      risk_formula: string;
      mvp_24cells_terciles_24m: {
        hurto_p33: number;
        hurto_p67: number;
        vial_p33: number;
        vial_p67: number;
      };
      city_64cells_terciles_24m: {
        hurto_p33: number;
        hurto_p67: number;
        vial_p33: number;
        vial_p67: number;
      };
    };
    sources: Array<{
      id: string;
      name: string;
      dataset_id: string;
      url: string;
      license: string;
      raw_range: string;
      analysis_window: string;
      cutoff_date: string;
    }>;
  };
  city_franjas: Array<{
    franja_id: FranjaId;
    label: string;
    hours_label: string;
    hurto_caminata_count: number;
    hurto_caminata_share_pct: number;
    vial_peaton_count: number;
    vial_peaton_share_pct: number;
  }>;
  findings: {
    peak_hurto_hour: { hour: number; label: string; count_24m: number };
    lowest_hurto_hour: { hour: number; label: string; count_24m: number };
    peak_vial_hour: { hour: number; label: string; count_24m: number };
    air_vs_safety_collision: {
      siata_cleanest_hour: string;
      open_meteo_best_combined_hour: string;
      open_meteo_cleanest_pm25_hour: string;
      hurto_at_09h: number;
      hurto_at_13h: number;
      hurto_at_17h: number;
      hurto_17h_vs_09h_diff_pct: number;
      vial_at_09h: number;
      vial_at_17h: number;
      vial_17h_vs_09h_diff_pct: number;
      summary: string;
    };
  };
  zones: SafetyZoneSummary[];
}

export interface BalancedBestWindow extends BestWindow {
  balancedScore: number;
  franjaId: FranjaId;
  franjaLabel: string;
  safetyLevel: RiskLevel;
  safetyIndex: number;
}

export interface SafetyGridCell {
  lat: number;
  lon: number;
  c: string;
  n: number;
  l: RiskLevel;
  m: string;
}

export interface SafetyGridComunaMeta {
  code: string;
  name: string;
  lat: number;
  lon: number;
  total_hurto_24m: number | null;
  total_vial_24m: number | null;
  franjas: Record<
    FranjaId,
    {
      count: number | null;
      suppressed: boolean;
      share_pct: number;
      level: RiskLevel;
      top_modalidad: string;
      vial_count: number | null;
      vial_suppressed: boolean;
      vial_share_pct: number;
      vial_level: RiskLevel;
    }
  >;
}

export interface SafetyGridData {
  metadata: {
    generated_at_utc: string;
    source: string;
    license: string;
    analysis_window: string;
    cutoff_date: string;
    grid_step_deg: number;
    grid_approx_meters: number;
    thresholds: {
      p50_medio_min: number;
      p85_alto_min: number;
    };
    privacy_rule: string;
    suppressed_cells_1_to_4: number;
    published_cells_total: number;
  };
  comunas: SafetyGridComunaMeta[];
  cells: Record<FranjaId, SafetyGridCell[]>;
}
