"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import {
  Activity,
  Clock,
  CloudRain,
  Footprints,
  Layers,
  MapPin,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Wind,
} from "lucide-react";
import {
  evaluateTrafficLight,
  findBestBalancedWindow2h,
  getSafetyFranjaForHour,
} from "@/lib/air-metrics";
import type {
  AirStatusResponse,
  ComunasGeoJson,
  FranjaId,
  HistoricalSummary,
  RiskLevel,
  SafetyGridCell,
  SafetyGridComunaMeta,
  SafetyGridData,
  SafetySummary,
  SiataStation,
  ZoneForecast,
} from "@/lib/types";

export interface UrbanAtlasProps {
  airStatus: AirStatusResponse;
  historical: HistoricalSummary;
  safetySummary: SafetySummary;
  safetyGrid: SafetyGridData;
  comunasGeoJson: ComunasGeoJson;
  initialFranja: FranjaId;
  selectedZoneId: string;
  onSelectZone: (zoneId: string) => void;
}

type AtlasLayer = "integrated" | "safety_grid" | "siata_stations";
type WindowMode = "balanced" | "air_weather";

const FRANJAS: Array<{ id: FranjaId; label: string; short: string }> = [
  { id: "madrugada", label: "Madrugada", short: "Mad." },
  { id: "manana", label: "Mañana", short: "Mañ." },
  { id: "tarde", label: "Tarde", short: "Tar." },
  { id: "noche", label: "Noche", short: "Noc." },
];

const URBAN_COMUNAS = new Set([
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

function safetyPalette(level: RiskLevel): { fill: string; badge: string; bar: string } {
  if (level === "Bajo") {
    return { fill: "#0d9488", badge: "bg-teal-100 text-teal-900", bar: "bg-teal-500" };
  }
  if (level === "Medio") {
    return { fill: "#f59e0b", badge: "bg-amber-100 text-amber-900", bar: "bg-amber-500" };
  }
  return { fill: "#e11d48", badge: "bg-rose-100 text-rose-900", bar: "bg-rose-500" };
}

function siataColor(pm25: number): string {
  if (pm25 <= 15) return "#059669";
  if (pm25 <= 20) return "#f59e0b";
  if (pm25 <= 24) return "#f97316";
  return "#dc2626";
}

function findNearestZone(lat: number, lon: number, zones: ZoneForecast[]): ZoneForecast {
  let best = zones[0];
  let bestD2 = Infinity;
  for (const z of zones) {
    const d2 = (z.lat - lat) ** 2 + (z.lon - lon) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = z;
    }
  }
  return best;
}

function findNearestSiata(lat: number, lon: number, stations: SiataStation[]): SiataStation {
  let best = stations[0];
  let bestD2 = Infinity;
  for (const s of stations) {
    const d2 = (s.lat - lat) ** 2 + (s.lon - lon) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = s;
    }
  }
  return best;
}

function createFocusPinIcon(): L.DivIcon {
  return L.divIcon({
    className: "atlas-focus-pin",
    html: `<div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;">
      <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(15,23,42,0.22);"></span>
      <span style="width:12px;height:12px;border-radius:9999px;background:#0f172a;border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.45);"></span>
    </div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

function createZoneWeatherBadgeIcon(zone: ZoneForecast, isSelected: boolean): L.DivIcon {
  const bg = isSelected ? "#0f172a" : "#ffffff";
  const fg = isSelected ? "#ffffff" : "#0f172a";
  const sub = isSelected ? "#34d399" : "#0284c7";
  const border = isSelected ? "#10b981" : "#cbd5e1";
  const shortName = zone.name.split(" / ")[0];
  return L.divIcon({
    className: "atlas-zone-pill",
    html: `<div style="display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:9999px;background:${bg};color:${fg};border:1.5px solid ${border};box-shadow:0 3px 10px rgba(15,23,42,0.16);white-space:nowrap;font-family:ui-sans-serif,system-ui,sans-serif;cursor:pointer;">
      <span style="font-size:10.5px;font-weight:800;">${shortName}</span>
      <span style="font-size:10px;font-weight:700;color:${sub};font-variant-numeric:tabular-nums;">${zone.current.outdoor_score} · ${zone.current.precipitation_probability}%💧</span>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [48, 13],
  });
}

