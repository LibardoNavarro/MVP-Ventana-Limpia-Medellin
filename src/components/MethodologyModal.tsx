"use client";

import { useEffect } from "react";
import { Database, Lock, Scale, X } from "lucide-react";
import type { AirStatusResponse, HistoricalSummary, SafetyGridData, SafetySummary } from "@/lib/types";

interface MethodologyModalProps {
  open: boolean;
  onClose: () => void;
  airStatus: AirStatusResponse;
  historical: HistoricalSummary;
  safetySummary: SafetySummary;
  safetyGrid: SafetyGridData;
}

export function MethodologyModal({
  open,
  onClose,
  airStatus,
  historical,
  safetySummary,
  safetyGrid,
}: MethodologyModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const suppressedHourlyTotal = Object.values(
    safetySummary.metadata.privacy_compliance.suppressed_cells_audit
  ).reduce((acc, n) => acc + n, 0);

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-xs sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="methodology-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 id="methodology-modal-title" className="text-base font-extrabold text-slate-900">
              Metodología, fuentes abiertas y privacidad (Ley 1581)
            </h2>
            <p className="text-xs text-slate-500">
              Cero cifras inventadas · Consumo exclusivo en servidor con caché y respaldo automático
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de metodología"
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto px-5 py-4 text-xs leading-relaxed text-slate-700">
          {/* Tabla de fuentes y cortes */}
          <section className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-900">
              <Database className="h-3.5 w-3.5 text-emerald-600" />
              Fuentes públicas, licencias y fechas de corte
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Fuente</th>
                    <th className="px-3 py-2 font-semibold">Licencia</th>
                    <th className="px-3 py-2 font-semibold">Corte / Ventana</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historical.metadata.sources.map((src) => (
                    <tr key={src.name}>
                      <td className="px-3 py-2 font-medium text-slate-900">{src.name}</td>
                      <td className="px-3 py-2 text-slate-600">{src.license}</td>
                      <td className="px-3 py-2 tabular-nums text-slate-600">{src.cutoff}</td>
                    </tr>
                  ))}
                  {safetySummary.metadata.sources.map((src) => (
                    <tr key={src.id}>
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {src.name} ({src.dataset_id})
                      </td>
                      <td className="px-3 py-2 text-slate-600">{src.license}</td>
                      <td className="px-3 py-2 tabular-nums text-slate-600">
                        Corte {src.cutoff_date} ({src.analysis_window})
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td className="px-3 py-2 font-medium text-slate-900">
                      OpenStreetMap + Polígonos Comunas (DAP / GeoMedellín)
                    </td>
                    <td className="px-3 py-2 text-slate-600">ODbL / Público</td>
                    <td className="px-3 py-2 text-slate-600">16 comunas urbanas + 5 corregimientos</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Honestidad metodológica */}
          <section className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-900">
              <Scale className="h-3.5 w-3.5 text-sky-600" />
              Estándares, resolución espacial y fórmulas
            </h3>
            <ul className="list-disc space-y-1.5 pl-4">
              <li>
                <strong>Resolución aire vs. clima:</strong> {airStatus.methodologyNote}
              </li>
              <li>
                <strong>Estándares ambientales:</strong> {historical.metadata.standards.ica_colombia_pm25}.{" "}
                {historical.metadata.standards.who_2021_pm25}. En SIATA se depuraron centinelas <code>-9999</code> y
                banderas <code>calidad &gt; 2.5</code> ({historical.profiling.siata_medellin.valid_records.toLocaleString("es-CO")}{" "}
                horas válidas de 7 estaciones en Medellín).
              </li>
              <li>
                <strong>Riesgo peatonal relativo (no es alerta en tiempo real):</strong>{" "}
                {safetySummary.metadata.methodology.risk_formula}
              </li>
              <li>
                <strong>Mejor ventana balanceada 24 h:</strong> pondera <strong>72 % Ventana Score</strong> (PM2.5 +
                lluvia + UV) y <strong>28 % seguridad peatonal relativa</strong> (<code>100 - índice relativo</code>).
              </li>
              <li>
                <strong>Resiliencia y caché:</strong> Route Handlers <code>/api/air-status</code> (caché 10 min +
                respaldo <code>data/fallback.json</code>) y <code>/api/safety-status</code> (caché 60 min + respaldo{" "}
                <code>data/safety_summary.json</code>). Estado actual:{" "}
                <strong>{airStatus.isFallback ? "Modo respaldo activo" : "En vivo"}</strong> (corte{" "}
                <span className="tabular-nums">{airStatus.fetchedAtUtc.replace("T", " ").slice(0, 19)} UTC</span>).
              </li>
            </ul>
          </section>

          {/* Privacidad Ley 1581 */}
          <section className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-950">
              <Lock className="h-3.5 w-3.5 text-emerald-700" />
              Privacidad por diseño — Ley 1581 de 2012
            </h3>
            <p className="text-emerald-950/90">
              Esta aplicación no recolecta datos personales, no guarda historial ni usa cookies de rastreo. El botón{" "}
              <em>Ubicarme</em> evalúa las coordenadas exclusivamente en la memoria del navegador.
            </p>
            <ul className="list-disc space-y-1 pl-4 text-emerald-950/90">
              <li>
                <strong>Columnas descartadas en lectura:</strong> coordenadas puntuales de incidentes, direcciones
                exactas, radicados, sexo, edad, estado civil, ocupación y barrio puntual.
              </li>
              <li>
                <strong>Supresión obligatoria (conteos 1–4):</strong> se suprimieron{" "}
                <strong>{safetyGrid.metadata.suppressed_cells_1_to_4.toLocaleString("es-CO")}</strong> cuadrantes
                espaciales (~355 m) y <strong>{suppressedHourlyTotal}</strong> celdas horarias con menos de 5 reportes
                (<code>&lt; 5 suprimido por privacidad</code>).
              </li>
            </ul>
          </section>
        </div>

        <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-5 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}
