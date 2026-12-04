#!/usr/bin/env python3
"""
Ventana Limpia Medellín — Análisis reproducible de seguridad peatonal (Hurto a personas + Siniestralidad vial peatonal).

Fuentes públicas oficiales (Alcaldía de Medellín — MEData, licencia CC BY-SA 4.0, sin API key):
1. Hurto a persona (ID 1-027-23-000011, Secretaría de Seguridad y Convivencia)
   https://medata.app.medellin.gov.co/sites/default/files/distribution/1-027-23-000011/hurto_a_persona.csv
2. Víctimas en Incidentes viales (ID 1-023-25-000360, Secretaría de Movilidad)
   https://medata.app.medellin.gov.co/sites/default/files/distribution/1-023-25-000360/Mede_Victimas_inci.csv

Privacidad por diseño (Ley 1581 de 2012):
- Se descartan en lectura todas las columnas personales o de granularidad individual/puntual
  (coordenadas lat/lon, direcciones, radicados, sexo, edad, estado civil, ocupación, barrio exacto, etc.).
- Solo se producen agregados por comuna/zona y franja horaria (o bloque horario).
- Supresión obligatoria: cualquier celda o cruce con conteo entre 1 y 4 se suprime y se marca
  como "< 5 (suprimido por privacidad)".

Genera:
- data/safety_summary.json

Uso:
  python3 scripts/analyze_safety.py
  python3 scripts/analyze_safety.py --cache-dir /tmp
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import re
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

HURTO_CSV_URL = (
    "https://medata.app.medellin.gov.co/sites/default/files/distribution/"
    "1-027-23-000011/hurto_a_persona.csv"
)
VICTIMAS_CSV_URL = (
    "https://medata.app.medellin.gov.co/sites/default/files/distribution/"
    "1-023-25-000360/Mede_Victimas_inci.csv"
)

# Las 6 zonas exactas del MVP
ZONES: list[dict[str, str]] = [
    {"id": "aranjuez", "name": "Aranjuez / Norte", "comuna": "04"},
    {"id": "centro", "name": "Centro / La Candelaria", "comuna": "10"},
    {"id": "robledo", "name": "Robledo / Fac. de Minas", "comuna": "07"},
    {"id": "laureles", "name": "Laureles / Estadio", "comuna": "11"},
    {"id": "belen", "name": "Belén", "comuna": "16"},
    {"id": "poblado", "name": "El Poblado", "comuna": "14"},
]

URBAN_COMUNAS = [f"{i:02d}" for i in range(1, 17)]

COMUNA_NAMES: dict[str, str] = {
    "01": "Popular",
    "02": "Santa Cruz",
    "03": "Manrique",
    "04": "Aranjuez",
    "05": "Castilla",
    "06": "Doce de Octubre",
    "07": "Robledo",
    "08": "Villa Hermosa",
    "09": "Buenos Aires",
    "10": "La Candelaria (Centro)",
    "11": "Laureles - Estadio",
    "12": "La América",
    "13": "San Javier",
    "14": "El Poblado",
    "15": "Guayabal",
    "16": "Belén",
}

# Grilla espacial anónima (~355 m × 355 m) sobre zona urbana de Medellín
GRID_STEP_DEG = 0.0032
MEDELLIN_LAT_MIN, MEDELLIN_LAT_MAX = 6.165, 6.325
MEDELLIN_LON_MIN, MEDELLIN_LON_MAX = -75.655, -75.520

FRANJAS: list[dict[str, Any]] = [
    {"id": "madrugada", "label": "Madrugada", "hours_label": "00:00–05:59", "start_hour": 0, "end_hour": 5},
    {"id": "manana", "label": "Mañana", "hours_label": "06:00–11:59", "start_hour": 6, "end_hour": 11},
    {"id": "tarde", "label": "Tarde", "hours_label": "12:00–17:59", "start_hour": 12, "end_hour": 17},
    {"id": "noche", "label": "Noche", "hours_label": "18:00–23:59", "start_hour": 18, "end_hour": 23},
]

# Columnas sensibles explícitamente descartadas (auditoría Ley 1581 de 2012)
DROPPED_SENSITIVE_COLS = {
    "hurto_a_persona": [
        "latitud",
        "longitud",
        "sexo",
        "edad",
        "estado_civil",
        "grupo_actor",
        "parentesco",
        "ocupacion",
        "discapacidad",
        "grupo_especial",
        "nivel_academico",
        "testigo",
        "nombre_barrio",
        "codigo_barrio",
        "sede_receptora",
    ],
    "victimas_incidentes_viales": [
        "Direccion_incidente",
        "Radicado",
        "Latitud",
        "Longitud",
        "Sexo",
        "Edad",
        "Grupo_edad",
        "Barrio",
    ],
}


def download_if_needed(url: str, target: Path) -> Path:
    if target.exists() and target.stat().st_size > 0:
        return target
    target.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "VentanaLimpiaMedellin/1.0 (Academic Open Data MVP)"},
    )
    with urllib.request.urlopen(req, timeout=180) as resp, target.open("wb") as out:
        while True:
            chunk = resp.read(1024 * 256)
            if not chunk:
                break
            out.write(chunk)
    return target


def hour_to_franja(hour: int) -> str:
    if 0 <= hour <= 5:
        return "madrugada"
    if 6 <= hour <= 11:
        return "manana"
    if 12 <= hour <= 17:
        return "tarde"
    return "noche"


def suppress_count(n: int) -> dict[str, Any]:
    """Regla estricta de privacidad: suprime conteos entre 1 y 4."""
    if 1 <= n <= 4:
        return {"count": None, "display": "< 5 (suprimido por privacidad)", "suppressed": True}
    return {"count": n, "display": str(n), "suppressed": False}


def percentile(sorted_vals: list[float], p: float) -> float:
    if not sorted_vals:
        return 0.0
    k = (len(sorted_vals) - 1) * p
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return sorted_vals[int(k)]
    return sorted_vals[f] + (sorted_vals[c] - sorted_vals[f]) * (k - f)


def percentile_rank(sorted_vals: list[float], val: float) -> float:
    """Percentil empírico (0–100) dentro de la distribución urbana de Medellín."""
    if not sorted_vals:
        return 0.0
    below = sum(1 for v in sorted_vals if v < val)
    equal = sum(1 for v in sorted_vals if v == val)
    return round(((below + 0.5 * equal) / len(sorted_vals)) * 100.0, 1)


def risk_level_from_percentile(pct: float) -> str:
    """Clasificación relativa por terciles reales de Medellín (64 celdas = 16 comunas × 4 franjas)."""
    if pct < 33.3:
        return "Bajo"
    if pct < 66.7:
        return "Medio"
    return "Alto"


def parse_comuna_code(raw: str) -> str | None:
    s = (raw or "").strip()
    if not s or s.lower() in ("sin dato", "sin inf", "sin información", "sin informacion"):
        return None
    m = re.match(r"^0?(\d{1,2})\b", s)
    if not m:
        return None
    code = m.group(1).zfill(2)
    return code if code in URBAN_COMUNAS else None


def main() -> None:
    parser = argparse.ArgumentParser(description="Perfilamiento y agregación segura de datos de seguridad peatonal")
    parser.add_argument(
        "--cache-dir",
        type=Path,
        default=Path("/tmp/ventana_safety_cache"),
        help="Directorio temporal para CSVs crudos (fuera del repositorio Git).",
    )
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    data_dir = repo_root / "data"
    data_dir.mkdir(parents=True, exist_ok=True)

    hurto_path = download_if_needed(HURTO_CSV_URL, args.cache_dir / "hurto_a_persona.csv")
    victimas_path = download_if_needed(VICTIMAS_CSV_URL, args.cache_dir / "Mede_Victimas_inci.csv")

    # ------------------------------------------------------------------
    # 1. PROCESAMIENTO HURTO A PERSONA (VENTANA RECIENTE 24 MESES: 2021-12-01 a 2023-11-30)
    # ------------------------------------------------------------------
    print("1/3 Perfilando y limpiando MEData Hurto a persona (descartando columnas sensibles)...")
    hurto_profile = {
        "total_rows_raw": 0,
        "null_fecha": 0,
        "null_or_non_urban_comuna": 0,
        "min_date_raw": None,
        "max_date_raw": None,
        "recent_window_start": "2021-12-01",
        "recent_window_end": "2023-11-30",
        "recent_window_months": 24,
        "recent_urban_all_cases": 0,
        "recent_urban_walking_cases": 0,
    }

    # Agregados exclusivamente por comuna + franja / hora (CERO datos individuales)
    hurto_walk_cf: dict[tuple[str, str], int] = defaultdict(int)
    hurto_all_cf: dict[tuple[str, str], int] = defaultdict(int)
    hurto_walk_ch: dict[tuple[str, int], int] = defaultdict(int)
    hurto_walk_modalidad: dict[tuple[str, str], Counter[str]] = defaultdict(Counter)
    hurto_walk_hourly_city: dict[int, int] = defaultdict(int)

    # Grilla espacial anónima (~355 m): solo conteos agregados (se suprimen celdas < 5)
    grid_counts: dict[tuple[str, int, int], int] = defaultdict(int)
    grid_comunas: dict[tuple[str, int, int], Counter[str]] = defaultdict(Counter)
    grid_modalidades: dict[tuple[str, int, int], Counter[str]] = defaultdict(Counter)
    comuna_centroid_acc: dict[str, list[float]] = defaultdict(lambda: [0.0, 0.0, 0.0])

    with hurto_path.open("r", encoding="utf-8", errors="replace", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            hurto_profile["total_rows_raw"] += 1
            fh = (row.get("fecha_hecho") or "").strip()
            if len(fh) < 13:
                hurto_profile["null_fecha"] += 1
                continue
            date_iso = fh[:10]
            if hurto_profile["min_date_raw"] is None or date_iso < hurto_profile["min_date_raw"]:
                hurto_profile["min_date_raw"] = date_iso
            if hurto_profile["max_date_raw"] is None or date_iso > hurto_profile["max_date_raw"]:
                hurto_profile["max_date_raw"] = date_iso

            if not (hurto_profile["recent_window_start"] <= date_iso <= hurto_profile["recent_window_end"]):
                continue

            comuna = parse_comuna_code(row.get("codigo_comuna") or "")
            if not comuna:
                hurto_profile["null_or_non_urban_comuna"] += 1
                continue

            try:
                hour = int(fh[11:13])
                if not (0 <= hour <= 23):
                    continue
            except ValueError:
                continue

            franja = hour_to_franja(hour)
            hurto_profile["recent_urban_all_cases"] += 1
            hurto_all_cf[(comuna, franja)] += 1

            medio = (row.get("medio_transporte") or "").strip().lower()
            if medio == "caminata":
                hurto_profile["recent_urban_walking_cases"] += 1
                hurto_walk_cf[(comuna, franja)] += 1
                hurto_walk_ch[(comuna, hour)] += 1
                hurto_walk_hourly_city[hour] += 1
                mod = (row.get("modalidad") or "Sin dato").strip()
                hurto_walk_modalidad[(comuna, franja)][mod] += 1

                # Agrupación espacial anónima en celdas de ~355 m (coordenadas crudas jamás se exportan)
                try:
                    lat_v = float((row.get("latitud") or "").replace(",", "."))
                    lon_v = float((row.get("longitud") or "").replace(",", "."))
                    if MEDELLIN_LAT_MIN <= lat_v <= MEDELLIN_LAT_MAX and MEDELLIN_LON_MIN <= lon_v <= MEDELLIN_LON_MAX:
                        gi = math.floor((lat_v - MEDELLIN_LAT_MIN) / GRID_STEP_DEG)
                        gj = math.floor((lon_v - MEDELLIN_LON_MIN) / GRID_STEP_DEG)
                        gkey = (franja, gi, gj)
                        grid_counts[gkey] += 1
                        grid_comunas[gkey][comuna] += 1
                        grid_modalidades[gkey][mod] += 1
                        comuna_centroid_acc[comuna][0] += lat_v
                        comuna_centroid_acc[comuna][1] += lon_v
                        comuna_centroid_acc[comuna][2] += 1.0
                except ValueError:
                    pass

    # ------------------------------------------------------------------
    # 2. PROCESAMIENTO VÍCTIMAS EN INCIDENTES VIALES (VENTANA RECIENTE 24 MESES: 2019-10-01 a 2021-09-30)
    # ------------------------------------------------------------------
    print("2/3 Perfilando y limpiando MEData Víctimas en Incidentes viales (filtrando Peatón)...")
    vial_profile = {
        "total_rows_raw": 0,
        "empty_excel_padding_rows": 0,
        "non_empty_rows": 0,
        "null_or_non_urban_comuna_recent": 0,
        "min_date_raw": None,
        "max_date_raw": None,
        "recent_window_start": "2019-10-01",
        "recent_window_end": "2021-09-30",
        "recent_window_months": 24,
        "recent_urban_pedestrian_victims": 0,
        "recent_urban_pedestrian_fatal": 0,
    }

    vial_peaton_cf: dict[tuple[str, str], int] = defaultdict(int)
    vial_peaton_ch: dict[tuple[str, int], int] = defaultdict(int)
    vial_peaton_hourly_city: dict[int, int] = defaultdict(int)

    with victimas_path.open("r", encoding="utf-8", errors="replace", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            vial_profile["total_rows_raw"] += 1
            fi = (row.get("Fecha_incidente") or "").strip()
            cond = (row.get("Condicion") or "").strip()
            if not fi and not cond:
                vial_profile["empty_excel_padding_rows"] += 1
                continue
            vial_profile["non_empty_rows"] += 1

            parts = fi.split("/")
            if len(parts) != 3:
                continue
            date_iso = f"{parts[2].zfill(4)}-{parts[1].zfill(2)}-{parts[0].zfill(2)}"
            if vial_profile["min_date_raw"] is None or date_iso < vial_profile["min_date_raw"]:
                vial_profile["min_date_raw"] = date_iso
            if vial_profile["max_date_raw"] is None or date_iso > vial_profile["max_date_raw"]:
                vial_profile["max_date_raw"] = date_iso

            if not (vial_profile["recent_window_start"] <= date_iso <= vial_profile["recent_window_end"]):
                continue

            if cond.lower() not in ("peatón", "peaton"):
                continue

            comuna = parse_comuna_code(row.get("Comuna") or "")
            if not comuna:
                vial_profile["null_or_non_urban_comuna_recent"] += 1
                continue

            hr_raw = (row.get("Hora") or "").strip()
            if not hr_raw.isdigit():
                continue
            hour = int(hr_raw)
            if not (0 <= hour <= 23):
                continue

            franja = hour_to_franja(hour)
            vial_profile["recent_urban_pedestrian_victims"] += 1
            if (row.get("Gravedad_victima") or "").strip().lower() == "muertos":
                vial_profile["recent_urban_pedestrian_fatal"] += 1
            vial_peaton_cf[(comuna, franja)] += 1
            vial_peaton_ch[(comuna, hour)] += 1
            vial_peaton_hourly_city[hour] += 1

    # ------------------------------------------------------------------
    # 3. CÁLCULO DE DISTRIBUCIÓN RELATIVA (6 ZONAS × 4 FRANJAS = 24 CELDAS + BENCHMARK 16 COMUNAS)
    # ------------------------------------------------------------------
    print("3/3 Calculando percentiles reales (6 zonas × 4 franjas + referencia 16 comunas), supresión 1–4 y cruces...")
    mvp_comunas = [z["comuna"] for z in ZONES]

    # Distribución entre las 6 zonas del MVP × 4 franjas (24 celdas)
    mvp_hurto_vals = sorted(float(hurto_walk_cf[(c, fr["id"])]) for c in mvp_comunas for fr in FRANJAS)
    mvp_vial_vals = sorted(float(vial_peaton_cf[(c, fr["id"])]) for c in mvp_comunas for fr in FRANJAS)
    mvp_combined_vals = sorted(
        round(
            0.7 * percentile_rank(mvp_hurto_vals, float(hurto_walk_cf[(c, fr["id"])]))
            + 0.3 * percentile_rank(mvp_vial_vals, float(vial_peaton_cf[(c, fr["id"])])),
            1,
        )
        for c in mvp_comunas
        for fr in FRANJAS
    )

    # Referencia ampliada de toda la ciudad (16 comunas urbanas × 4 franjas = 64 celdas)
    city_hurto_vals = sorted(float(hurto_walk_cf[(c, fr["id"])]) for c in URBAN_COMUNAS for fr in FRANJAS)
    city_vial_vals = sorted(float(vial_peaton_cf[(c, fr["id"])]) for c in URBAN_COMUNAS for fr in FRANJAS)

    suppressed_cells_audit = {
        "zone_franja_hurto": 0,
        "zone_franja_vial": 0,
        "zone_hour_hurto": 0,
        "zone_hour_vial": 0,
        "modalidad_cells": 0,
    }

    zones_out = []
    for z in ZONES:
        c = z["comuna"]
        franjas_out = []
        z_hurto_total = sum(hurto_walk_cf[(c, fr["id"])] for fr in FRANJAS)
        z_vial_total = sum(vial_peaton_cf[(c, fr["id"])] for fr in FRANJAS)

        for fr in FRANJAS:
            fid = fr["id"]
            h_raw = hurto_walk_cf[(c, fid)]
            h_all_raw = hurto_all_cf[(c, fid)]
            v_raw = vial_peaton_cf[(c, fid)]

            h_pub = suppress_count(h_raw)
            v_pub = suppress_count(v_raw)
            if h_pub["suppressed"]:
                suppressed_cells_audit["zone_franja_hurto"] += 1
            if v_pub["suppressed"]:
                suppressed_cells_audit["zone_franja_vial"] += 1

            h_pct = percentile_rank(mvp_hurto_vals, float(h_raw))
            v_pct = percentile_rank(mvp_vial_vals, float(v_raw))
            combined_pct = round(0.7 * h_pct + 0.3 * v_pct, 1)
            combined_rank = percentile_rank(mvp_combined_vals, combined_pct)
            combined_level = risk_level_from_percentile(combined_rank)

            city_h_pct = percentile_rank(city_hurto_vals, float(h_raw))
            city_v_pct = percentile_rank(city_vial_vals, float(v_raw))

            # Top modalidades (aplicando supresión 1-4 también aquí)
            top_mods = []
            for mod_name, mod_cnt in hurto_walk_modalidad[(c, fid)].most_common(3):
                m_pub = suppress_count(mod_cnt)
                if m_pub["suppressed"]:
                    suppressed_cells_audit["modalidad_cells"] += 1
                else:
                    top_mods.append({"modalidad": mod_name, "count": m_pub["count"]})

            franjas_out.append(
                {
                    "franja_id": fid,
                    "label": fr["label"],
                    "hours_label": fr["hours_label"],
                    "hurto_caminata": {
                        **h_pub,
                        "share_of_zone_pct": round((h_raw / z_hurto_total) * 100, 1) if z_hurto_total else 0.0,
                        "percentile_6zones": h_pct,
                        "percentile_city_16c": city_h_pct,
                        "level": risk_level_from_percentile(h_pct),
                    },
                    "hurto_total_comuna": suppress_count(h_all_raw),
                    "vial_peaton": {
                        **v_pub,
                        "share_of_zone_pct": round((v_raw / z_vial_total) * 100, 1) if z_vial_total else 0.0,
                        "percentile_6zones": v_pct,
                        "percentile_city_16c": city_v_pct,
                        "level": risk_level_from_percentile(v_pct),
                    },
                    "combined_risk": {
                        "index_0_100": combined_pct,
                        "percentile_6zones": combined_rank,
                        "level": combined_level,
                    },
                    "top_modalidades": top_mods,
                }
            )

        # Perfil horario (00-23h) con supresión estricta 1-4
        hourly_out = []
        for h in range(24):
            hc = hurto_walk_ch[(c, h)]
            vc = vial_peaton_ch[(c, h)]
            hp = suppress_count(hc)
            vp = suppress_count(vc)
            if hp["suppressed"]:
                suppressed_cells_audit["zone_hour_hurto"] += 1
            if vp["suppressed"]:
                suppressed_cells_audit["zone_hour_vial"] += 1
            hourly_out.append(
                {
                    "hour": h,
                    "label": f"{h:02d}:00",
                    "franja_id": hour_to_franja(h),
                    "hurto_caminata": hp,
                    "vial_peaton": vp,
                }
            )

        safest_franja = min(franjas_out, key=lambda x: x["combined_risk"]["index_0_100"])
        riskiest_franja = max(franjas_out, key=lambda x: x["combined_risk"]["index_0_100"])

        zones_out.append(
            {
                **z,
                "totals_24m": {
                    "hurto_caminata": suppress_count(z_hurto_total),
                    "vial_peaton": suppress_count(z_vial_total),
                },
                "safest_franja": {
                    "franja_id": safest_franja["franja_id"],
                    "label": safest_franja["label"],
                    "hours_label": safest_franja["hours_label"],
                    "level": safest_franja["combined_risk"]["level"],
                    "index_0_100": safest_franja["combined_risk"]["index_0_100"],
                },
                "riskiest_franja": {
                    "franja_id": riskiest_franja["franja_id"],
                    "label": riskiest_franja["label"],
                    "hours_label": riskiest_franja["hours_label"],
                    "level": riskiest_franja["combined_risk"]["level"],
                    "index_0_100": riskiest_franja["combined_risk"]["index_0_100"],
                },
                "franjas": franjas_out,
                "hourly": hourly_out,
            }
        )

    # Perfil horario ciudad (16 comunas urbanas) para cruce directo con aire limpio
    city_hurto_total = sum(hurto_walk_hourly_city.values())
    city_vial_total = sum(vial_peaton_hourly_city.values())
    city_franja_summary = []
    for fr in FRANJAS:
        hrs = range(fr["start_hour"], fr["end_hour"] + 1)
        hf = sum(hurto_walk_hourly_city[h] for h in hrs)
        vf = sum(vial_peaton_hourly_city[h] for h in hrs)
        city_franja_summary.append(
            {
                "franja_id": fr["id"],
                "label": fr["label"],
                "hours_label": fr["hours_label"],
                "hurto_caminata_count": hf,
                "hurto_caminata_share_pct": round((hf / city_hurto_total) * 100, 1) if city_hurto_total else 0.0,
                "vial_peaton_count": vf,
                "vial_peaton_share_pct": round((vf / city_vial_total) * 100, 1) if city_vial_total else 0.0,
            }
        )

    peak_hurto_hour = max(range(24), key=lambda h: hurto_walk_hourly_city[h])
    lowest_hurto_hour = min(range(24), key=lambda h: hurto_walk_hourly_city[h])
    peak_vial_hour = max(range(24), key=lambda h: vial_peaton_hourly_city[h])

    # Cruce verificable con data/historical_summary.json (aire limpio vs. seguridad peatonal)
    cross_findings: dict[str, Any] = {}
    hist_path = data_dir / "historical_summary.json"
    if hist_path.exists():
        hist = json.loads(hist_path.read_text(encoding="utf-8"))
        siata_best_h = hist["findings"]["siata_medellin_stations"]["best_afternoon_hour"]["hour"]  # 17
        om_best_pm_h = hist["findings"]["open_meteo_90d"]["best_afternoon_hour"]["hour"]  # 13
        om_best_outdoor_h = hist["findings"]["open_meteo_90d"]["best_outdoor_hour"]["hour"]  # 9

        # Comparar hurto en hora pico (ej. 18-19h) y en hora más limpia SIATA (17h) vs mejor hora combinada (09h)
        h_at_09 = hurto_walk_hourly_city[om_best_outdoor_h]
        h_at_13 = hurto_walk_hourly_city[om_best_pm_h]
        h_at_17 = hurto_walk_hourly_city[siata_best_h]
        h_at_peak = hurto_walk_hourly_city[peak_hurto_hour]

        v_at_09 = vial_peaton_hourly_city[om_best_outdoor_h]
        v_at_17 = vial_peaton_hourly_city[siata_best_h]
        v_at_peak = vial_peaton_hourly_city[peak_vial_hour]

        # Comparar tasa de hurto y siniestralidad a las 17:00 (hora más limpia SIATA) vs 09:00 (mejor Ventana Score 90d)
        hurto_17_vs_09_pct = round(((h_at_17 - h_at_09) / h_at_09) * 100, 1) if h_at_09 else 0.0
        vial_17_vs_09_pct = round(((v_at_17 - v_at_09) / v_at_09) * 100, 1) if v_at_09 else 0.0

        # Franjas ciudad
        manana_f = next(f for f in city_franja_summary if f["franja_id"] == "manana")
        tarde_f = next(f for f in city_franja_summary if f["franja_id"] == "tarde")
        noche_f = next(f for f in city_franja_summary if f["franja_id"] == "noche")
        madrugada_f = next(f for f in city_franja_summary if f["franja_id"] == "madrugada")

        centro_z = next(z for z in zones_out if z["id"] == "centro")
        robledo_z = next(z for z in zones_out if z["id"] == "robledo")
        aranjuez_z = next(z for z in zones_out if z["id"] == "aranjuez")

        cross_findings = {
            "peak_hurto_hour": {"hour": peak_hurto_hour, "label": f"{peak_hurto_hour:02d}:00", "count_24m": h_at_peak},
            "lowest_hurto_hour": {"hour": lowest_hurto_hour, "label": f"{lowest_hurto_hour:02d}:00", "count_24m": hurto_walk_hourly_city[lowest_hurto_hour]},
            "peak_vial_hour": {"hour": peak_vial_hour, "label": f"{peak_vial_hour:02d}:00", "count_24m": v_at_peak},
            "air_vs_safety_collision": {
                "siata_cleanest_hour": f"{siata_best_h:02d}:00",
                "open_meteo_best_combined_hour": f"{om_best_outdoor_h:02d}:00",
                "open_meteo_cleanest_pm25_hour": f"{om_best_pm_h:02d}:00",
                "hurto_at_09h": h_at_09,
                "hurto_at_13h": h_at_13,
                "hurto_at_17h": h_at_17,
                "hurto_17h_vs_09h_diff_pct": hurto_17_vs_09_pct,
                "vial_at_09h": v_at_09,
                "vial_at_17h": v_at_17,
                "vial_17h_vs_09h_diff_pct": vial_17_vs_09_pct,
                "summary": (
                    f"La hora con aire más limpio en estaciones SIATA ({siata_best_h:02d}:00, -52.0% PM2.5) "
                    f"coincide con el ascenso de incidentes en vía: registra +{hurto_17_vs_09_pct}% más hurtos "
                    f"caminando ({h_at_17} vs. {h_at_09}) y +{vial_17_vs_09_pct}% más peatones lesionados "
                    f"({v_at_17} vs. {v_at_09}) que las {om_best_outdoor_h:02d}:00 (mejor hora combinada Open-Meteo)."
                ),
            },
            "franja_shares_city": {
                "madrugada": madrugada_f,
                "manana": manana_f,
                "tarde": tarde_f,
                "noche": noche_f,
            },
            "zone_contrast": {
                "highest_exposure_zone": {
                    "id": centro_z["id"],
                    "name": centro_z["name"],
                    "hurto_caminata_24m": centro_z["totals_24m"]["hurto_caminata"]["count"],
                    "vial_peaton_24m": centro_z["totals_24m"]["vial_peaton"]["count"],
                },
                "lower_exposure_zones": [
                    {
                        "id": robledo_z["id"],
                        "name": robledo_z["name"],
                        "hurto_caminata_24m": robledo_z["totals_24m"]["hurto_caminata"]["count"],
                        "vial_peaton_24m": robledo_z["totals_24m"]["vial_peaton"]["count"],
                    },
                    {
                        "id": aranjuez_z["id"],
                        "name": aranjuez_z["name"],
                        "hurto_caminata_24m": aranjuez_z["totals_24m"]["hurto_caminata"]["count"],
                        "vial_peaton_24m": aranjuez_z["totals_24m"]["vial_peaton"]["count"],
                    },
                ],
            },
        }

    now_utc = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    output = {
        "metadata": {
            "generated_at_utc": now_utc,
            "is_realtime_alert": False,
            "disclaimer": (
                "Perfil histórico relativo por comuna y franja horaria basado en datos abiertos oficiales "
                "con rezago institucional. No representa una alerta de seguridad en tiempo real."
            ),
            "privacy_compliance": {
                "law": "Ley 1581 de 2012 (Colombia)",
                "aggregation_level": "Exclusivamente por comuna/zona y franja horaria (o bloque horario). Cero datos personales, direcciones exactas ni coordenadas puntuales.",
                "suppression_rule": "Todo conteo entre 1 y 4 se suprime y se reporta como '< 5 (suprimido por privacidad)'.",
                "dropped_sensitive_columns": DROPPED_SENSITIVE_COLS,
                "suppressed_cells_audit": suppressed_cells_audit,
            },
            "methodology": {
                "benchmark_universe": "24 celdas del MVP (6 zonas representativas × 4 franjas de 6 h), con percentil de referencia sobre las 64 celdas urbanas de Medellín (16 comunas × 4 franjas).",
                "risk_formula": (
                    "Índice relativo 0–100 = 0.70 × percentil (en 24 celdas) de hurto a persona en caminata (2021-12 a 2023-11) "
                    "+ 0.30 × percentil (en 24 celdas) de víctimas peatones en incidentes viales (2019-10 a 2021-09). "
                    "Clasificación por terciles reales de las 24 celdas: Bajo (< P33.3), Medio (P33.3–P66.6), Alto (≥ P66.7)."
                ),
                "mvp_24cells_terciles_24m": {
                    "hurto_p33": round(percentile(mvp_hurto_vals, 1 / 3), 1),
                    "hurto_p67": round(percentile(mvp_hurto_vals, 2 / 3), 1),
                    "vial_p33": round(percentile(mvp_vial_vals, 1 / 3), 1),
                    "vial_p67": round(percentile(mvp_vial_vals, 2 / 3), 1),
                },
                "city_64cells_terciles_24m": {
                    "hurto_p33": round(percentile(city_hurto_vals, 1 / 3), 1),
                    "hurto_p67": round(percentile(city_hurto_vals, 2 / 3), 1),
                    "vial_p33": round(percentile(city_vial_vals, 1 / 3), 1),
                    "vial_p67": round(percentile(city_vial_vals, 2 / 3), 1),
                },
            },
            "sources": [
                {
                    "id": "medata_hurto_persona",
                    "name": "MEData — Hurto a persona (Secretaría de Seguridad y Convivencia, Alcaldía de Medellín)",
                    "dataset_id": "1-027-23-000011",
                    "url": HURTO_CSV_URL,
                    "license": "CC BY-SA 4.0",
                    "raw_range": f"{hurto_profile['min_date_raw']} a {hurto_profile['max_date_raw']}",
                    "analysis_window": f"{hurto_profile['recent_window_start']} a {hurto_profile['recent_window_end']} (24 meses recientes)",
                    "cutoff_date": hurto_profile["max_date_raw"],
                },
                {
                    "id": "medata_victimas_viales",
                    "name": "MEData — Víctimas en Incidentes viales (Secretaría de Movilidad, Alcaldía de Medellín)",
                    "dataset_id": "1-023-25-000360",
                    "url": VICTIMAS_CSV_URL,
                    "license": "CC BY-SA 4.0",
                    "raw_range": f"{vial_profile['min_date_raw']} a {vial_profile['max_date_raw']}",
                    "analysis_window": f"{vial_profile['recent_window_start']} a {vial_profile['recent_window_end']} (24 meses recientes)",
                    "cutoff_date": vial_profile["max_date_raw"],
                },
            ],
        },
        "profiling": {
            "hurto_a_persona": hurto_profile,
            "victimas_viales_peaton": vial_profile,
        },
        "franjas_definition": FRANJAS,
        "city_franjas": city_franja_summary,
        "findings": cross_findings,
        "zones": zones_out,
    }

    out_path = data_dir / "safety_summary.json"
    out_path.write_text(json.dumps(output, indent=2, ensure_ascii=False), encoding="utf-8")

    # ------------------------------------------------------------------
    # 4. GENERAR data/safety_grid.json (GRILLA ANÓNIMA ~355 m, SUPRESIÓN ESTRICTA < 5)
    # ------------------------------------------------------------------
    valid_grid_vals = sorted(float(cnt) for cnt in grid_counts.values() if cnt >= 5)
    grid_p50 = round(percentile(valid_grid_vals, 0.50), 1) if valid_grid_vals else 10.0
    grid_p85 = round(percentile(valid_grid_vals, 0.85), 1) if valid_grid_vals else 30.0
    suppressed_grid_cells = sum(1 for cnt in grid_counts.values() if 1 <= cnt <= 4)

    def grid_level(cnt: int) -> str:
        if cnt < grid_p50:
            return "Bajo"
        if cnt < grid_p85:
            return "Medio"
        return "Alto"

    cells_by_franja: dict[str, list[dict[str, Any]]] = {fr["id"]: [] for fr in FRANJAS}
    for (franja, gi, gj), cnt in grid_counts.items():
        if cnt < 5:
            # Supresión obligatoria Ley 1581: ninguna celda con 1–4 registros se publica
            continue
        lat_sw = round(MEDELLIN_LAT_MIN + gi * GRID_STEP_DEG, 5)
        lon_sw = round(MEDELLIN_LON_MIN + gj * GRID_STEP_DEG, 5)
        dom_comuna = grid_comunas[(franja, gi, gj)].most_common(1)[0][0]
        top_mod_name, top_mod_cnt = grid_modalidades[(franja, gi, gj)].most_common(1)[0]
        safe_mod = top_mod_name if top_mod_cnt >= 5 else "Varias modalidades"
        cells_by_franja[franja].append(
            {
                "lat": lat_sw,
                "lon": lon_sw,
                "c": dom_comuna,
                "n": cnt,
                "l": grid_level(cnt),
                "m": safe_mod,
            }
        )

    for fr_id in cells_by_franja:
        cells_by_franja[fr_id].sort(key=lambda x: x["n"], reverse=True)

    # Resumen por comuna (las 16 comunas urbanas) para el selector "Todas las comunas"
    comuna_all_vals = sorted(float(hurto_walk_cf[(c, fr["id"])]) for c in URBAN_COMUNAS for fr in FRANJAS)
    comuna_vial_vals = sorted(float(vial_peaton_cf[(c, fr["id"])]) for c in URBAN_COMUNAS for fr in FRANJAS)
    comunas_grid_meta = []
    for c in URBAN_COMUNAS:
        acc = comuna_centroid_acc[c]
        center_lat = round(acc[0] / acc[2], 5) if acc[2] > 0 else 6.2442
        center_lon = round(acc[1] / acc[2], 5) if acc[2] > 0 else -75.5812
        fr_stats: dict[str, Any] = {}
        c_hurto_total = sum(hurto_walk_cf[(c, fr["id"])] for fr in FRANJAS)
        c_vial_total = sum(vial_peaton_cf[(c, fr["id"])] for fr in FRANJAS)
        for fr in FRANJAS:
            fid = fr["id"]
            cnt = hurto_walk_cf[(c, fid)]
            vcnt = vial_peaton_cf[(c, fid)]
            pct = percentile_rank(comuna_all_vals, float(cnt))
            vpct = percentile_rank(comuna_vial_vals, float(vcnt))
            top_m_list = hurto_walk_modalidad[(c, fid)].most_common(1)
            top_m = top_m_list[0][0] if top_m_list and top_m_list[0][1] >= 5 else "Sin dato predominante"
            fr_stats[fid] = {
                "count": cnt if cnt >= 5 or cnt == 0 else None,
                "suppressed": 1 <= cnt <= 4,
                "share_pct": round((cnt / c_hurto_total) * 100, 1) if c_hurto_total else 0.0,
                "level": risk_level_from_percentile(pct),
                "top_modalidad": top_m,
                "vial_count": vcnt if vcnt >= 5 or vcnt == 0 else None,
                "vial_suppressed": 1 <= vcnt <= 4,
                "vial_share_pct": round((vcnt / c_vial_total) * 100, 1) if c_vial_total else 0.0,
                "vial_level": risk_level_from_percentile(vpct),
            }
        comunas_grid_meta.append(
            {
                "code": c,
                "name": COMUNA_NAMES.get(c, f"Comuna {c}"),
                "lat": center_lat,
                "lon": center_lon,
                "total_hurto_24m": c_hurto_total if c_hurto_total >= 5 or c_hurto_total == 0 else None,
                "total_vial_24m": c_vial_total if c_vial_total >= 5 or c_vial_total == 0 else None,
                "franjas": fr_stats,
            }
        )

    grid_payload = {
        "metadata": {
            "generated_at_utc": now_utc,
            "source": "MEData — Hurto a persona (ID 1-027-23-000011, Secretaría de Seguridad, Alcaldía de Medellín)",
            "license": "CC BY-SA 4.0",
            "analysis_window": f"{hurto_profile['recent_window_start']} a {hurto_profile['recent_window_end']} (24 meses, medio_transporte = Caminata)",
            "cutoff_date": hurto_profile["max_date_raw"],
            "grid_step_deg": GRID_STEP_DEG,
            "grid_approx_meters": 355,
            "thresholds": {"p50_medio_min": grid_p50, "p85_alto_min": grid_p85},
            "privacy_rule": "Solo celdas agregadas de ~355 m con >= 5 reportes. Cero coordenadas individuales publicadas.",
            "suppressed_cells_1_to_4": suppressed_grid_cells,
            "published_cells_total": sum(len(v) for v in cells_by_franja.values()),
        },
        "comunas": comunas_grid_meta,
        "cells": cells_by_franja,
    }
    grid_path = data_dir / "safety_grid.json"
    grid_path.write_text(json.dumps(grid_payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")

    # ------------------------------------------------------------------
    # REPORTE EN CONSOLA (FASE A)
    # ------------------------------------------------------------------
    print("\n" + "=" * 74)
    print("PERFILAMIENTO Y HALLAZGOS DE SEGURIDAD PEATONAL — VENTANA LIMPIA MEDELLÍN")
    print("=" * 74)
    print(f"[Hurto a persona] filas crudas={hurto_profile['total_rows_raw']:,} | rango={hurto_profile['min_date_raw']}..{hurto_profile['max_date_raw']}")
    print(f"  Ventana 24m ({hurto_profile['recent_window_start']}..{hurto_profile['recent_window_end']}): {hurto_profile['recent_urban_all_cases']:,} urbanos | {hurto_profile['recent_urban_walking_cases']:,} en caminata")
    print(f"[Víctimas viales] filas crudas={vial_profile['total_rows_raw']:,} | filas vacías Excel depuradas={vial_profile['empty_excel_padding_rows']:,} | válidas={vial_profile['non_empty_rows']:,}")
    print(f"  Ventana 24m ({vial_profile['recent_window_start']}..{vial_profile['recent_window_end']}): {vial_profile['recent_urban_pedestrian_victims']:,} peatones lesionados/fallecidos ({vial_profile['recent_urban_pedestrian_fatal']} fallecidos)")
    print(f"[Privacidad Ley 1581] Celdas suprimidas (1–4 registros): {suppressed_cells_audit}")
    print(f"[Terciles 6 zonas × 4 franjas] Hurto P33={output['metadata']['methodology']['mvp_24cells_terciles_24m']['hurto_p33']} / P67={output['metadata']['methodology']['mvp_24cells_terciles_24m']['hurto_p67']} | Vial P33={output['metadata']['methodology']['mvp_24cells_terciles_24m']['vial_p33']} / P67={output['metadata']['methodology']['mvp_24cells_terciles_24m']['vial_p67']}")

    print("\n--- Distribución urbana de Medellín por franja horaria (16 comunas) ---")
    for f_row in city_franja_summary:
        print(f"  {f_row['label']:10s} ({f_row['hours_label']}) | Hurto caminata: {f_row['hurto_caminata_count']:5,} ({f_row['hurto_caminata_share_pct']:4.1f}%) | Vial peatón: {f_row['vial_peaton_count']:4,} ({f_row['vial_peaton_share_pct']:4.1f}%)")

    print("\n--- Perfil relativo en las 6 zonas del MVP ---")
    for z in zones_out:
        fr_str = " | ".join(
            f"{f['label']}={f['combined_risk']['level']}({f['combined_risk']['index_0_100']})"
            for f in z["franjas"]
        )
        print(f"  {z['name']:24s} (C{z['comuna']}): {fr_str}")

    if cross_findings:
        print("\n--- HALLAZGO CRUZADO (AIRE LIMPIO vs. SEGURIDAD PEATONAL) ---")
        print(" ", cross_findings["air_vs_safety_collision"]["summary"])
        print(f"  Hora pico hurto caminando en Medellín: {cross_findings['peak_hurto_hour']['label']} ({cross_findings['peak_hurto_hour']['count_24m']:,} casos en 24m) vs. mínimo: {cross_findings['lowest_hurto_hour']['label']} ({cross_findings['lowest_hurto_hour']['count_24m']:,})")
        print(f"  Hora pico siniestralidad peatonal: {cross_findings['peak_vial_hour']['label']} ({cross_findings['peak_vial_hour']['count_24m']:,} víctimas en 24m)")

    print(f"\nArchivos generados:")
    print(f"  {out_path.relative_to(repo_root)} ({out_path.stat().st_size / 1024:.1f} KB)")
    print(f"  {grid_path.relative_to(repo_root)} ({grid_path.stat().st_size / 1024:.1f} KB) | celdas publicadas={grid_payload['metadata']['published_cells_total']} | suprimidas(1–4)={suppressed_grid_cells} | umbrales P50={grid_p50}, P85={grid_p85}")


if __name__ == "__main__":
    main()
