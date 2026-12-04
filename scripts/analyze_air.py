#!/usr/bin/env python3
"""
Ventana Limpia Medellín — Script reproducible de descarga, perfilamiento y análisis.

Fuentes públicas (sin API key):
1. Open-Meteo Air Quality API (CAMS Global, CC BY 4.0) — últimos 90 días horarios + pronóstico 48 h.
2. Open-Meteo Weather Forecast API (CC BY 4.0) — últimos 90 días horarios + pronóstico 48 h.
3. SIATA (AMVA) Datos_SIATA_Aire_pm25.json — serie histórica oficial validada de estaciones en Medellín
   (2023-07-31 a 2024-07-31) para contraste intraurbano real de PM2.5.
4. Capa geográfica Limite_Comuna_Corregimiento (DAP/GeoMedellín vía ArcGIS FeatureServer público).

Genera:
- data/historical_summary.json
- data/fallback.json
- data/comunas_medellin.geojson

Uso:
  python3 scripts/analyze_air.py
  python3 scripts/analyze_air.py --cache-dir /tmp/ventana_cache
"""

from __future__ import annotations

import argparse
import json
import math
import statistics
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# 6 zonas representativas de Medellín (coordenadas urbanas reales)
ZONES: list[dict[str, Any]] = [
    {
        "id": "aranjuez",
        "name": "Aranjuez / Norte",
        "comuna": "04",
        "comuna_name": "ARANJUEZ",
        "lat": 6.2818,
        "lon": -75.5628,
        "siata_station_code": 86,
        "siata_station_note": "Estación SIATA directa en la comuna (I.E. Ciro Mendía)",
    },
    {
        "id": "centro",
        "name": "Centro / La Candelaria",
        "comuna": "10",
        "comuna_name": "LA CANDELARIA",
        "lat": 6.2518,
        "lon": -75.5636,
        "siata_station_code": 12,
        "siata_station_note": "Estación SIATA directa en la comuna (Tráfico Centro)",
    },
    {
        "id": "robledo",
        "name": "Robledo / Fac. de Minas",
        "comuna": "07",
        "comuna_name": "ROBLEDO",
        "lat": 6.2736,
        "lon": -75.5917,
        "siata_station_code": 85,
        "siata_station_note": "Estación SIATA más cercana en ladera noroccidental (San Cristóbal, 5.0 km)",
    },
    {
        "id": "laureles",
        "name": "Laureles / Estadio",
        "comuna": "11",
        "comuna_name": "LAURELES",
        "lat": 6.2450,
        "lon": -75.5950,
        "siata_station_code": 83,
        "siata_station_note": "Estación SIATA más cercana en zona centro-occidental (Belén, 1.9 km)",
    },
    {
        "id": "belen",
        "name": "Belén",
        "comuna": "16",
        "comuna_name": "BELEN",
        "lat": 6.2294,
        "lon": -75.5978,
        "siata_station_code": 83,
        "siata_station_note": "Estación SIATA directa en la comuna (I.E. Pedro Justo Berrío)",
    },
    {
        "id": "poblado",
        "name": "El Poblado",
        "comuna": "14",
        "comuna_name": "EL POBLADO",
        "lat": 6.2088,
        "lon": -75.5680,
        "siata_station_code": 84,
        "siata_station_note": "Estación SIATA directa en la comuna (I.E. INEM Santa Catalina)",
    },
]

# Estaciones oficiales activas de SIATA dentro del Distrito de Medellín
MEDELLIN_SIATA_STATIONS: dict[int, dict[str, str]] = {
    12: {"short_name": "Tráfico Centro", "zone_label": "Centro / La Candelaria"},
    79: {"short_name": "Altavista", "zone_label": "Altavista (Suroccidente)"},
    83: {"short_name": "Belén", "zone_label": "Belén"},
    86: {"short_name": "Aranjuez", "zone_label": "Aranjuez / Norte"},
    84: {"short_name": "El Poblado (INEM)", "zone_label": "El Poblado"},
    85: {"short_name": "San Cristóbal", "zone_label": "San Cristóbal (Noroccidente)"},
    80: {"short_name": "Villahermosa (EPM)", "zone_label": "Villahermosa (Centroriente)"},
}

DAYS_ES = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]

OPEN_METEO_AQ_URL = (
    "https://air-quality-api.open-meteo.com/v1/air-quality"
    f"?latitude={','.join(str(z['lat']) for z in ZONES)}"
    f"&longitude={','.join(str(z['lon']) for z in ZONES)}"
    "&hourly=pm2_5,pm10,uv_index&past_days=90&forecast_days=2&timezone=America/Bogota"
)

OPEN_METEO_FC_URL = (
    "https://api.open-meteo.com/v1/forecast"
    f"?latitude={','.join(str(z['lat']) for z in ZONES)}"
    f"&longitude={','.join(str(z['lon']) for z in ZONES)}"
    "&hourly=temperature_2m,precipitation_probability,precipitation"
    "&past_days=90&forecast_days=2&timezone=America/Bogota"
)

SIATA_PM25_URL = "https://siata.gov.co/EntregaData1/Datos_SIATA_Aire_pm25.json"

COMUNAS_GEOJSON_URL = (
    "https://services1.arcgis.com/Qrk4Z5vQ94JXkdYM/arcgis/rest/services/"
    "Limite_Comuna_Corregimiento/FeatureServer/0/query"
    "?where=1%3D1&outFields=COMUNA,NOMBRE&outSR=4326&f=geojson"
)


