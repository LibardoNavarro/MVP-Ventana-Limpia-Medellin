"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Clock,
  CloudRain,
  Compass,
  Footprints,
  Layers,
  MapPin,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Wind,
} from "lucide-react";
import { evaluateTrafficLight, findBestBalancedWindow2h } from "@/lib/air-metrics";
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

const FRANJAS: Array<{ id: FranjaId; label: string; short: string; hours: string }> = [
  { id: "madrugada", label: "Madrugada", short: "00–05h", hours: "00:00–05:59" },
  { id: "manana", label: "Mañana", short: "06–11h", hours: "06:00–11:59" },
  { id: "tarde", label: "Tarde", short: "12–17h", hours: "12:00–17:59" },
  { id: "noche", label: "Noche", short: "18–23h", hours: "18:00–23:59" },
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

function safetyPalette(level: RiskLevel): { fill: string; border: string; badge: string; bar: string } {
  if (level === "Bajo") {
    return {
      fill: "#0d9488",
      border: "#0f766e",
      badge: "bg-teal-100 text-teal-900 border-teal-200",
      bar: "bg-teal-500",
    };
  }
  if (level === "Medio") {
    return {
      fill: "#f59e0b",
      border: "#d97706",
      badge: "bg-amber-100 text-amber-900 border-amber-200",
      bar: "bg-amber-500",
    };
  }
  return {
    fill: "#e11d48",
    border: "#be123c",
    badge: "bg-rose-100 text-rose-900 border-rose-200",
    bar: "bg-rose-500",
  };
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
    html: `<div style="position:relative;width:26px;height:26px;display:flex;align-items:center;justify-content:center;">
      <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(15,23,42,0.22);"></span>
      <span style="width:13px;height:13px;border-radius:9999px;background:#0f172a;border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.45);"></span>
    </div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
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
    html: `<div style="display:inline-flex;align-items:center;gap:6px;padding:4px 9px;border-radius:9999px;background:${bg};color:${fg};border:1.5px solid ${border};box-shadow:0 4px 12px rgba(15,23,42,0.16);white-space:nowrap;font-family:ui-sans-serif,system-ui,sans-serif;cursor:pointer;">
      <span style="font-size:11px;font-weight:800;letter-spacing:-0.01em;">${shortName}</span>
      <span style="font-size:10px;font-weight:700;color:${sub};font-variant-numeric:tabular-nums;">${zone.current.outdoor_score} · ${zone.current.precipitation_probability}%💧</span>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [52, 14],
  });
}

