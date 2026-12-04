interface FooterSourcesProps {
  onOpenMethodology: () => void;
}

export function FooterSources({ onOpenMethodology }: FooterSourcesProps) {
  return (
    <footer className="mt-6 border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-1.5 px-4 py-4 text-[11px] text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="space-y-0.5 leading-snug">
          <p>
            <strong className="text-slate-700">Fuentes:</strong> Open-Meteo (CC BY 4.0) · SIATA/AMVA (2023–2024) ·
            MEData Hurto (corte 2023-11) y Vial (corte 2021-09, CC BY-SA 4.0) · OSM.
          </p>
          <p>
            <strong className="text-slate-700">Ley 1581:</strong> agregados sin PII, conteos 1–4 suprimidos · Perfil
            histórico relativo, no alerta en vivo.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenMethodology}
          className="w-fit shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-950"
        >
          Metodología y fuentes
        </button>
      </div>
    </footer>
  );
}