function createSiataStationIcon(station: SiataStation, isSelected: boolean): L.DivIcon {
  const color = siataColor(station.pm2_5_mean);
  const ring = isSelected ? "0 0 0 4px rgba(15,23,42,0.28)" : "0 2px 8px rgba(15,23,42,0.22)";
  return L.divIcon({
    className: "atlas-siata-pin",
    html: `<div style="display:inline-flex;align-items:center;gap:5px;padding:3px 7px;border-radius:8px;background:#ffffff;border:2px solid ${color};box-shadow:${ring};white-space:nowrap;font-family:ui-sans-serif,system-ui,sans-serif;cursor:pointer;">
      <span style="width:7px;height:7px;border-radius:9999px;background:${color};flex-shrink:0;"></span>
      <span style="font-size:10px;font-weight:800;color:#0f172a;">${station.short_name}</span>
      <span style="font-size:10px;font-weight:900;color:${color};font-variant-numeric:tabular-nums;">${station.pm2_5_mean}</span>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [52, 14],
  });
}

export default function SafetyGridMapCanvas({
  airStatus,
  historical,
  safetySummary,
  safetyGrid,
  comunasGeoJson,
  initialFranja,
  selectedZoneId,
  onSelectZone,
}: UrbanAtlasProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const gridLayerRef = useRef<L.LayerGroup | null>(null);
  const overlayLayerRef = useRef<L.LayerGroup | null>(null);
  const comunaLayerRef = useRef<L.GeoJSON | null>(null);
  const focusPinRef = useRef<L.Marker | null>(null);

  const [layer, setLayer] = useState<AtlasLayer>("integrated");
  const [franja, setFranja] = useState<FranjaId>(initialFranja);
  const [windowMode, setWindowMode] = useState<WindowMode>("balanced");
  const [selectedComuna, setSelectedComuna] = useState<string>("ALL");
  const [selectedCell, setSelectedCell] = useState<SafetyGridCell | null>(null);
  const [selectedSiata, setSelectedSiata] = useState<SiataStation | null>(null);
  const [focusCoords, setFocusCoords] = useState<[number, number]>([6.2518, -75.5636]);
  const [locating, setLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);

  const step = safetyGrid.metadata.grid_step_deg;

  const comunaByCode = useMemo(() => {
    const map: Record<string, SafetyGridComunaMeta> = {};
    for (const c of safetyGrid.comunas) map[c.code] = c;
    return map;
  }, [safetyGrid.comunas]);

  const activeCells = useMemo(() => {
    const list = safetyGrid.cells[franja] ?? [];
    if (selectedComuna === "ALL") return list;
    return list.filter((cell) => cell.c === selectedComuna);
  }, [safetyGrid.cells, franja, selectedComuna]);

  const activeCellAtFocus = useMemo(() => {
    const [fLat, fLon] = focusCoords;
    const exact = (safetyGrid.cells[franja] ?? []).find(
      (cell) => fLat >= cell.lat && fLat <= cell.lat + step && fLon >= cell.lon && fLon <= cell.lon + step
    );
    if (exact) return exact;
    if (selectedCell && (selectedComuna === "ALL" || selectedCell.c === selectedComuna)) {
      return (
        (safetyGrid.cells[franja] ?? []).find(
          (cell) => cell.lat === selectedCell.lat && cell.lon === selectedCell.lon
        ) ?? null
      );
    }
    return null;
  }, [focusCoords, safetyGrid.cells, franja, step, selectedCell, selectedComuna]);

  const inspectedComunaCode = useMemo(() => {
    if (activeCellAtFocus) return activeCellAtFocus.c;
    if (selectedComuna !== "ALL") return selectedComuna;
    const z = airStatus.zones.find((item) => item.id === selectedZoneId);
    return z?.comuna ?? "10";
  }, [activeCellAtFocus, selectedComuna, airStatus.zones, selectedZoneId]);

  const inspectedComuna = comunaByCode[inspectedComunaCode] ?? safetyGrid.comunas[9];
  const inspectedComunaFranja = inspectedComuna?.franjas[franja];

  const linkedWeatherZone = useMemo(() => {
    const exactZone = airStatus.zones.find((z) => z.comuna === inspectedComunaCode);
    if (exactZone) return exactZone;
    return findNearestZone(focusCoords[0], focusCoords[1], airStatus.zones);
  }, [airStatus.zones, inspectedComunaCode, focusCoords]);

  const linkedZoneSafety = useMemo(
    () => safetySummary.zones.find((z) => z.id === linkedWeatherZone.id) ?? safetySummary.zones[0],
    [safetySummary.zones, linkedWeatherZone.id]
  );

  const balancedWindow = useMemo(
    () => findBestBalancedWindow2h(linkedWeatherZone.next24h, linkedZoneSafety),
    [linkedWeatherZone.next24h, linkedZoneSafety]
  );

  const airWindowSafety = useMemo(() => {
    const startH = Number(linkedWeatherZone.bestWindow2h.startTime.slice(11, 13));
    return getSafetyFranjaForHour(linkedZoneSafety, startH);
  }, [linkedWeatherZone.bestWindow2h.startTime, linkedZoneSafety]);

  const displayedWindow = windowMode === "balanced" ? balancedWindow : linkedWeatherZone.bestWindow2h;
  const displayedWindowScore =
    windowMode === "balanced" ? balancedWindow.balancedScore : linkedWeatherZone.bestWindow2h.avgScore;
  const displayedWindowSafetyLevel: RiskLevel =
    windowMode === "balanced" ? balancedWindow.safetyLevel : airWindowSafety.combined_risk.level;

  const nearestSiata = useMemo(() => {
    if (selectedSiata) return selectedSiata;
    return findNearestSiata(focusCoords[0], focusCoords[1], historical.siata_medellin.stations);
  }, [selectedSiata, focusCoords, historical.siata_medellin.stations]);

  // Inicializar Leaflet sobre OpenStreetMap abierto (sin API key)
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [6.2518, -75.572],
      zoom: 12,
      minZoom: 11,
      maxZoom: 16,
      zoomControl: false,
      preferCanvas: true,
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> · Open-Meteo · SIATA · MEData',
      maxZoom: 19,
    }).addTo(map);

    const urbanGeo = {
      type: "FeatureCollection" as const,
      features: comunasGeoJson.features.filter((f) => URBAN_COMUNAS.has(f.properties.comuna)),
    };

    const comunaGeoLayer = L.geoJSON(urbanGeo as unknown as GeoJSON.GeoJsonObject, {
      style: {
        color: "#64748b",
        weight: 1.1,
        opacity: 0.55,
        fillColor: "#f8fafc",
        fillOpacity: 0.04,
      },
      onEachFeature: (feature, fLayer) => {
        const props = feature.properties as { comuna?: string } | undefined;
        const code = props?.comuna;
        if (!code) return;
        fLayer.on("click", (ev) => {
          const latlng = (ev as L.LeafletMouseEvent).latlng;
          setSelectedComuna(code);
          setSelectedCell(null);
          setSelectedSiata(null);
          setFocusCoords([latlng.lat, latlng.lng]);
          setLocationNotice(null);
          const matchZ = airStatus.zones.find((z) => z.comuna === code);
          if (matchZ) onSelectZone(matchZ.id);
        });
      },
    }).addTo(map);

    const gridLayer = L.layerGroup().addTo(map);
    const overlayLayer = L.layerGroup().addTo(map);
    const pin = L.marker([6.2518, -75.5636], {
      icon: createFocusPinIcon(),
      zIndexOffset: 500,
    }).addTo(map);

    mapRef.current = map;
    comunaLayerRef.current = comunaGeoLayer;
    gridLayerRef.current = gridLayer;
    overlayLayerRef.current = overlayLayer;
    focusPinRef.current = pin;

    return () => {
      map.remove();
      mapRef.current = null;
      comunaLayerRef.current = null;
      gridLayerRef.current = null;
      overlayLayerRef.current = null;
      focusPinRef.current = null;
    };
  }, [comunasGeoJson, airStatus.zones, onSelectZone]);

  useEffect(() => {
    const geo = comunaLayerRef.current;
    if (!geo) return;
    geo.setStyle((feature) => {
      const code = (feature?.properties as { comuna?: string } | undefined)?.comuna;
      const isFocused = code === inspectedComunaCode;
      return {
        color: isFocused ? "#0f172a" : "#64748b",
        weight: isFocused ? 2.2 : 1,
        opacity: isFocused ? 0.9 : 0.45,
        fillColor: isFocused ? "#0ea5e9" : "#94a3b8",
        fillOpacity: isFocused ? 0.06 : 0.01,
      };
    });
  }, [inspectedComunaCode]);

  useEffect(() => {
    const gridLayer = gridLayerRef.current;
    const overlayLayer = overlayLayerRef.current;
    if (!gridLayer || !overlayLayer) return;

    gridLayer.clearLayers();
    overlayLayer.clearLayers();

    if (layer === "integrated" || layer === "safety_grid") {
      const opacityFactor = layer === "integrated" ? 0.44 : 0.64;
      for (const cell of activeCells) {
        const pal = safetyPalette(cell.l);
        const isActiveCell =
          activeCellAtFocus && activeCellAtFocus.lat === cell.lat && activeCellAtFocus.lon === cell.lon;

        const rect = L.rectangle(
          [
            [cell.lat, cell.lon],
            [cell.lat + step, cell.lon + step],
          ],
          {
            color: isActiveCell ? "#0f172a" : "#ffffff",
            weight: isActiveCell ? 2 : 0.45,
            opacity: isActiveCell ? 0.95 : 0.5,
            fillColor: pal.fill,
            fillOpacity: isActiveCell ? 0.78 : opacityFactor,
          }
        );

        rect.on("click", () => {
          setSelectedCell(cell);
          setSelectedSiata(null);
          setFocusCoords([cell.lat + step / 2, cell.lon + step / 2]);
          setLocationNotice(null);
          const matchZ = airStatus.zones.find((z) => z.comuna === cell.c);
          if (matchZ) onSelectZone(matchZ.id);
        });

        rect.bindTooltip(
          `<div style="font-size:11px;line-height:1.3"><strong>${comunaByCode[cell.c]?.name ?? "Comuna " + cell.c}</strong><br/>${cell.n} reportes · ${cell.l} · ${cell.m}</div>`,
          { direction: "top", sticky: true, opacity: 0.96 }
        );
        rect.addTo(gridLayer);
      }
    }

    if (layer === "integrated") {
      for (const z of airStatus.zones) {
        const isSel = z.id === linkedWeatherZone.id;
        const marker = L.marker([z.lat, z.lon], {
          icon: createZoneWeatherBadgeIcon(z, isSel),
          zIndexOffset: isSel ? 750 : 650,
        });
        marker.on("click", () => {
          setSelectedComuna(z.comuna);
          setSelectedCell(null);
          setSelectedSiata(null);
          setFocusCoords([z.lat, z.lon]);
          onSelectZone(z.id);
          mapRef.current?.flyTo([z.lat, z.lon], 13, { duration: 0.6 });
        });
        marker.addTo(overlayLayer);
      }
    }

    if (layer === "siata_stations") {
      for (const st of historical.siata_medellin.stations) {
        const col = siataColor(st.pm2_5_mean);
        const isSel = nearestSiata.code === st.code;

        L.circle([st.lat, st.lon], {
          radius: 420 + st.pm2_5_mean * 38,
          color: col,
          weight: isSel ? 2.5 : 1.5,
          fillColor: col,
          fillOpacity: isSel ? 0.28 : 0.16,
          interactive: false,
        }).addTo(overlayLayer);

        const stMarker = L.marker([st.lat, st.lon], {
          icon: createSiataStationIcon(st, isSel),
          zIndexOffset: isSel ? 800 : 700,
        });
        stMarker.on("click", () => {
          setSelectedSiata(st);
          setSelectedCell(null);
          setFocusCoords([st.lat, st.lon]);
          const nearestZ = findNearestZone(st.lat, st.lon, airStatus.zones);
          onSelectZone(nearestZ.id);
          mapRef.current?.flyTo([st.lat, st.lon], 13, { duration: 0.6 });
        });
        stMarker.addTo(overlayLayer);
      }
    }
  }, [
    layer,
    activeCells,
    activeCellAtFocus,
    step,
    comunaByCode,
    airStatus.zones,
    linkedWeatherZone.id,
    historical.siata_medellin.stations,
    nearestSiata.code,
    onSelectZone,
  ]);

  useEffect(() => {
    if (focusPinRef.current) focusPinRef.current.setLatLng(focusCoords);
  }, [focusCoords]);

  const handleComunaSelect = (code: string) => {
    setSelectedComuna(code);
    setSelectedSiata(null);
    setLocationNotice(null);
    if (code === "ALL") {
      setSelectedCell(null);
      mapRef.current?.flyTo([6.2518, -75.572], 12, { duration: 0.65 });
      return;
    }
    const meta = comunaByCode[code];
    const matchZ = airStatus.zones.find((z) => z.comuna === code);
    if (matchZ) onSelectZone(matchZ.id);
    if (meta) {
      setSelectedCell(null);
      setFocusCoords([meta.lat, meta.lon]);
      mapRef.current?.flyTo([meta.lat, meta.lon], 14, { duration: 0.7 });
    }
  };

  const handleLocateMe = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationNotice("Sin soporte de ubicación; haz clic en cualquier cuadrante.");
      return;
    }
    setLocating(true);
    setLocationNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude, longitude } = pos.coords;
        if (latitude < 6.14 || latitude > 6.35 || longitude < -75.68 || longitude > -75.5) {
          setLocationNotice("Ubicación fuera de Medellín; haz clic en cualquier comuna del mapa.");
          return;
        }
        setFocusCoords([latitude, longitude]);
        setSelectedSiata(null);
        mapRef.current?.flyTo([latitude, longitude], 14, { duration: 0.75 });
        const nearZ = findNearestZone(latitude, longitude, airStatus.zones);
        onSelectZone(nearZ.id);

        const matchCell = (safetyGrid.cells[franja] ?? []).find(
          (c) => latitude >= c.lat && latitude <= c.lat + step && longitude >= c.lon && longitude <= c.lon + step
        );
        if (matchCell) {
          setSelectedCell(matchCell);
          setSelectedComuna(matchCell.c);
        } else {
          setSelectedCell(null);
          setLocationNotice("Cuadrante con < 5 reportes en esta franja (suprimido por Ley 1581).");
        }
      },
      () => {
        setLocating(false);
        setLocationNotice("Permiso denegado; haz clic en cualquier zona del mapa.");
      },
      { enableHighAccuracy: false, timeout: 7000 }
    );
  };

  const airLight = evaluateTrafficLight(linkedWeatherZone.current);
  const currentSafetyLevel: RiskLevel = activeCellAtFocus?.l ?? inspectedComunaFranja?.level ?? "Medio";
  const safetyPal = safetyPalette(currentSafetyLevel);
  const franjaMeta = FRANJAS.find((f) => f.id === franja) ?? FRANJAS[1];

  const unifiedVerdict = useMemo(() => {
    if (airLight.level === "green" && currentSafetyLevel === "Bajo") {
      return { label: "Favorable", tone: "bg-emerald-500/20 text-emerald-200 border-emerald-400/30" };
    }
    if (airLight.level === "red" || currentSafetyLevel === "Alto") {
      return { label: "Precaución", tone: "bg-rose-500/20 text-rose-200 border-rose-400/30" };
    }
    return { label: "Intermedia", tone: "bg-amber-500/20 text-amber-200 border-amber-400/30" };
  }, [airLight.level, currentSafetyLevel]);

  const maxComunaHurto = useMemo(() => {
    if (!inspectedComuna) return 1;
    return Math.max(1, ...FRANJAS.map((f) => inspectedComuna.franjas[f.id]?.count ?? 0));
  }, [inspectedComuna]);

  // Recomendación de 1 sola frase (<= 15 palabras)
  const { precipitation_probability: curRainProb, uv_index: curUv } = linkedWeatherZone.current;
  const shortRecommendation = useMemo(() => {
    if (curRainProb >= 65 && currentSafetyLevel === "Alto") {
      return "Lluvia probable y riesgo peatonal alto; prefiere transporte o la mejor ventana.";
    }
    if (currentSafetyLevel === "Alto") {
      return "Aire manejable, pero riesgo peatonal alto; usa vías concurridas o cambia franja.";
    }
    if (curRainProb >= 65) {
      return "Aire limpio, pero lluvia muy probable ahora; lleva impermeable o espera.";
    }
    if (curUv >= 8) {
      return "Radiación UV muy alta; usa bloqueador FPS 50+ y busca sombra.";
    }
    return "Condición favorable para caminar manteniendo precaución habitual en vía pública.";
  }, [curRainProb, curUv, currentSafetyLevel]);

  return (
    <section
      aria-label="Atlas Urbano Interactivo de Ventana Limpia Medellín"
      className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm"
    >
      {/* UNA sola barra de controles compacta (responsive sin scroll horizontal en 375px) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-900 px-3 py-2.5 text-white sm:px-4">
        {/* Capas */}
        <div className="inline-flex rounded-xl bg-white/10 p-0.5 text-[11px] sm:text-xs">
          <button
            type="button"
            onClick={() => setLayer("integrated")}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold transition ${
              layer === "integrated" ? "bg-emerald-500 text-slate-950" : "text-slate-200 hover:text-white"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Integrada
          </button>
          <button
            type="button"
            onClick={() => setLayer("safety_grid")}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold transition ${
              layer === "safety_grid" ? "bg-white text-slate-950" : "text-slate-200 hover:text-white"
            }`}
          >
            <Footprints className="h-3.5 w-3.5" />
            Seguridad 355m
          </button>
          <button
            type="button"
            onClick={() => setLayer("siata_stations")}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold transition ${
              layer === "siata_stations" ? "bg-sky-400 text-slate-950" : "text-slate-200 hover:text-white"
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            SIATA PM2.5
          </button>
        </div>

        {/* Comuna + Ubicarme + Franja */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrar por comuna"
            value={selectedComuna}
            onChange={(e) => handleComunaSelect(e.target.value)}
            className="max-w-[180px] rounded-lg border border-white/15 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-white focus:border-emerald-400 focus:outline-none sm:max-w-none"
          >
            <option value="ALL">Todas las comunas (16)</option>
            {safetyGrid.comunas.map((c) => (
              <option key={c.code} value={c.code}>
                C{c.code} · {c.name}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-lg bg-white/10 p-0.5 text-[11px]">
            {FRANJAS.map((opt) => {
              const active = opt.id === franja;
              const isNow = opt.id === initialFranja;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setFranja(opt.id);
                    setLocationNotice(null);
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold transition ${
                    active ? "bg-white text-slate-950" : "text-slate-200 hover:text-white"
                  }`}
                >
                  {isNow && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
                  <span className="sm:hidden">{opt.short}</span>
                  <span className="hidden sm:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locating}
            title="Consultar mi ubicación (solo local en el navegador)"
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30 disabled:opacity-60"
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>{locating ? "..." : "Ubicarme"}</span>
          </button>
        </div>
      </div>

      {locationNotice && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-950">{locationNotice}</div>
      )}

      {/* Split-Screen: Mapa OSM (Izquierda) + Panel unificado del sector (Derecha) */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="atlas-clean-tiles relative h-[340px] w-full bg-slate-100 sm:h-[460px] lg:col-span-7 lg:h-[560px] xl:col-span-8">
          <div ref={mapContainerRef} className="h-full w-full z-0" />

          {/* Leyenda ultra-compacta */}
          <div className="pointer-events-auto absolute bottom-2.5 left-2.5 z-[450] rounded-lg border border-slate-200/90 bg-white/95 px-2.5 py-1.5 text-[10.5px] shadow-sm backdrop-blur-xs">
            {layer === "siata_stations" ? (
              <div className="flex flex-wrap items-center gap-2.5 font-medium text-slate-700">
                <span className="font-bold text-slate-900">SIATA (µg/m³):</span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#059669]" /> ≤15
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#f59e0b]" /> 15–20
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#dc2626]" /> &gt;24
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5 font-medium text-slate-700">
                <span className="font-bold text-slate-900">{franjaMeta.label}:</span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-xs bg-[#0d9488]" /> Bajo
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-xs bg-[#f59e0b]" /> Medio
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-xs bg-[#e11d48]" /> Alto
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Panel derecho unificado (absorbe Semáforo de hoy + Mejor ventana + Seguridad peatonal) */}
        <aside className="flex flex-col justify-between border-t border-slate-200 bg-white p-4 lg:col-span-5 lg:border-t-0 lg:border-l xl:col-span-4">
          <div className="space-y-3.5">
            {/* Encabezado compacto con veredicto y Mejor ventana 24h con switch */}
            <div className="rounded-xl bg-slate-900 p-3.5 text-white">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {activeCellAtFocus
                      ? `Cuadrante ~355m · Comuna ${inspectedComuna?.code}`
                      : `Comuna ${inspectedComuna?.code ?? "10"} · ${linkedWeatherZone.name.split(" / ")[0]}`}
                  </p>
                  <h2 className="truncate text-base font-extrabold text-white">
                    {inspectedComuna?.name ?? "La Candelaria (Centro)"}
                  </h2>
                </div>
                <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${unifiedVerdict.tone}`}>
                  {unifiedVerdict.label}
                </span>
              </div>

              {/* Mejor ventana 24 h + mini-switch Balance vs Solo Aire+Clima */}
              <div className="mt-3 rounded-lg bg-white/10 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300">
                    <Clock className="h-3.5 w-3.5 text-emerald-400" />
                    Mejor ventana 24 h
                  </span>
                  <div className="inline-flex rounded-md bg-slate-950/60 p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setWindowMode("balanced")}
                      className={`rounded px-1.5 py-0.5 font-semibold transition ${
                        windowMode === "balanced" ? "bg-emerald-500 text-slate-950" : "text-slate-300 hover:text-white"
                      }`}
                    >
                      + Seguridad
                    </button>
                    <button
                      type="button"
                      onClick={() => setWindowMode("air_weather")}
                      className={`rounded px-1.5 py-0.5 font-semibold transition ${
                        windowMode === "air_weather" ? "bg-white text-slate-950" : "text-slate-300 hover:text-white"
                      }`}
                    >
                      Aire+Clima
                    </button>
                  </div>
                </div>

                <div className="mt-1.5 flex items-baseline justify-between gap-2 tabular-nums">
                  <span className="text-base font-black text-emerald-300">
                    {displayedWindow.dayLabel} {displayedWindow.startLabel}–{displayedWindow.endLabel}
                  </span>
                  <span className="text-xs font-bold text-white">
                    {displayedWindowScore}/100 · {displayedWindow.avgPm25} µg/m³
                  </span>
                </div>

                {displayedWindowSafetyLevel === "Alto" && (
                  <p className="mt-1 text-[10.5px] text-amber-300">
                    ⚠ Aire favorable, pero riesgo peatonal relativo Alto en esa franja.
                  </p>
                )}
              </div>
            </div>

            {/* Cuadrícula 2×2 ultra-limpia (solo cifra principal + micro-etiqueta) */}
            <div className="grid grid-cols-2 gap-2 tabular-nums">
              <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                  <span>Aire ahora</span>
                  <Wind className="h-3.5 w-3.5 text-emerald-600" />
                </div>
                <p className="mt-0.5 text-lg font-black text-slate-900">
                  {linkedWeatherZone.current.pm2_5} <span className="text-[11px] font-normal text-slate-500">µg/m³</span>
                </p>
                <p className="truncate text-[10.5px] text-slate-600">
                  ICA {linkedWeatherZone.current.ica.category} · SIATA {nearestSiata.pm2_5_mean}
                </p>
              </div>

              <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                  <span>Clima ahora</span>
                  <CloudRain className="h-3.5 w-3.5 text-sky-600" />
                </div>
                <p className="mt-0.5 text-lg font-black text-sky-700">
                  {linkedWeatherZone.current.precipitation_probability}%{" "}
                  <span className="text-[11px] font-normal text-slate-500">lluvia</span>
                </p>
                <p className="flex items-center gap-1.5 text-[10.5px] text-slate-600">
                  <span>{linkedWeatherZone.current.temperature_2m}°C</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-0.5 text-amber-700">
                    <Sun className="h-3 w-3" /> UV {linkedWeatherZone.current.uv_index}
                  </span>
                </p>
              </div>

              <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                  <span>{activeCellAtFocus ? "Hurto 355m" : "Hurto comuna"}</span>
                  <Footprints className="h-3.5 w-3.5 text-rose-600" />
                </div>
                <div className="mt-0.5 flex items-baseline justify-between gap-1">
                  <p className="text-lg font-black text-slate-900">
                    {activeCellAtFocus
                      ? activeCellAtFocus.n
                      : inspectedComunaFranja?.suppressed
                        ? "<5"
                        : (inspectedComunaFranja?.count ?? 0).toLocaleString("es-CO")}
                  </p>
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${safetyPal.badge}`}>
                    {currentSafetyLevel}
                  </span>
                </div>
                <p className="truncate text-[10.5px] text-slate-600">
                  {activeCellAtFocus?.m ?? inspectedComunaFranja?.top_modalidad ?? "Sin dato"}
                </p>
              </div>

              <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                  <span>Vial peatones</span>
                  <Activity className="h-3.5 w-3.5 text-amber-600" />
                </div>
                <div className="mt-0.5 flex items-baseline justify-between gap-1">
                  <p className="text-lg font-black text-slate-900">
                    {inspectedComunaFranja?.vial_suppressed
                      ? "<5"
                      : (inspectedComunaFranja?.vial_count ?? 0).toLocaleString("es-CO")}
                  </p>
                  <span className="text-[10.5px] font-semibold text-slate-500">
                    {inspectedComunaFranja?.vial_share_pct ?? 0}%
                  </span>
                </div>
                <p className="truncate text-[10.5px] text-slate-600">
                  Nivel vial: {inspectedComunaFranja?.vial_level ?? "Medio"}
                </p>
              </div>
            </div>

            {/* Mini gráfico "Ritmo del día" (4 barras clicables) */}
            {inspectedComuna && (
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-slate-700">Ritmo del día ({inspectedComuna.name.split(" (")[0]})</span>
                  <span className="text-[10px] text-slate-400">Toca una franja</span>
                </div>
                <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                  {FRANJAS.map((f) => {
                    const st = inspectedComuna.franjas[f.id];
                    const cnt = st?.count ?? 0;
                    const heightPct = Math.max(18, Math.round((cnt / maxComunaHurto) * 100));
                    const pal = safetyPalette(st?.level ?? "Medio");
                    const isSel = f.id === franja;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFranja(f.id)}
                        className={`flex flex-col items-center rounded-lg py-1.5 transition ${
                          isSel ? "bg-slate-100 ring-1 ring-slate-900" : "hover:bg-slate-50"
                        }`}
                      >
                        <span className="text-[10px] font-bold tabular-nums text-slate-700">
                          {st?.suppressed ? "<5" : cnt}
                        </span>
                        <div className="mt-1 flex h-9 w-9 items-end justify-center rounded-xs bg-slate-200/60 p-0.5">
                          <div className={`w-full rounded-xs ${pal.bar}`} style={{ height: `${heightPct}%` }} />
                        </div>
                        <span className={`mt-1 text-[10px] font-semibold ${isSel ? "text-slate-950" : "text-slate-500"}`}>
                          {f.short}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 1 sola frase corta de recomendación */}
            <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
              {currentSafetyLevel === "Alto" ? (
                <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
              ) : (
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
              )}
              <span className="leading-snug">{shortRecommendation}</span>
            </div>
          </div>

          {/* Micro-nota de 1 línea al pie del panel */}
          <p className="mt-3 border-t border-slate-100 pt-2.5 text-[10.5px] text-slate-400 tabular-nums">
            Histórico relativo · Cortes: Hurto {safetyGrid.metadata.cutoff_date.slice(0, 7)} · Vial 2021-09
          </p>
        </aside>
      </div>
    </section>
  );
}