def fetch_json(url: str, cache_path: Path | None = None, timeout: int = 30) -> Any:
    if cache_path and cache_path.exists():
        with cache_path.open("r", encoding="utf-8") as f:
            return json.load(f)
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "VentanaLimpiaMedellin/1.0 (Academic Open Data MVP)"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8")
    data = json.loads(raw)
    if cache_path:
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        cache_path.write_text(raw, encoding="utf-8")
    return data


def classify_ica_pm25(pm25: float) -> dict[str, str]:
    """Clasificación oficial ICA Colombia para PM2.5 (Resolución 2254 de 2017 MADS)."""
    if pm25 <= 12.0:
        return {"category": "Buena", "color": "green", "code": "buena"}
    if pm25 <= 37.0:
        return {"category": "Aceptable", "color": "yellow", "code": "aceptable"}
    if pm25 <= 55.0:
        return {"category": "Dañina a grupos sensibles", "color": "orange", "code": "sensibles"}
    if pm25 <= 150.0:
        return {"category": "Dañina a la salud", "color": "red", "code": "danina"}
    if pm25 <= 250.0:
        return {"category": "Muy dañina", "color": "purple", "code": "muy_danina"}
    return {"category": "Peligrosa", "color": "maroon", "code": "peligrosa"}


def classify_who_pm25(pm25: float) -> str:
    """Guía Mundial de Calidad del Aire OMS 2021 (anual <= 5, 24 h <= 15 µg/m³)."""
    if pm25 <= 5.0:
        return "Cumple guía anual OMS (≤5 µg/m³)"
    if pm25 <= 15.0:
        return "Cumple guía 24 h OMS (≤15 µg/m³)"
    return "Supera guía 24 h OMS (>15 µg/m³)"


def compute_outdoor_score(pm25: float, precip_prob: float, uv: float) -> int:
    """
    Índice compuesto 'Ventana Limpia' (0–100) para salir al aire libre:
    - Penaliza PM2.5 (hasta 50 pts; 0 en 0 µg/m³, 50 en >=37 µg/m³)
    - Penaliza probabilidad de lluvia (hasta 30 pts)
    - Penaliza radiación UV extrema > 6 (hasta 20 pts; 0 si UV <= 6, 20 si UV >= 11)
    """
    pm_pen = min(50.0, (max(0.0, pm25) / 37.0) * 50.0)
    rain_pen = min(30.0, (max(0.0, precip_prob) / 100.0) * 30.0)
    uv_pen = 0.0 if uv <= 6.0 else min(20.0, ((uv - 6.0) / 5.0) * 20.0)
    return max(0, min(100, round(100.0 - pm_pen - rain_pen - uv_pen)))


def percentile(sorted_vals: list[float], p: float) -> float:
    if not sorted_vals:
        return 0.0
    k = (len(sorted_vals) - 1) * p
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return sorted_vals[int(k)]
    return sorted_vals[f] + (sorted_vals[c] - sorted_vals[f]) * (k - f)


def profile_series(values: list[float | None]) -> dict[str, Any]:
    total = len(values)
    nulls = sum(1 for v in values if v is None)
    clean = sorted(float(v) for v in values if v is not None)
    if not clean:
        return {"total": total, "nulls": nulls, "valid": 0}
    q1 = percentile(clean, 0.25)
    q3 = percentile(clean, 0.75)
    iqr = q3 - q1
    upper_fence = q3 + 1.5 * iqr
    outliers = sum(1 for v in clean if v > upper_fence)
    return {
        "total": total,
        "nulls": nulls,
        "null_pct": round((nulls / total) * 100, 2),
        "valid": len(clean),
        "min": round(clean[0], 2),
        "p05": round(percentile(clean, 0.05), 2),
        "median": round(statistics.median(clean), 2),
        "mean": round(statistics.mean(clean), 2),
        "p95": round(percentile(clean, 0.95), 2),
        "p99": round(percentile(clean, 0.99), 2),
        "max": round(clean[-1], 2),
        "iqr_upper_fence": round(upper_fence, 2),
        "outliers_above_iqr": outliers,
        "outliers_pct": round((outliers / len(clean)) * 100, 2),
    }


def _perp_distance(pt: list[float], start: list[float], end: list[float]) -> float:
    if start == end:
        return math.hypot(pt[0] - start[0], pt[1] - start[1])
    num = abs(
        (end[1] - start[1]) * pt[0]
        - (end[0] - start[0]) * pt[1]
        + end[0] * start[1]
        - end[1] * start[0]
    )
    den = math.hypot(end[1] - start[1], end[0] - start[0])
    return num / den if den else 0.0


def simplify_ring(coords: list[list[float]], epsilon: float = 0.0007) -> list[list[float]]:
    """Algoritmo Ramer-Douglas-Peucker para aligerar polígonos GeoJSON."""
    if len(coords) <= 4:
        return [[round(c[0], 4), round(c[1], 4)] for c in coords]

    def rdp(pts: list[list[float]]) -> list[list[float]]:
        if len(pts) <= 2:
            return pts
        max_d = 0.0
        idx = 0
        for i in range(1, len(pts) - 1):
            d = _perp_distance(pts[i], pts[0], pts[-1])
            if d > max_d:
                max_d = d
                idx = i
        if max_d > epsilon:
            left = rdp(pts[: idx + 1])
            right = rdp(pts[idx:])
            return left[:-1] + right
        return [pts[0], pts[-1]]

    simplified = rdp(coords[:-1])
    if len(simplified) < 3:
        simplified = coords[:-1]
    rounded = [[round(c[0], 4), round(c[1], 4)] for c in simplified]
    if rounded[0] != rounded[-1]:
        rounded.append(rounded[0])
    return rounded