function createSiataStationIcon(station: SiataStation, isSelected: boolean): L.DivIcon {
  const color = siataColor(station.pm2_5_mean);
  const ring = isSelected ? "0 0 0 5px rgba(15,23,42,0.28)" : "0 3px 10px rgba(15,23,42,0.22)";
  return L.divIcon({
    className: "atlas-siata-pin",
    html: `<div style="display:inline-flex;align-items:center;gap:5px;padding:4px 8px;border-radius:10px;background:#ffffff;border:2px solid ${color};box-shadow:${ring};white-space:nowrap;font-family:ui-sans-serif,system-ui,sans-serif;cursor:pointer;">
      <span style="width:8px;height:8px;border-radius:9999px;background:${color};flex-shrink:0;"></span>
      <span style="font-size:10.5px;font-weight:800;color:#0f172a;">${station.short_name}</span>
      <span style="font-size:10.5px;font-weight:900;color:${color};font-variant-numeric:tabular-nums;">${station.pm2_5_mean}</span>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [58, 15],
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
  const [selectedComuna, setSelectedComuna] = useState<string>("ALL");
  const [selectedCell, setSelectedCell] = useState<SafetyGridCell | null>(null);
  const [selectedSiata, setSelectedSiata] = useState<SiataStation | null>(null);
  const [focusCoords, setFocusCoords] = useState<[number, number]>([6.2518, -75.5636]);
  const [locating, setLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [metaOpen, setMetaOpen] = useState(false);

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

  // Cuadrante bajo el foco actual en la franja seleccionada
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

  // Comuna activa en el panel derecho
  const inspectedComunaCode = useMemo(() => {
    if (activeCellAtFocus) return activeCellAtFocus.c;
    if (selectedComuna !== "ALL") return selectedComuna;
    const z = airStatus.zones.find((item) => item.id === selectedZoneId);
    return z?.comuna ?? "10";
  }, [activeCellAtFocus, selectedComuna, airStatus.zones, selectedZoneId]);

  const inspectedComuna = comunaByCode[inspectedComunaCode] ?? safetyGrid.comunas[9];
  const inspectedComunaFranja = inspectedComuna?.franjas[franja];

  // Zona climática/ambiental más cercana o coincidente
  const linkedWeatherZone = useMemo(() => {
    const exactZone = airStatus.zones.find((z) => z.comuna === inspectedComunaCode);
    if (exactZone) return exactZone;
    return findNearestZone(focusCoords[0], focusCoords[1], airStatus.zones);
  }, [airStatus.zones, inspectedComunaCode, focusCoords]);

  const linkedZoneSafety = useMemo(() => {
    return safetySummary.zones.find((z) => z.id === linkedWeatherZone.id) ?? safetySummary.zones[0];
  }, [safetySummary.zones, linkedWeatherZone.id]);

  const balancedWindow = useMemo(
    () => findBestBalancedWindow2h(linkedWeatherZone.next24h, linkedZoneSafety),
    [linkedWeatherZone.next24h, linkedZoneSafety]
  );

  const nearestSiata = useMemo(() => {
    if (selectedSiata) return selectedSiata;
    return findNearestSiata(focusCoords[0], focusCoords[1], historical.siata_medellin.stations);
  }, [selectedSiata, focusCoords, historical.siata_medellin.stations]);

  // Inicializar mapa Leaflet (CartoDB Positron minimalista para máximo contraste de datos)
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

    L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OSM</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a> · Open-Meteo · SIATA · MEData',
      subdomains: "abcd",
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
        fillOpacity: 0.05,
      },
      onEachFeature: (feature, fLayer) => {
        const props = feature.properties as { comuna?: string; nombre?: string } | undefined;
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

  // Resaltar borde de la comuna inspeccionada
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

  // Pintar grilla de seguridad + capas de clima / SIATA según pestaña activa
  useEffect(() => {
    const gridLayer = gridLayerRef.current;
    const overlayLayer = overlayLayerRef.current;
    if (!gridLayer || !overlayLayer) return;

    gridLayer.clearLayers();
    overlayLayer.clearLayers();

    // 1. Grilla anónima ~355 m (visible en "integrated" con suavidad y en "safety_grid" a plena intensidad)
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
          const cLat = cell.lat + step / 2;
          const cLon = cell.lon + step / 2;
          setSelectedCell(cell);
          setSelectedSiata(null);
          setFocusCoords([cLat, cLon]);
          setLocationNotice(null);
          const matchZ = airStatus.zones.find((z) => z.comuna === cell.c);
          if (matchZ) onSelectZone(matchZ.id);
        });

        rect.bindTooltip(
          `<div style="font-size:11px;line-height:1.35"><strong>${comunaByCode[cell.c]?.name ?? "Comuna " + cell.c}</strong><br/>Hurto caminando (${franja}): <strong>${cell.n}</strong> · Nivel ${cell.l}<br/>Modalidad: ${cell.m}</div>`,
          { direction: "top", sticky: true, opacity: 0.96 }
        );
        rect.addTo(gridLayer);
      }
    }

    // 2. En "Vista Integrada", superponemos los 6 indicadores vivos de Clima/Aire por zona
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
          mapRef.current?.flyTo([z.lat, z.lon], 13, { duration: 0.65 });
        });
        marker.addTo(overlayLayer);
      }
    }

    // 3. En "Red SIATA", mostramos las 7 estaciones oficiales reales con anillos proporcionales de PM2.5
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
          mapRef.current?.flyTo([st.lat, st.lon], 13, { duration: 0.65 });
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
    franja,
    airStatus.zones,
    linkedWeatherZone.id,
    historical.siata_medellin.stations,
    nearestSiata.code,
    onSelectZone,
  ]);

  // Actualizar pin de foco
  useEffect(() => {
    if (focusPinRef.current) {
      focusPinRef.current.setLatLng(focusCoords);
    }
  }, [focusCoords]);

  const handleComunaSelect = (code: string) => {
    setSelectedComuna(code);
    setSelectedSiata(null);
    setLocationNotice(null);
    if (code === "ALL") {
      setSelectedCell(null);
      mapRef.current?.flyTo([6.2518, -75.572], 12, { duration: 0.7 });
      return;
    }
    const meta = comunaByCode[code];
    const matchZ = airStatus.zones.find((z) => z.comuna === code);
    if (matchZ) onSelectZone(matchZ.id);
    if (meta) {
      setSelectedCell(null);
      setFocusCoords([meta.lat, meta.lon]);
      mapRef.current?.flyTo([meta.lat, meta.lon], 14, { duration: 0.75 });
    }
  };

  const handleLocateMe = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationNotice("Tu navegador no soporta geolocalización. Haz clic en cualquier cuadrante del mapa.");
      return;
    }
    setLocating(true);
    setLocationNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude, longitude } = pos.coords;
        if (latitude < 6.14 || latitude > 6.35 || longitude < -75.68 || longitude > -75.5) {
          setLocationNotice("Tu ubicación actual está fuera del área urbana de Medellín. Explora cualquier comuna en el mapa.");
          return;
        }
        setFocusCoords([latitude, longitude]);
        setSelectedSiata(null);
        mapRef.current?.flyTo([latitude, longitude], 14, { duration: 0.8 });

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
          setLocationNotice("Tu cuadrante exacto tiene < 5 reportes en esta franja (suprimido por privacidad Ley 1581).");
        }
      },
      () => {
        setLocating(false);
        setLocationNotice("Permiso de ubicación denegado. Puedes hacer clic en cualquier zona del mapa.");
      },
      { enableHighAccuracy: false, timeout: 7000 }
    );
  };

  // Veredicto unificado (Aire + Clima + Seguridad Peatonal)
  const airLight = evaluateTrafficLight(linkedWeatherZone.current);
  const currentSafetyLevel: RiskLevel = activeCellAtFocus?.l ?? inspectedComunaFranja?.level ?? "Medio";
  const safetyPal = safetyPalette(currentSafetyLevel);
  const franjaMeta = FRANJAS.find((f) => f.id === franja) ?? FRANJAS[1];

  const unifiedVerdict = useMemo(() => {
    if (airLight.level === "green" && currentSafetyLevel === "Bajo") {
      return {
        label: "Condición muy favorable",
        tone: "bg-emerald-500/20 text-emerald-200 border-emerald-400/30",
      };
    }
    if (airLight.level === "red" || currentSafetyLevel === "Alto") {
      return {
        label: "Precaución prioritaria",
        tone: "bg-rose-500/20 text-rose-200 border-rose-400/30",
      };
    }
    return {
      label: "Condición intermedia",
      tone: "bg-amber-500/20 text-amber-200 border-amber-400/30",
    };
  }, [airLight.level, currentSafetyLevel]);

  const maxComunaHurto = useMemo(() => {
    if (!inspectedComuna) return 1;
    return Math.max(
      1,
      ...FRANJAS.map((f) => inspectedComuna.franjas[f.id]?.count ?? 0)
    );
  }, [inspectedComuna]);

  return (
    <section
      aria-label="Atlas Urbano Interactivo de Ventana Limpia Medellín"
      className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-md"
    >
      {/* Barra superior integrada de capas y franjas horarias (sin tapar el mapa) */}
      <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-900 px-4 py-3.5 text-white sm:px-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            <Compass className="h-3.5 w-3.5" />
            Atlas Urbano Interactivo
          </span>
          <span className="text-xs text-slate-300">
            Explora <strong className="text-white">clima en vivo</strong>,{" "}
            <strong className="text-white">7 estaciones SIATA</strong> y{" "}
            <strong className="text-white">seguridad peatonal</strong> por cuadrante
          </span>
        </div>

        {/* Selector de 3 capas reales */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-white/10 p-1 text-xs">
            <button
              type="button"
              onClick={() => setLayer("integrated")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                layer === "integrated" ? "bg-emerald-500 text-slate-950 shadow-xs" : "text-slate-200 hover:text-white"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Integrada
            </button>
            <button
              type="button"
              onClick={() => setLayer("safety_grid")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                layer === "safety_grid" ? "bg-white text-slate-950 shadow-xs" : "text-slate-200 hover:text-white"
              }`}
            >
              <Footprints className="h-3.5 w-3.5" />
              Seguridad 355m
            </button>
            <button
              type="button"
              onClick={() => setLayer("siata_stations")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                layer === "siata_stations" ? "bg-sky-400 text-slate-950 shadow-xs" : "text-slate-200 hover:text-white"
              }`}
            >
              <Radio className="h-3.5 w-3.5" />
              SIATA PM2.5
            </button>
          </div>
        </div>
      </div>

      {/* Sub-barra de filtros territoriales + franja horaria */}
      <div className="flex flex-col gap-2.5 border-b border-slate-200 bg-slate-50/90 px-4 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrar por comuna de Medellín"
            value={selectedComuna}
            onChange={(e) => handleComunaSelect(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs focus:border-emerald-600 focus:outline-none"
          >
            <option value="ALL">Todas las comunas (16 urbanas)</option>
            {safetyGrid.comunas.map((c) => (
              <option key={c.code} value={c.code}>
                Comuna {c.code} · {c.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locating}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-60"
          >
            <MapPin className="h-3.5 w-3.5 text-emerald-700" />
            {locating ? "Ubicando..." : "Usar mi ubicación"}
          </button>
        </div>

        {/* Selector de franjas horarias */}
        <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 text-xs">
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
                className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                  active ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {isNow && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" title="Franja actual" />}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {locationNotice && (
        <div className="border-b border-amber-200 bg-amber-50 px-5 py-2 text-xs text-amber-950">{locationNotice}</div>
      )}

      {/* Cuerpo Split-Screen: Mapa limpio (Izquierda) + Inspector de Inteligencia Urbana (Derecha) */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Mapa Leaflet limpio */}
        <div className="relative h-[440px] w-full bg-slate-100 sm:h-[520px] lg:col-span-7 lg:h-[630px] xl:col-span-8">
          <div ref={mapContainerRef} className="h-full w-full z-0" />

          {/* Leyenda compacta flotante en esquina inferior izquierda */}
          <div className="pointer-events-auto absolute bottom-3 left-3 z-[450] max-w-[92%] rounded-xl border border-slate-200/90 bg-white/95 px-3 py-2 text-[11px] shadow-md backdrop-blur-xs">
            {layer === "siata_stations" ? (
              <div className="flex flex-wrap items-center gap-3 font-medium text-slate-700">
                <span className="font-bold text-slate-900">PM2.5 SIATA (µg/m³):</span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#059669]" /> ≤15 OMS
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#f59e0b]" /> 15–20
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#f97316]" /> 20–24
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#dc2626]" /> &gt;24
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 font-medium text-slate-700">
                <span className="font-bold text-slate-900">Cuadrante ~355m ({franjaMeta.label}):</span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#0d9488]" /> Bajo (5–
                  {Math.max(5, Math.floor(safetyGrid.metadata.thresholds.p50_medio_min) - 1)})
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#f59e0b]" /> Medio (
                  {Math.floor(safetyGrid.metadata.thresholds.p50_medio_min)}–
                  {Math.floor(safetyGrid.metadata.thresholds.p85_alto_min) - 1})
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#e11d48]" /> Alto (≥
                  {Math.floor(safetyGrid.metadata.thresholds.p85_alto_min)})
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Panel derecho dedicado: Inteligencia completa del sector (Aire + Clima + SIATA + Seguridad) */}
        <aside className="flex flex-col justify-between border-t border-slate-200 bg-white lg:col-span-5 lg:border-t-0 lg:border-l xl:col-span-4">
          <div className="space-y-4 p-4 sm:p-5">
            {/* Encabezado oscuro del sector inspeccionado */}
            <div className="rounded-2xl bg-slate-900 p-4 text-white">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {activeCellAtFocus
                    ? `Cuadrante ~355m · Comuna ${inspectedComuna?.code}`
                    : `Comuna ${inspectedComuna?.code ?? "10"} · ${franjaMeta.label}`}
                </span>
                <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${unifiedVerdict.tone}`}>
                  {unifiedVerdict.label}
                </span>
              </div>

              <h3 className="mt-1 text-lg font-extrabold tracking-tight text-white">
                {inspectedComuna?.name ?? "La Candelaria (Centro)"}
              </h3>

              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Clima/aire en vivo de <strong className="text-white">{linkedWeatherZone.name}</strong> + perfil
                histórico MEData en <strong className="text-white">{franjaMeta.label} ({franjaMeta.short})</strong>.
              </p>

              {/* Mejor ventana balanceada en el sector */}
              <div className="mt-3 flex items-center justify-between rounded-xl bg-white/10 px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-200">
                  <Clock className="h-3.5 w-3.5 text-emerald-400" />
                  Mejor ventana 24 h:
                </span>
                <strong className="tabular-nums text-emerald-300">
                  {balancedWindow.dayLabel} {balancedWindow.startLabel}–{balancedWindow.endLabel} ({balancedWindow.balancedScore}/100)
                </strong>
              </div>
            </div>

            {/* Cuadrícula 2x2 de datos reales unificados: Aire, Clima, Hurto, Vial */}
            <div className="grid grid-cols-2 gap-2.5">
              {/* 1. Aire en vivo + SIATA */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                  <span>Aire en vivo</span>
                  <Wind className="h-3.5 w-3.5 text-emerald-600" />
                </div>
                <p className="mt-1 text-lg font-black tabular-nums text-slate-900">
                  {linkedWeatherZone.current.pm2_5} <span className="text-[11px] font-normal text-slate-500">µg/m³</span>
                </p>
                <p className="text-[11px] font-semibold text-emerald-700">ICA: {linkedWeatherZone.current.ica.category}</p>
                <p className="mt-1 text-[10px] leading-snug text-slate-500">
                  SIATA ({nearestSiata.short_name}): <strong>{nearestSiata.pm2_5_mean} µg/m³</strong>
                </p>
              </div>

              {/* 2. Clima en vivo (lluvia + temp + UV) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                  <span>Clima ahora</span>
                  <CloudRain className="h-3.5 w-3.5 text-sky-600" />
                </div>
                <p className="mt-1 text-lg font-black tabular-nums text-sky-700">
                  {linkedWeatherZone.current.precipitation_probability}%{" "}
                  <span className="text-[11px] font-normal text-slate-500">lluvia</span>
                </p>
                <p className="flex items-center gap-1.5 text-[11px] font-semibold tabular-nums text-slate-700">
                  <span>{linkedWeatherZone.current.temperature_2m}°C</span>
                  <span className="text-slate-300">·</span>
                  <span className="inline-flex items-center gap-0.5 text-amber-700">
                    <Sun className="h-3 w-3" /> UV {linkedWeatherZone.current.uv_index}
                  </span>
                </p>
                <p className="mt-1 text-[10px] text-slate-500 tabular-nums">
                  Ventana Score: <strong>{linkedWeatherZone.current.outdoor_score}/100</strong>
                </p>
              </div>

              {/* 3. Hurto caminando (cuadrante o comuna) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                  <span>{activeCellAtFocus ? "Hurto cuadrante" : "Hurto comuna"}</span>
                  <Footprints className="h-3.5 w-3.5 text-rose-600" />
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-1">
                  <p className="text-lg font-black tabular-nums text-slate-900">
                    {activeCellAtFocus
                      ? activeCellAtFocus.n
                      : inspectedComunaFranja?.suppressed
                        ? "< 5"
                        : (inspectedComunaFranja?.count ?? 0).toLocaleString("es-CO")}
                  </p>
                  <span className={`rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${safetyPal.badge}`}>
                    {currentSafetyLevel}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[11px] font-medium text-slate-700" title={activeCellAtFocus?.m ?? inspectedComunaFranja?.top_modalidad}>
                  {activeCellAtFocus?.m ?? inspectedComunaFranja?.top_modalidad ?? "Sin dato"}
                </p>
                <p className="mt-0.5 text-[10px] text-slate-500">MEData 24m (corte 2023-11)</p>
              </div>

              {/* 4. Siniestralidad vial peatonal */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                  <span>Vial peatones</span>
                  <Activity className="h-3.5 w-3.5 text-amber-600" />
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-1">
                  <p className="text-lg font-black tabular-nums text-slate-900">
                    {inspectedComunaFranja?.vial_suppressed
                      ? "< 5"
                      : (inspectedComunaFranja?.vial_count ?? 0).toLocaleString("es-CO")}
                  </p>
                  <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-slate-600">
                    {inspectedComunaFranja?.vial_share_pct ?? 0}%
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] font-medium text-slate-700">
                  Nivel vial: <strong>{inspectedComunaFranja?.vial_level ?? "Medio"}</strong>
                </p>
                <p className="mt-0.5 text-[10px] text-slate-500">MEData 24m (corte 2021-09)</p>
              </div>
            </div>

            {/* Si se seleccionó una estación SIATA en capa SIATA, tarjeta destacada */}
            {layer === "siata_stations" && (
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs text-slate-800">
                <p className="font-bold text-slate-900">
                  Estación SIATA: {nearestSiata.short_name} ({nearestSiata.zone_label})
                </p>
                <p className="mt-1 tabular-nums text-slate-700">
                  Promedio anual validado: <strong>{nearestSiata.pm2_5_mean} µg/m³</strong> · P95:{" "}
                  <strong>{nearestSiata.pm2_5_p95} µg/m³</strong> ·{" "}
                  <strong>{nearestSiata.who_exceedance_15_pct}%</strong> de horas &gt; guía OMS (`15 µg/m³`).
                </p>
              </div>
            )}

            {/* Ritmo de las 4 franjas en la comuna (interactivo!) */}
            {inspectedComuna && (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                    Ritmo del día en {inspectedComuna.name.split(" (")[0]}
                  </p>
                  <span className="text-[10px] text-slate-500">Clic para cambiar franja</span>
                </div>
                <div className="mt-2.5 grid grid-cols-4 gap-2">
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
                        className={`flex flex-col items-center rounded-lg p-1.5 transition ${
                          isSel ? "bg-white shadow-xs ring-1 ring-slate-900" : "hover:bg-white/70"
                        }`}
                      >
                        <span className="text-[10px] font-bold tabular-nums text-slate-700">
                          {st?.suppressed ? "<5" : cnt}
                        </span>
                        <div className="mt-1 flex h-12 w-full items-end justify-center rounded-xs bg-slate-200/60 p-0.5">
                          <div className={`w-full rounded-xs ${pal.bar}`} style={{ height: `${heightPct}%` }} />
                        </div>
                        <span className={`mt-1 text-[10px] font-semibold ${isSel ? "text-slate-950" : "text-slate-500"}`}>
                          {f.label.slice(0, 4)}.
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Recomendación integrada Aire + Clima + Seguridad */}
            <div
              className={`flex items-start gap-2 rounded-xl border p-3 text-xs leading-relaxed ${
                currentSafetyLevel === "Alto"
                  ? "border-rose-200 bg-rose-50/70 text-rose-950"
                  : "border-emerald-200 bg-emerald-50/70 text-emerald-950"
              }`}
            >
              {currentSafetyLevel === "Alto" ? (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              ) : (
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              )}
              <p>
                <strong>Lectura combinada:</strong> en {inspectedComuna?.name} ({franjaMeta.label}), el aire está{" "}
                <strong>{linkedWeatherZone.current.ica.category.toLowerCase()}</strong> ({linkedWeatherZone.current.pm2_5}{" "}
                µg/m³), la lluvia en <strong>{linkedWeatherZone.current.precipitation_probability}%</strong> y el riesgo
                peatonal histórico es <strong>{currentSafetyLevel}</strong>.{" "}
                {currentSafetyLevel === "Alto"
                  ? "Si caminas aquí, prioriza vías principales acompañadas o evalúa mover tu salida a la mejor ventana balanceada."
                  : "Condición favorable manteniendo precaución habitual en vía pública."}
              </p>
            </div>
          </div>

          {/* Pie del inspector: desplegable de privacidad y cortes */}
          <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={() => setMetaOpen((v) => !v)}
              className="flex w-full items-center justify-between text-[11px] font-semibold text-slate-600 hover:text-slate-900"
            >
              <span className="inline-flex items-center gap-1">
                {metaOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                Cortes de datos y privacidad (Ley 1581 de 2012)
              </span>
              <span className="text-[10px] font-normal text-slate-400">No es alerta en vivo</span>
            </button>
            {metaOpen && (
              <div className="mt-2 space-y-1 text-[11px] leading-relaxed text-slate-600">
                <p>
                  <strong>Aire y clima:</strong> Open-Meteo (CC BY 4.0, en vivo) + 7 estaciones SIATA (2023-07 a 2024-07).
                </p>
                <p>
                  <strong>Seguridad (MEData, CC BY-SA 4.0):</strong> Hurto caminando corte{" "}
                  <strong>{safetyGrid.metadata.cutoff_date}</strong> · Vial peatones corte <strong>2021-09-30</strong>.
                  Perfil histórico relativo, no alerta en tiempo real.
                </p>
                <p>
                  <strong>Privacidad:</strong> grilla anónima ~{safetyGrid.metadata.grid_approx_meters} m;{" "}
                  <strong>{safetyGrid.metadata.suppressed_cells_1_to_4.toLocaleString("es-CO")}</strong> cuadrantes con
                  1–4 reportes fueron suprimidos. Tu ubicación se procesa solo en tu navegador.
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
