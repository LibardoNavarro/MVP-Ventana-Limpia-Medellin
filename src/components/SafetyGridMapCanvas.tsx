"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { ChevronDown, ChevronRight, MapPin } from "lucide-react";
import type {
  ComunasGeoJson,
  FranjaId,
  RiskLevel,
  SafetyGridCell,
  SafetyGridData,
} from "@/lib/types";

interface SafetyGridMapCanvasProps {
  safetyGrid: SafetyGridData;
  comunasGeoJson: ComunasGeoJson;
  initialFranja: FranjaId;
  onSyncZoneByComuna?: (comunaCode: string) => void;
}

const FRANJA_OPTIONS: Array<{ id: FranjaId; label: string; hours: string }> = [
  { id: "madrugada", label: "Madrugada", hours: "00:00–05:59" },
  { id: "manana", label: "Mañana", hours: "06:00–11:59" },
  { id: "tarde", label: "Tarde", hours: "12:00–17:59" },
  { id: "noche", label: "Noche", hours: "18:00–23:59" },
];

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

function cellColor(level: RiskLevel): { fill: string; opacity: number } {
  if (level === "Bajo") return { fill: "#4da870", opacity: 0.54 };
  if (level === "Medio") return { fill: "#f0b936", opacity: 0.62 };
  return { fill: "#e75c3e", opacity: 0.68 };
}

function adviceForLevel(level: RiskLevel): string {
  if (level === "Alto") {
    return "Si puedes, evita ir solo, guarda objetos de valor o usa transporte público/corredores concurridos.";
  }
  if (level === "Medio") {
    return "Mantente atento en vías principales y evita exhibir el celular al caminar.";
  }
  return "Menor concentración relativa de reportes históricos; mantén precaución habitual en vía pública.";
}

function createBluePinIcon(): L.DivIcon {
  return L.divIcon({
    className: "custom-blue-pin",
    html: `<svg width="28" height="38" viewBox="0 0 28 38" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 3px 4px rgba(15,23,42,0.35))">
      <path d="M14 0C6.268 0 0 6.268 0 14C0 24.5 14 38 14 38C14 38 28 24.5 28 14C28 6.268 21.732 0 14 0Z" fill="#2563EB"/>
      <circle cx="14" cy="13.5" r="5.5" fill="#FFFFFF"/>
    </svg>`,
    iconSize: [28, 38],
    iconAnchor: [14, 38],
  });
}