def simplify_geojson(raw_gj: dict[str, Any]) -> dict[str, Any]:
    features = []
    for feat in raw_gj.get("features", []):
        props = feat.get("properties", {})
        geom = feat.get("geometry", {})
        gtype = geom.get("type")
        if gtype == "Polygon":
            new_coords = [simplify_ring(ring) for ring in geom.get("coordinates", [])]
        elif gtype == "MultiPolygon":
            new_coords = [
                [simplify_ring(ring) for ring in poly]
                for poly in geom.get("coordinates", [])
            ]
        else:
            continue
        features.append(
            {
                "type": "Feature",
                "properties": {
                    "comuna": str(props.get("COMUNA", "")).zfill(2),
                    "nombre": str(props.get("NOMBRE", "")).strip(),
                },
                "geometry": {"type": gtype, "coordinates": new_coords},
            }
        )
    return {
        "type": "FeatureCollection",
        "metadata": {
            "source": "Limite_Comuna_Corregimiento (DAP/GeoMedellín vía ArcGIS FeatureServer público)",
            "simplification_epsilon_deg": 0.0007,
            "feature_count": len(features),
        },
        "features": features,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Análisis reproducible Ventana Limpia Medellín")
    parser.add_argument(
        "--cache-dir",
        type=Path,
        default=None,
        help="Directorio opcional de caché de respuestas crudas para evitar re-descargar.",
    )
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    data_dir = repo_root / "data"
    data_dir.mkdir(parents=True, exist_ok=True)

    cache = args.cache_dir
    print("1/4 Descargando Open-Meteo Air Quality (90 días + pronóstico 48 h)...")
    aq_raw = fetch_json(OPEN_METEO_AQ_URL, cache / "om_aq.json" if cache else None)
    print("2/4 Descargando Open-Meteo Weather Forecast (90 días + pronóstico 48 h)...")
    fc_raw = fetch_json(OPEN_METEO_FC_URL, cache / "om_fc.json" if cache else None)
    print("3/4 Descargando serie oficial SIATA PM2.5 (estaciones Valle de Aburrá)...")
    siata_raw = fetch_json(SIATA_PM25_URL, cache / "siata.json" if cache else None, timeout=60)
    print("4/4 Descargando y simplificando polígonos de comunas de Medellín...")
    comunas_raw = fetch_json(COMUNAS_GEOJSON_URL, cache / "comunas.geojson" if cache else None, timeout=45)

    # Fecha de corte local (America/Bogota = UTC-5)
    now_utc = datetime.now(timezone.utc)
    # Determinar corte histórico estricto: hasta la última hora completada de hoy (hoy 23:00 excluido del histórico pasado; usamos <= hora actual local)
    now_bogota_str = datetime.now().strftime("%Y-%m-%dT%H:00")

    # ------------------------------------------------------------------
    # ANÁLISIS OPEN-METEO (90 DÍAS HISTÓRICOS ESTRICTOS: time <= now_bogota_str)
    # ------------------------------------------------------------------
    all_pm25: list[float | None] = []
    all_pm10: list[float | None] = []
    all_uv: list[float | None] = []
    all_temp: list[float | None] = []
    all_pprob: list[float | None] = []
    all_precip: list[float | None] = []

    hourly_city = {h: defaultdict(list) for h in range(24)}
    hourly_by_zone: dict[str, dict[int, dict[str, list[float]]]] = {
        z["id"]: {h: defaultdict(list) for h in range(24)} for z in ZONES
    }
    zone_agg: dict[str, dict[str, list[float]]] = {z["id"]: defaultdict(list) for z in ZONES}
    dow_agg: dict[int, dict[str, list[float]]] = {d: defaultdict(list) for d in range(7)}
    day_type_agg: dict[str, dict[str, list[float]]] = {
        "weekday": defaultdict(list),
        "weekend": defaultdict(list),
    }

    hist_start = None
    hist_end = None
    hist_hours_per_zone = 0

    for idx, z in enumerate(ZONES):
        aq_h = aq_raw[idx]["hourly"]
        fc_h = fc_raw[idx]["hourly"]
        times = aq_h["time"]
        assert times == fc_h["time"], "Desalineación de marcas de tiempo entre AQ y Forecast"

        count_z = 0
        for i, t_str in enumerate(times):
            if t_str > now_bogota_str:
                continue
            count_z += 1
            if hist_start is None or t_str < hist_start:
                hist_start = t_str
            if hist_end is None or t_str > hist_end:
                hist_end = t_str

            pm25 = aq_h["pm2_5"][i]
            pm10 = aq_h["pm10"][i]
            uv = aq_h["uv_index"][i]
            temp = fc_h["temperature_2m"][i]
            pprob = fc_h["precipitation_probability"][i]
            precip = fc_h["precipitation"][i]

            all_pm25.append(pm25)
            all_pm10.append(pm10)
            all_uv.append(uv)
            all_temp.append(temp)
            all_pprob.append(pprob)
            all_precip.append(precip)

            if None in (pm25, pm10, uv, temp, pprob, precip):
                continue

            dt = datetime.strptime(t_str, "%Y-%m-%dT%H:%M")
            h = dt.hour
            dow = dt.weekday()  # 0=Lunes .. 6=Domingo
            dtype = "weekend" if dow >= 5 else "weekday"
            score = compute_outdoor_score(pm25, pprob, uv)
            is_rain = 1.0 if precip >= 0.1 else 0.0

            for bucket in (hourly_city[h], hourly_by_zone[z["id"]][h], zone_agg[z["id"]], dow_agg[dow], day_type_agg[dtype]):
                bucket["pm2_5"].append(pm25)
                bucket["pm10"].append(pm10)
                bucket["uv_index"].append(uv)
                bucket["temperature_2m"].append(temp)
                bucket["precipitation_probability"].append(pprob)
                bucket["precipitation"].append(precip)
                bucket["outdoor_score"].append(score)
                bucket["rain_hour"].append(is_rain)

            if 13 <= h <= 19:
                dow_agg[dow]["afternoon_pprob"].append(pprob)
                dow_agg[dow]["afternoon_precip"].append(precip)
                dow_agg[dow]["afternoon_rain_hour"].append(is_rain)
                zone_agg[z["id"]]["afternoon_pprob"].append(pprob)
                zone_agg[z["id"]]["afternoon_precip"].append(precip)

        hist_hours_per_zone = count_z

    # Verificar si Open-Meteo AQ tiene resolución espacial uniforme entre zonas
    aq_zone_means = [round(statistics.mean(zone_agg[z["id"]]["pm2_5"]), 4) for z in ZONES]
    aq_spatially_uniform = len(set(aq_zone_means)) == 1

    # Resumen por hora (00-23h) Open-Meteo
    hourly_summary = []
    for h in range(24):
        b = hourly_city[h]
        pm_mean = statistics.mean(b["pm2_5"])
        hourly_summary.append(
            {
                "hour": h,
                "label": f"{h:02d}:00",
                "pm2_5_mean": round(pm_mean, 2),
                "pm2_5_median": round(statistics.median(b["pm2_5"]), 2),
                "pm10_mean": round(statistics.mean(b["pm10"]), 2),
                "uv_mean": round(statistics.mean(b["uv_index"]), 2),
                "temp_mean": round(statistics.mean(b["temperature_2m"]), 2),
                "precip_prob_mean": round(statistics.mean(b["precipitation_probability"]), 1),
                "precip_mean_mm": round(statistics.mean(b["precipitation"]), 3),
                "rain_hours_pct": round(statistics.mean(b["rain_hour"]) * 100, 1),
                "outdoor_score": round(statistics.mean(b["outdoor_score"]), 1),
                "ica_colombia": classify_ica_pm25(pm_mean)["category"],
                "who_2021": classify_who_pm25(pm_mean),
            }
        )

    # Resumen por zona Open-Meteo + matriz hora x zona
    zones_summary = []
    for idx, z in enumerate(ZONES):
        b = zone_agg[z["id"]]
        pm_mean = statistics.mean(b["pm2_5"])
        ica_counts = defaultdict(int)
        who_over_15 = 0
        for v in b["pm2_5"]:
            ica_counts[classify_ica_pm25(v)["code"]] += 1
            if v > 15.0:
                who_over_15 += 1
        n = len(b["pm2_5"])
        hourly_matrix = []
        for h in range(24):
            hb = hourly_by_zone[z["id"]][h]
            hourly_matrix.append(
                {
                    "hour": h,
                    "pm2_5_mean": round(statistics.mean(hb["pm2_5"]), 2),
                    "precip_prob_mean": round(statistics.mean(hb["precipitation_probability"]), 1),
                    "uv_mean": round(statistics.mean(hb["uv_index"]), 2),
                    "temp_mean": round(statistics.mean(hb["temperature_2m"]), 2),
                    "outdoor_score": round(statistics.mean(hb["outdoor_score"]), 1),
                }
            )
        zones_summary.append(
            {
                **z,
                "elevation_m": aq_raw[idx].get("elevation"),
                "pm2_5_mean": round(pm_mean, 2),
                "pm10_mean": round(statistics.mean(b["pm10"]), 2),
                "uv_peak_mean": round(max(m["uv_mean"] for m in hourly_matrix), 2),
                "temp_mean": round(statistics.mean(b["temperature_2m"]), 2),
                "precip_prob_mean": round(statistics.mean(b["precipitation_probability"]), 1),
                "afternoon_precip_prob_mean": round(statistics.mean(b["afternoon_pprob"]), 1),
                "afternoon_precip_mean_mm": round(statistics.mean(b["afternoon_precip"]), 3),
                "rain_hours_pct": round(statistics.mean(b["rain_hour"]) * 100, 1),
                "outdoor_score_mean": round(statistics.mean(b["outdoor_score"]), 1),
                "ica_colombia": classify_ica_pm25(pm_mean)["category"],
                "who_2021": classify_who_pm25(pm_mean),
                "who_exceedance_15_pct": round((who_over_15 / n) * 100, 2),
                "ica_distribution_pct": {
                    k: round((v / n) * 100, 2) for k, v in ica_counts.items()
                },
                "hourly": hourly_matrix,
            }
        )

    # Resumen por día de la semana y entre semana vs. fin de semana
    day_of_week_summary = []
    for d in range(7):
        b = dow_agg[d]
        day_of_week_summary.append(
            {
                "day_index": d,
                "day_name": DAYS_ES[d],
                "is_weekend": d >= 5,
                "pm2_5_mean": round(statistics.mean(b["pm2_5"]), 2),
                "precip_prob_mean": round(statistics.mean(b["precipitation_probability"]), 1),
                "afternoon_precip_prob_mean": round(statistics.mean(b["afternoon_pprob"]), 1),
                "afternoon_precip_mean_mm": round(statistics.mean(b["afternoon_precip"]), 3),
                "afternoon_rain_hours_pct": round(statistics.mean(b["afternoon_rain_hour"]) * 100, 1),
                "temp_mean": round(statistics.mean(b["temperature_2m"]), 2),
                "outdoor_score_mean": round(statistics.mean(b["outdoor_score"]), 1),
            }
        )

    weekday_vs_weekend = {}
    for key in ("weekday", "weekend"):
        b = day_type_agg[key]
        pm_m = statistics.mean(b["pm2_5"])
        weekday_vs_weekend[key] = {
            "label": "Entre semana (Lun–Vie)" if key == "weekday" else "Fin de semana (Sáb–Dom)",
            "pm2_5_mean": round(pm_m, 2),
            "pm10_mean": round(statistics.mean(b["pm10"]), 2),
            "precip_prob_mean": round(statistics.mean(b["precipitation_probability"]), 1),
            "rain_hours_pct": round(statistics.mean(b["rain_hour"]) * 100, 1),
            "temp_mean": round(statistics.mean(b["temperature_2m"]), 2),
            "outdoor_score_mean": round(statistics.mean(b["outdoor_score"]), 1),
            "ica_colombia": classify_ica_pm25(pm_m)["category"],
        }

    # ------------------------------------------------------------------
    # ANÁLISIS SIATA (ESTACIONES OFICIALES EN MEDELLÍN, CALIDAD <= 2.5)
    # ------------------------------------------------------------------
    siata_profile_counts = {
        "total_medellin_records": 0,
        "sentinel_minus_9999": 0,
        "rejected_quality_gt_2_5": 0,
        "valid_records": 0,
    }
    siata_valid_all: list[float] = []
    siata_stations_out = []
    siata_hourly_city = {h: [] for h in range(24)}
    siata_day_type = {"weekday": [], "weekend": []}
    siata_start = None
    siata_end = None

    for st in siata_raw:
        code = st.get("codigoSerial")
        if code not in MEDELLIN_SIATA_STATIONS:
            continue
        meta = MEDELLIN_SIATA_STATIONS[code]
        st_hourly = {h: [] for h in range(24)}
        st_vals = []
        st_wd = []
        st_we = []
        ica_counts = defaultdict(int)
        who_over_15 = 0

        for row in st.get("datos", []):
            siata_profile_counts["total_medellin_records"] += 1
            val = row.get("valor")
            try:
                cal = float(row.get("calidad", 99))
            except (TypeError, ValueError):
                cal = 99.0
            if val is None or val == -9999 or val < 0:
                siata_profile_counts["sentinel_minus_9999"] += 1
                continue
            if cal > 2.5:
                siata_profile_counts["rejected_quality_gt_2_5"] += 1
                continue

            val_f = float(val)
            fecha = row["fecha"]
            if siata_start is None or fecha < siata_start:
                siata_start = fecha
            if siata_end is None or fecha > siata_end:
                siata_end = fecha

            dt = datetime.strptime(fecha, "%Y-%m-%d %H:%M:%S")
            h = dt.hour
            is_we = dt.weekday() >= 5

            siata_profile_counts["valid_records"] += 1
            siata_valid_all.append(val_f)
            st_vals.append(val_f)
            st_hourly[h].append(val_f)
            siata_hourly_city[h].append(val_f)
            if is_we:
                st_we.append(val_f)
                siata_day_type["weekend"].append(val_f)
            else:
                st_wd.append(val_f)
                siata_day_type["weekday"].append(val_f)

            ica_counts[classify_ica_pm25(val_f)["code"]] += 1
            if val_f > 15.0:
                who_over_15 += 1

        st_mean = statistics.mean(st_vals)
        n_st = len(st_vals)
        siata_stations_out.append(
            {
                "code": code,
                "name": st.get("nombre"),
                "short_name": meta["short_name"],
                "zone_label": meta["zone_label"],
                "lat": round(float(st.get("latitud")), 5),
                "lon": round(float(st.get("longitud")), 5),
                "valid_hours": n_st,
                "pm2_5_mean": round(st_mean, 2),
                "pm2_5_median": round(statistics.median(st_vals), 2),
                "pm2_5_p95": round(percentile(sorted(st_vals), 0.95), 2),
                "weekday_mean": round(statistics.mean(st_wd), 2),
                "weekend_mean": round(statistics.mean(st_we), 2),
                "ica_colombia": classify_ica_pm25(st_mean)["category"],
                "who_2021": classify_who_pm25(st_mean),
                "who_exceedance_15_pct": round((who_over_15 / n_st) * 100, 1),
                "ica_distribution_pct": {
                    k: round((v / n_st) * 100, 1) for k, v in ica_counts.items()
                },
                "hourly_pm2_5": [
                    {"hour": h, "pm2_5_mean": round(statistics.mean(st_hourly[h]), 2)}
                    for h in range(24)
                ],
            }
        )

    siata_stations_out.sort(key=lambda x: x["pm2_5_mean"], reverse=True)
    siata_hourly_summary = [
        {
            "hour": h,
            "label": f"{h:02d}:00",
            "pm2_5_mean": round(statistics.mean(siata_hourly_city[h]), 2),
            "ica_colombia": classify_ica_pm25(statistics.mean(siata_hourly_city[h]))["category"],
        }
        for h in range(24)
    ]

    # ------------------------------------------------------------------
    # HALLAZGOS PRINCIPALES VERIFICABLES (CERO CIFRAS INVENTADAS)
    # ------------------------------------------------------------------
    # 1. Open-Meteo 90 días: peor franja matutina (05–10h) vs mejor franja diurna/vespertina (12–18h)
    om_morning = [h for h in hourly_summary if 5 <= h["hour"] <= 10]
    om_afternoon = [h for h in hourly_summary if 12 <= h["hour"] <= 18]
    om_worst_morning = max(om_morning, key=lambda x: x["pm2_5_mean"])
    om_best_afternoon = min(om_afternoon, key=lambda x: x["pm2_5_mean"])
    om_worst_overall = max(hourly_summary, key=lambda x: x["pm2_5_mean"])
    om_best_overall = min(hourly_summary, key=lambda x: x["pm2_5_mean"])

    om_morning_to_afternoon_red_pct = round(
        ((om_worst_morning["pm2_5_mean"] - om_best_afternoon["pm2_5_mean"]) / om_worst_morning["pm2_5_mean"]) * 100,
        1,
    )
    om_peak_to_trough_red_pct = round(
        ((om_worst_overall["pm2_5_mean"] - om_best_overall["pm2_5_mean"]) / om_worst_overall["pm2_5_mean"]) * 100,
        1,
    )

    # Ventana óptima combinada (PM2.5 + lluvia + UV)
    om_best_outdoor = max(hourly_summary, key=lambda x: x["outdoor_score"])
    om_worst_outdoor = min(hourly_summary, key=lambda x: x["outdoor_score"])

    # Lluvia por día de la semana (tarde 13:00–19:00) y por zona
    rainiest_day = max(day_of_week_summary, key=lambda x: x["afternoon_precip_prob_mean"])
    driest_day = min(day_of_week_summary, key=lambda x: x["afternoon_precip_prob_mean"])
    rainiest_zone = max(zones_summary, key=lambda x: x["afternoon_precip_prob_mean"])
    driest_zone = min(zones_summary, key=lambda x: x["afternoon_precip_prob_mean"])

    # 2. SIATA estaciones reales en Medellín: pico matutino vs valle vespertino + brecha espacial entre estaciones
    siata_morning = [h for h in siata_hourly_summary if 5 <= h["hour"] <= 10]
    siata_afternoon = [h for h in siata_hourly_summary if 12 <= h["hour"] <= 18]
    siata_worst_morning = max(siata_morning, key=lambda x: x["pm2_5_mean"])
    siata_best_afternoon = min(siata_afternoon, key=lambda x: x["pm2_5_mean"])
    siata_red_pct = round(
        ((siata_worst_morning["pm2_5_mean"] - siata_best_afternoon["pm2_5_mean"]) / siata_worst_morning["pm2_5_mean"]) * 100,
        1,
    )
    siata_dirtiest = siata_stations_out[0]
    siata_cleanest = siata_stations_out[-1]
    siata_zone_gap_pct = round(
        ((siata_dirtiest["pm2_5_mean"] - siata_cleanest["pm2_5_mean"]) / siata_dirtiest["pm2_5_mean"]) * 100,
        1,
    )

    findings = {
        "open_meteo_90d": {
            "window_start": hist_start,
            "window_end": hist_end,
            "hours_per_zone": hist_hours_per_zone,
            "total_zone_hours": hist_hours_per_zone * len(ZONES),
            "aq_spatially_uniform_cams_40km": aq_spatially_uniform,
            "worst_morning_hour": om_worst_morning,
            "best_afternoon_hour": om_best_afternoon,
            "morning_to_afternoon_pm25_reduction_pct": om_morning_to_afternoon_red_pct,
            "worst_overall_hour": om_worst_overall,
            "best_overall_hour": om_best_overall,
            "peak_to_trough_pm25_reduction_pct": om_peak_to_trough_red_pct,
            "best_outdoor_hour": om_best_outdoor,
            "worst_outdoor_hour": om_worst_outdoor,
            "rainiest_afternoon_day": rainiest_day,
            "driest_afternoon_day": driest_day,
            "rainiest_afternoon_zone": {
                "id": rainiest_zone["id"],
                "name": rainiest_zone["name"],
                "afternoon_precip_prob_mean": rainiest_zone["afternoon_precip_prob_mean"],
                "afternoon_precip_mean_mm": rainiest_zone["afternoon_precip_mean_mm"],
            },
            "driest_afternoon_zone": {
                "id": driest_zone["id"],
                "name": driest_zone["name"],
                "afternoon_precip_prob_mean": driest_zone["afternoon_precip_prob_mean"],
                "afternoon_precip_mean_mm": driest_zone["afternoon_precip_mean_mm"],
            },
        },
        "siata_medellin_stations": {
            "window_start": siata_start,
            "window_end": siata_end,
            "stations_count": len(siata_stations_out),
            "worst_morning_hour": siata_worst_morning,
            "best_afternoon_hour": siata_best_afternoon,
            "morning_to_afternoon_pm25_reduction_pct": siata_red_pct,
            "most_polluted_station": {
                "code": siata_dirtiest["code"],
                "short_name": siata_dirtiest["short_name"],
                "pm2_5_mean": siata_dirtiest["pm2_5_mean"],
                "who_exceedance_15_pct": siata_dirtiest["who_exceedance_15_pct"],
            },
            "cleanest_station": {
                "code": siata_cleanest["code"],
                "short_name": siata_cleanest["short_name"],
                "pm2_5_mean": siata_cleanest["pm2_5_mean"],
                "who_exceedance_15_pct": siata_cleanest["who_exceedance_15_pct"],
            },
            "cleanest_vs_most_polluted_reduction_pct": siata_zone_gap_pct,
            "weekday_pm25_mean": round(statistics.mean(siata_day_type["weekday"]), 2),
            "weekend_pm25_mean": round(statistics.mean(siata_day_type["weekend"]), 2),
        },
    }

    historical_summary = {
        "metadata": {
            "generated_at_utc": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "timezone": "America/Bogota",
            "sources": [
                {
                    "name": "Open-Meteo Air Quality API (CAMS Global)",
                    "url": "https://air-quality-api.open-meteo.com/v1/air-quality",
                    "license": "CC BY 4.0",
                    "cutoff": f"{hist_start} a {hist_end}",
                    "notes": "Resolución espacial CAMS Global (~40 km): serie horaria uniforme de PM2.5/PM10/UV para el Valle de Aburrá.",
                },
                {
                    "name": "Open-Meteo Weather Forecast API",
                    "url": "https://api.open-meteo.com/v1/forecast",
                    "license": "CC BY 4.0",
                    "cutoff": f"{hist_start} a {hist_end}",
                    "notes": "Diferenciación espacial real por zona en temperatura, probabilidad de lluvia y precipitación.",
                },
                {
                    "name": "SIATA — Red Oficial de Calidad del Aire (AMVA)",
                    "url": SIATA_PM25_URL,
                    "license": "Datos abiertos públicos AMVA / SIATA",
                    "cutoff": f"{siata_start} a {siata_end}",
                    "notes": "Archivo histórico estático oficial (7 estaciones activas en Medellín; filtrado calidad <= 2.5 y exclusión de -9999).",
                },
            ],
            "standards": {
                "ica_colombia_pm25": "Resolución 2254 de 2017 (Buena 0–12, Aceptable 12.1–37, Sensibles 37.1–55, Dañina 55.1–150 µg/m³)",
                "who_2021_pm25": "OMS 2021 (Guía anual ≤ 5 µg/m³, Guía 24 h ≤ 15 µg/m³)",
            },
        },
        "profiling": {
            "open_meteo_90d": {
                "pm2_5": profile_series(all_pm25),
                "pm10": profile_series(all_pm10),
                "uv_index": profile_series(all_uv),
                "temperature_2m": profile_series(all_temp),
                "precipitation_probability": profile_series(all_pprob),
                "precipitation": profile_series(all_precip),
            },
            "siata_medellin": {
                **siata_profile_counts,
                "valid_pct": round(
                    (siata_profile_counts["valid_records"] / siata_profile_counts["total_medellin_records"]) * 100,
                    2,
                ),
                "pm2_5_valid": profile_series(siata_valid_all),
            },
        },
        "findings": findings,
        "hourly_90d": hourly_summary,
        "zones_90d": zones_summary,
        "day_of_week_90d": day_of_week_summary,
        "weekday_vs_weekend_90d": weekday_vs_weekend,
        "siata_medellin": {
            "hourly_pm2_5": siata_hourly_summary,
            "stations": siata_stations_out,
        },
    }

    (data_dir / "historical_summary.json").write_text(
        json.dumps(historical_summary, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )

    # ------------------------------------------------------------------
    # GENERAR data/fallback.json (SNAPSHOT REAL DE PRONÓSTICO 48 H)
    # ------------------------------------------------------------------
    # Tomamos las últimas 48 horas disponibles (hoy y mañana) de Open-Meteo
    fallback_zones = []
    sample_times = aq_raw[0]["hourly"]["time"]
    today_date = now_bogota_str[:10]
    start_idx = next((i for i, t in enumerate(sample_times) if t.startswith(today_date)), len(sample_times) - 48)

    for idx, z in enumerate(ZONES):
        aq_h = aq_raw[idx]["hourly"]
        fc_h = fc_raw[idx]["hourly"]
        hours_list = []
        for i in range(start_idx, len(sample_times)):
            pm25 = float(aq_h["pm2_5"][i])
            pm10 = float(aq_h["pm10"][i])
            uv = float(aq_h["uv_index"][i])
            temp = float(fc_h["temperature_2m"][i])
            pprob = float(fc_h["precipitation_probability"][i])
            precip = float(fc_h["precipitation"][i])
            score = compute_outdoor_score(pm25, pprob, uv)
            hours_list.append(
                {
                    "time": sample_times[i],
                    "pm2_5": round(pm25, 1),
                    "pm10": round(pm10, 1),
                    "uv_index": round(uv, 1),
                    "temperature_2m": round(temp, 1),
                    "precipitation_probability": round(pprob),
                    "precipitation": round(precip, 2),
                    "outdoor_score": score,
                    "ica": classify_ica_pm25(pm25),
                }
            )
        fallback_zones.append(
            {
                "id": z["id"],
                "name": z["name"],
                "comuna": z["comuna"],
                "lat": z["lat"],
                "lon": z["lon"],
                "elevation_m": aq_raw[idx].get("elevation"),
                "hourly": hours_list,
            }
        )

    fallback_payload = {
        "generated_at_utc": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "snapshot_start": sample_times[start_idx],
        "snapshot_end": sample_times[-1],
        "timezone": "America/Bogota",
        "source": "Open-Meteo Air Quality & Forecast API (snapshot real de respaldo)",
        "license": "CC BY 4.0",
        "zones": fallback_zones,
    }
    (data_dir / "fallback.json").write_text(
        json.dumps(fallback_payload, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )

    # ------------------------------------------------------------------
    # GENERAR data/comunas_medellin.geojson (SIMPLIFICADO)
    # ------------------------------------------------------------------
    simplified_gj = simplify_geojson(comunas_raw)
    gj_path = data_dir / "comunas_medellin.geojson"
    gj_path.write_text(
        json.dumps(simplified_gj, separators=(",", ":"), ensure_ascii=False),
        encoding="utf-8",
    )

    # ------------------------------------------------------------------
    # REPORTE EN CONSOLA
    # ------------------------------------------------------------------
    print("\n" + "=" * 72)
    print("PERFILAMIENTO Y HALLAZGOS VERIFICABLES — VENTANA LIMPIA MEDELLÍN")
    print("=" * 72)
    print(f"Ventana histórica Open-Meteo (90d): {hist_start} -> {hist_end} ({hist_hours_per_zone} h/zona, {hist_hours_per_zone * len(ZONES)} zona-horas)")
    print(f"¿PM2.5 uniforme entre las 6 zonas (celda CAMS ~40 km)?: {aq_spatially_uniform}")
    print("\n--- Perfilamiento Open-Meteo (90 días) ---")
    for var, st_p in historical_summary["profiling"]["open_meteo_90d"].items():
        print(
            f"  {var:26s} | n={st_p['valid']:5d} | nulos={st_p['nulls']} ({st_p['null_pct']}%) | "
            f"min={st_p['min']:6.2f} | med={st_p['median']:6.2f} | prom={st_p['mean']:6.2f} | "
            f"p95={st_p['p95']:6.2f} | max={st_p['max']:6.2f} | atípicos(>IQR)={st_p['outliers_above_iqr']} ({st_p['outliers_pct']}%)"
        )

    sp = historical_summary["profiling"]["siata_medellin"]
    sp_v = sp["pm2_5_valid"]
    print(f"\n--- Perfilamiento SIATA (7 estaciones activas en Medellín, {siata_start} -> {siata_end}) ---")
    print(
        f"  total={sp['total_medellin_records']} | centinela(-9999)={sp['sentinel_minus_9999']} | "
        f"calidad>2.5={sp['rejected_quality_gt_2_5']} | válidos={sp['valid_records']} ({sp['valid_pct']}%)"
    )
    print(
        f"  pm2_5 válido: min={sp_v['min']} | med={sp_v['median']} | prom={sp_v['mean']} | "
        f"p95={sp_v['p95']} | p99={sp_v['p99']} | max={sp_v['max']} µg/m³"
    )

    print("\n--- HALLAZGO PRINCIPAL (OPEN-METEO 90 DÍAS) ---")
    print(
        f"  1) Ciclo horario PM2.5: peor hora matutina {om_worst_morning['label']} ({om_worst_morning['pm2_5_mean']} µg/m³) "
        f"vs. mejor hora vespertina {om_best_afternoon['label']} ({om_best_afternoon['pm2_5_mean']} µg/m³) "
        f"-> REDUCCIÓN EXACTA DE {om_morning_to_afternoon_red_pct}% EN PM2.5."
    )
    print(
        f"     (Pico global 24h: {om_worst_overall['label']} con {om_worst_overall['pm2_5_mean']} µg/m³ vs. "
        f"mínimo {om_best_overall['label']} con {om_best_overall['pm2_5_mean']} µg/m³ -> -{om_peak_to_trough_red_pct}%)"
    )
    print(
        f"  2) Mejor hora combinada (PM2.5 + lluvia + UV): {om_best_outdoor['label']} "
        f"(score {om_best_outdoor['outdoor_score']}/100, PM2.5 {om_best_outdoor['pm2_5_mean']} µg/m³, "
        f"prob. lluvia {om_best_outdoor['precip_prob_mean']}%, UV {om_best_outdoor['uv_mean']})."
    )
    print(
        f"  3) Lluvia vespertina (13:00–19:00) por día: más lluvioso = {rainiest_day['day_name']} "
        f"({rainiest_day['afternoon_precip_prob_mean']}% prob., {rainiest_day['afternoon_precip_mean_mm']} mm/h); "
        f"más seco = {driest_day['day_name']} ({driest_day['afternoon_precip_prob_mean']}% prob., {driest_day['afternoon_precip_mean_mm']} mm/h)."
    )
    print(
        f"  4) Lluvia vespertina por zona: mayor en {rainiest_zone['name']} ({rainiest_zone['afternoon_precip_prob_mean']}%) "
        f"vs. menor en {driest_zone['name']} ({driest_zone['afternoon_precip_prob_mean']}%)."
    )
    print(
        f"  5) Entre semana vs. fin de semana (Open-Meteo): "
        f"{weekday_vs_weekend['weekday']['pm2_5_mean']} vs. {weekday_vs_weekend['weekend']['pm2_5_mean']} µg/m³."
    )

    print("\n--- HALLAZGO INTRAURBANO OFICIAL (SIATA MEDELLÍN, 7 ESTACIONES) ---")
    print(
        f"  1) Ciclo horario real en tierra: peor hora matutina {siata_worst_morning['label']} ({siata_worst_morning['pm2_5_mean']} µg/m³) "
        f"vs. mejor hora vespertina {siata_best_afternoon['label']} ({siata_best_afternoon['pm2_5_mean']} µg/m³) "
        f"-> REDUCCIÓN EXACTA DE {siata_red_pct}% EN PM2.5."
    )
    print(
        f"  2) Brecha entre zonas de Medellín: estación más cargada = {siata_dirtiest['short_name']} ({siata_dirtiest['pm2_5_mean']} µg/m³, "
        f"{siata_dirtiest['who_exceedance_15_pct']}% horas > guía 24h OMS) vs. más limpia = {siata_cleanest['short_name']} "
        f"({siata_cleanest['pm2_5_mean']} µg/m³, {siata_cleanest['who_exceedance_15_pct']}% > OMS) "
        f"-> -{siata_zone_gap_pct}% MENOS PM2.5."
    )
    print(
        f"  3) Entre semana vs. fin de semana (SIATA): "
        f"{findings['siata_medellin_stations']['weekday_pm25_mean']} vs. {findings['siata_medellin_stations']['weekend_pm25_mean']} µg/m³."
    )

    print("\n--- Archivos generados ---")
    for p in (data_dir / "historical_summary.json", data_dir / "fallback.json", gj_path):
        print(f"  {p.relative_to(repo_root)} ({p.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
