import { Database, Lock, Scale } from "lucide-react";
import type { AirStatusResponse, HistoricalSummary, SafetySummary } from "@/lib/types";

interface FooterSourcesProps {
  airStatus: AirStatusResponse;
  historical: HistoricalSummary;
  safetySummary: SafetySummary;
}

export function FooterSources({ airStatus, historical, safetySummary }: FooterSourcesProps) {
  const suppressedTotal = Object.values(safetySummary.metadata.privacy_compliance.suppressed_cells_audit).reduce(
    (sum, n) => sum + n,
    0
  );

  return (
    <footer className="mt-12 border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-900">
              <Database className="h-3.5 w-3.5 text-emerald-600" />
              Fuentes abiertas y licencias
            </div>
            <ul className="space-y-1.5 text-xs leading-relaxed text-slate-600">
              {historical.metadata.sources.map((src) => (
                <li key={src.name}>
                  <strong className="text-slate-800">{src.name}</strong> ({src.license}) — corte:{" "}
                  <span className="tabular-nums">{src.cutoff}</span>.
                </li>
              ))}
              {safetySummary.metadata.sources.map((src) => (
                <li key={src.id}>
                  <strong className="text-slate-800">{src.name}</strong> ({src.license}) — corte:{" "}
                  <span className="tabular-nums">{src.cutoff_date}</span> ({src.analysis_window}).
                </li>
              ))}
              <li>
                <strong className="text-slate-800">Polígonos Comunas de Medellín</strong> — Capa{" "}
                <code>Limite_Comuna_Corregimiento</code> (DAP / GeoMedellín vía ArcGIS FeatureServer público).
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-900">
              <Scale className="h-3.5 w-3.5 text-sky-600" />
              Estándares y honestidad metodológica
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              <strong>Estándares aire:</strong> {historical.metadata.standards.ica_colombia_pm25}.{" "}
              {historical.metadata.standards.who_2021_pm25}.
            </p>
            <p className="text-xs leading-relaxed text-slate-600">{airStatus.methodologyNote}</p>
            <p className="text-xs leading-relaxed text-slate-600">
              <strong>Seguridad peatonal:</strong> {safetySummary.metadata.disclaimer}{" "}
              {safetySummary.metadata.methodology.risk_formula}
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-900">
              <Lock className="h-3.5 w-3.5 text-slate-700" />
              Corte, resiliencia y privacidad
            </div>
            <p className="text-xs leading-relaxed text-slate-600 tabular-nums">
              <strong>Último corte del pronóstico:</strong>{" "}
              {airStatus.isFallback
                ? `Respaldo (${airStatus.snapshotRange})`
                : airStatus.fetchedAtUtc.replace("T", " ").slice(0, 19) + " UTC"}{" "}
              · Caché servidor: {airStatus.cacheTtlSeconds / 60} min.
            </p>
            <p className="text-xs leading-relaxed text-slate-600">
              <strong>Cumplimiento Ley 1581 de 2012:</strong> no recolectamos datos personales, GPS ni cookies de
              rastreo. En seguridad peatonal se eliminan coordenadas puntuales, direcciones, radicados y atributos
              personales; solo se muestran agregados por comuna/franja y se suprimen conteos entre 1 y 4 ({suppressedTotal}{" "}
              celdas horarias suprimidas en la auditoría actual).
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 text-[11px] text-slate-500">
          <span>Ventana Limpia Medellín · Reto académico &ldquo;De los datos abiertos al MVP con IA&rdquo; (UNAL)</span>
          <span>Cero cifras inventadas · Pipeline reproducible en Python + Next.js App Router</span>
        </div>
      </div>
    </footer>
  );
}