export default function SafetyGridMapCanvas({
  safetyGrid,
  comunasGeoJson,
  initialFranja,
  onSyncZoneByComuna,
}: SafetyGridMapCanvasProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const gridLayerRef = useRef<L.LayerGroup | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  const [franja, setFranja] = useState<FranjaId>(initialFranja);
  const [selectedComuna, setSelectedComuna] = useState<string>("ALL");
  const [selectedCell, setSelectedCell] = useState<SafetyGridCell | null>(null);
  const [pinCoords, setPinCoords] = useState<[number, number]>([6.2518, -75.5636]);
  const [locating, setLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState<string | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);

  const step = safetyGrid.metadata.grid_step_deg;

  const comunaNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of safetyGrid.comunas) {
      map[c.code] = c.name;
    }
    return map;
  }, [safetyGrid.comunas]);

  const activeCells = useMemo(() => {
    const allForFranja = safetyGrid.cells[franja] ?? [];
    if (selectedComuna === "ALL") return allForFranja;
    return allForFranja.filter((cell) => cell.c === selectedComuna);
  }, [safetyGrid.cells, franja, selectedComuna]);

  // Seleccionar automáticamente la celda donde cae el pin cuando cambia de franja
  const pinnedCellInCurrentFranja = useMemo(() => {
    const [pLat, pLon] = pinCoords;
    const allForFranja = safetyGrid.cells[franja] ?? [];
    const exact = allForFranja.find(
      (cell) => pLat >= cell.lat && pLat <= cell.lat + step && pLon >= cell.lon && pLon <= cell.lon + step
    );
    if (exact) return exact;
    return selectedCell && selectedCell.c === (selectedComuna === "ALL" ? selectedCell.c : selectedComuna)
      ? selectedCell
      : null;
  }, [pinCoords, safetyGrid.cells, franja, step, selectedCell, selectedComuna]);

  // Inicializar mapa Leaflet una sola vez
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [6.2518, -75.568],
      zoom: 12,
      minZoom: 11,
      maxZoom: 16,
      zoomControl: false,
      preferCanvas: true,
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);

    L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a> · Datos MEData (CC BY-SA 4.0)',
      subdomains: "abcd",
      maxZoom: 19,
    }).addTo(map);

    // Contornos suaves de las 16 comunas urbanas de Medellín
    const urbanOnly = {
      type: "FeatureCollection" as const,
      features: comunasGeoJson.features.filter((f) => URBAN_COMUNA_CODES.has(f.properties.comuna)),
    };

    L.geoJSON(urbanOnly as unknown as GeoJSON.GeoJsonObject, {
      style: {
        color: "#64748b",
        weight: 1,
        opacity: 0.45,
        fillOpacity: 0,
      },
      interactive: false,
    }).addTo(map);

    const gridLayer = L.layerGroup().addTo(map);
    const marker = L.marker([6.2518, -75.5636], {
      icon: createBluePinIcon(),
      zIndexOffset: 600,
    }).addTo(map);

    mapRef.current = map;
    gridLayerRef.current = gridLayer;
    markerRef.current = marker;

    return () => {
      map.remove();
      mapRef.current = null;
      gridLayerRef.current = null;
      markerRef.current = null;
    };
  }, [comunasGeoJson]);

  // Actualizar celdas de la grilla cada vez que cambia franja o comuna
  useEffect(() => {
    const gridLayer = gridLayerRef.current;
    if (!gridLayer) return;

    gridLayer.clearLayers();

    for (const cell of activeCells) {
      const { fill, opacity } = cellColor(cell.l);
      const bounds: L.LatLngBoundsExpression = [
        [cell.lat, cell.lon],
        [cell.lat + step, cell.lon + step],
      ];

      const isPinned =
        pinnedCellInCurrentFranja &&
        pinnedCellInCurrentFranja.lat === cell.lat &&
        pinnedCellInCurrentFranja.lon === cell.lon;

      const rect = L.rectangle(bounds, {
        color: isPinned ? "#0f172a" : "#ffffff",
        weight: isPinned ? 1.8 : 0.4,
        opacity: isPinned ? 0.9 : 0.45,
        fillColor: fill,
        fillOpacity: opacity,
      });

      rect.on("click", () => {
        const centerLat = cell.lat + step / 2;
        const centerLon = cell.lon + step / 2;
        setSelectedCell(cell);
        setPinCoords([centerLat, centerLon]);
        setLocationMessage(null);
        if (onSyncZoneByComuna) onSyncZoneByComuna(cell.c);
      });

      rect.bindTooltip(
        `<div style="font-size:11px;line-height:1.35"><strong>${comunaNameMap[cell.c] ?? "Comuna " + cell.c}</strong><br/>Nivel ${cell.l.toLowerCase()} · ${cell.n} reportes (24m)<br/>Modalidad: ${cell.m}</div>`,
        { direction: "top", sticky: true, opacity: 0.96 }
      );

      rect.addTo(gridLayer);
    }
  }, [activeCells, step, pinnedCellInCurrentFranja, comunaNameMap, onSyncZoneByComuna]);

  // Mover marcador azul al cambiar pinCoords
  useEffect(() => {
    if (markerRef.current) {
      markerRef.current.setLatLng(pinCoords);
    }
  }, [pinCoords]);

  const handleComunaChange = (code: string) => {
    setSelectedComuna(code);
    setLocationMessage(null);
    if (code === "ALL") {
      setSelectedCell(null);
      mapRef.current?.flyTo([6.2518, -75.568], 12, { duration: 0.7 });
      return;
    }
    const meta = safetyGrid.comunas.find((c) => c.code === code);
    const comunaCells = (safetyGrid.cells[franja] ?? []).filter((cell) => cell.c === code);
    if (comunaCells.length > 0) {
      const topCell = comunaCells[0];
      const cLat = topCell.lat + step / 2;
      const cLon = topCell.lon + step / 2;
      setSelectedCell(topCell);
      setPinCoords([cLat, cLon]);
      mapRef.current?.flyTo([cLat, cLon], 14, { duration: 0.8 });
    } else if (meta) {
      setSelectedCell(null);
      setPinCoords([meta.lat, meta.lon]);
      mapRef.current?.flyTo([meta.lat, meta.lon], 14, { duration: 0.8 });
    }
    if (onSyncZoneByComuna) onSyncZoneByComuna(code);
  };

  const handleConsultLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationMessage("Tu navegador no permite geolocalización; haz clic en cualquier cuadrante del mapa.");
      return;
    }
    setLocating(true);
    setLocationMessage(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude, longitude } = pos.coords;
        const inMedellin = latitude >= 6.14 && latitude <= 6.35 && longitude >= -75.68 && longitude <= -75.5;
        if (!inMedellin) {
          setLocationMessage(
            "Tu ubicación actual está fuera del área urbana de Medellín. Haz clic en cualquier cuadrante del mapa para explorarlo."
          );
          return;
        }
        setPinCoords([latitude, longitude]);
        mapRef.current?.flyTo([latitude, longitude], 14, { duration: 0.8 });

        // Buscar celda exacta o más cercana en la franja activa (100% en memoria del cliente)
        const allForFranja = safetyGrid.cells[franja] ?? [];
        let nearest: SafetyGridCell | null = null;
        let bestDist = Infinity;
        for (const cell of allForFranja) {
          const dLat = cell.lat + step / 2 - latitude;
          const dLon = cell.lon + step / 2 - longitude;
          const d2 = dLat * dLat + dLon * dLon;
          if (d2 < bestDist) {
            bestDist = d2;
            nearest = cell;
          }
        }
        if (nearest && bestDist < 0.00012) {
          setSelectedCell(nearest);
          if (onSyncZoneByComuna) onSyncZoneByComuna(nearest.c);
        } else {
          setSelectedCell(null);
          setLocationMessage(
            "Tu sector tiene menos de 5 reportes en esta franja (suprimido por privacidad Ley 1581 / baja incidencia)."
          );
        }
      },
      () => {
        setLocating(false);
        setLocationMessage(
          "No se concedió permiso de ubicación. Haz clic en cualquier cuadrante del mapa para consultar ese sector."
        );
      },
      { enableHighAccuracy: false, timeout: 7000 }
    );
  };

  // Construcción del resumen inferior izquierdo (100% cifras reales)
  const franjaLabel = FRANJA_OPTIONS.find((f) => f.id === franja)?.label ?? "Mañana";
  const displayedInfo = useMemo(() => {
    const cell = pinnedCellInCurrentFranja;
    if (cell) {
      const comunaLabel = comunaNameMap[cell.c] ?? `Comuna ${cell.c}`;
      return {
        level: cell.l,
        headline: `${franjaLabel}: nivel ${cell.l.toLowerCase()} (${cell.n} reportes en 24m) en ${comunaLabel}.`,
        detail: `Modalidad más común: ${cell.m}. ${adviceForLevel(cell.l)}`,
      };
    }
    if (selectedComuna !== "ALL") {
      const meta = safetyGrid.comunas.find((c) => c.code === selectedComuna);
      const st = meta?.franjas[franja];
      if (meta && st) {
        return {
          level: st.level,
          headline: `${franjaLabel} en ${meta.name}: nivel ${st.level.toLowerCase()} (${st.suppressed ? "< 5" : (st.count ?? 0).toLocaleString("es-CO")} reportes en 24m).`,
          detail: `Modalidad más común: ${st.top_modalidad}. ${adviceForLevel(st.level)}`,
        };
      }
    }
    const totalReports = activeCells.reduce((acc, c) => acc + c.n, 0);
    return {
      level: "Medio" as RiskLevel,
      headline: `${franjaLabel} en Medellín: ${activeCells.length} cuadrantes con datos (${totalReports.toLocaleString("es-CO")} reportes en 24m).`,
      detail:
        "Haz clic en cualquier cuadrado del mapa o elige tu comuna para ver el nivel de riesgo y la modalidad más frecuente.",
    };
  }, [pinnedCellInCurrentFranja, selectedComuna, safetyGrid.comunas, franja, franjaLabel, activeCells, comunaNameMap]);

  const accentBarClass =
    displayedInfo.level === "Alto"
      ? "bg-[#e75c3e]"
      : displayedInfo.level === "Medio"
        ? "bg-[#f0b936]"
        : "bg-[#4da870]";

  const controlCardContent = (
    <div className="space-y-2.5">
      <div>
        <h2 className="text-base font-extrabold tracking-tight text-[#0d4d3a]">Muévete Informado</h2>
        <p className="text-xs text-slate-600">
          Hurtos reportados caminando en Medellín, por cuadrante (~{safetyGrid.metadata.grid_approx_meters} m) y franja
        </p>
      </div>

      {/* Selector de 4 franjas */}
      <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1 text-xs">
        {FRANJA_OPTIONS.map((opt) => {
          const active = opt.id === franja;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setFranja(opt.id);
                setLocationMessage(null);
              }}
              className={`rounded-lg px-1.5 py-1.5 font-semibold transition ${
                active ? "bg-[#0d4d3a] text-white shadow-xs" : "text-slate-700 hover:bg-white/80"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Selector de las 16 comunas */}
      <select
        aria-label="Filtrar por comuna de Medellín"
        value={selectedComuna}
        onChange={(e) => handleComunaChange(e.target.value)}
        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-emerald-700 focus:outline-none"
      >
        <option value="ALL">Todas las comunas (16 urbanas)</option>
        {safetyGrid.comunas.map((c) => (
          <option key={c.code} value={c.code}>
            Comuna {c.code} — {c.name}
          </option>
        ))}
      </select>

      {/* Botón consultar ubicación (100% local en navegador) */}
      <button
        type="button"
        onClick={handleConsultLocation}
        disabled={locating}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-[#0d4d3a] transition hover:bg-emerald-100 disabled:opacity-60"
      >
        <MapPin className="h-3.5 w-3.5 text-rose-500" />
        {locating ? "Ubicando en Medellín..." : "Consultar mi ubicación"}
      </button>

      {locationMessage && (
        <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] leading-snug text-amber-900">
          {locationMessage}
        </p>
      )}
    </div>
  );

  const summaryCardContent = (
    <div className="space-y-2.5">
      <div className="flex items-stretch gap-2.5">
        <div className={`w-1 shrink-0 rounded-full ${accentBarClass}`} aria-hidden="true" />
        <p className="text-xs leading-relaxed text-slate-800">
          <strong className="font-bold text-slate-950">{displayedInfo.headline}</strong> {displayedInfo.detail}
        </p>
      </div>

      {/* Leyenda */}
      <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#4da870]" />
          Pocos reportes (5–{Math.max(5, Math.floor(safetyGrid.metadata.thresholds.p50_medio_min) - 1)})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#f0b936]" />
          Medio ({Math.floor(safetyGrid.metadata.thresholds.p50_medio_min)}–
          {Math.floor(safetyGrid.metadata.thresholds.p85_alto_min) - 1})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#e75c3e]" />
          Alto (≥{Math.floor(safetyGrid.metadata.thresholds.p85_alto_min)})
        </span>
      </div>

      {/* Desplegable Sobre los datos */}
      <div className="border-t border-slate-100 pt-1.5">
        <button
          type="button"
          onClick={() => setAboutOpen((prev) => !prev)}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
        >
          {aboutOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          Sobre los datos y privacidad (Ley 1581)
        </button>
        {aboutOpen && (
          <div className="mt-1.5 space-y-1 text-[11px] leading-relaxed text-slate-600">
            <p>
              <strong>Fuente:</strong> {safetyGrid.metadata.source} ({safetyGrid.metadata.license}). Ventana:{" "}
              {safetyGrid.metadata.analysis_window}. Corte: <strong>{safetyGrid.metadata.cutoff_date}</strong>.
            </p>
            <p>
              <strong>Privacidad:</strong> grilla anónima de ~{safetyGrid.metadata.grid_approx_meters} m. Se suprimieron{" "}
              <strong>{safetyGrid.metadata.suppressed_cells_1_to_4.toLocaleString("es-CO")}</strong> cuadrantes con 1–4
              reportes (&lt; 5). Tu ubicación nunca se envía ni almacena en servidores.
            </p>
            <p className="text-slate-500">
              Perfil histórico relativo; no es una alerta de seguridad en tiempo real.
            </p>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <section aria-label="Mapa interactivo de seguridad peatonal por cuadrantes" className="space-y-3">
      {/* Controles móviles encima del mapa para no taparlo en celulares pequeños */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs md:hidden">{controlCardContent}</div>

      {/* Lienzo del mapa con tarjetas flotantes en escritorio */}
      <div className="relative h-[460px] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-sm sm:h-[560px] lg:h-[620px]">
        <div ref={mapContainerRef} className="h-full w-full z-0" />

        {/* Tarjeta flotante superior izquierda (solo escritorio/tablet) */}
        <div className="pointer-events-auto absolute top-4 left-4 z-[450] hidden w-[320px] rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-lg backdrop-blur-sm md:block">
          {controlCardContent}
        </div>

        {/* Tarjeta flotante inferior izquierda (solo escritorio/tablet) */}
        <div className="pointer-events-auto absolute bottom-4 left-4 z-[450] hidden w-[340px] rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-lg backdrop-blur-sm md:block">
          {summaryCardContent}
        </div>
      </div>

      {/* Resumen móvil debajo del mapa */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs md:hidden">{summaryCardContent}</div>
    </section>
  );
}
