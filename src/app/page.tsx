import { DashboardClient } from "@/components/DashboardClient";
import {
  getLiveAirStatus,
  loadComunasGeoJson,
  loadHistoricalSummary,
  loadSafetySummary,
} from "@/lib/data-loader";

export const revalidate = 600;

export default async function HomePage() {
  const [initialAirStatus, historical, comunasGeoJson, safetySummary] = await Promise.all([
    getLiveAirStatus(),
    Promise.resolve(loadHistoricalSummary()),
    Promise.resolve(loadComunasGeoJson()),
    Promise.resolve(loadSafetySummary()),
  ]);

  return (
    <DashboardClient
      initialAirStatus={initialAirStatus}
      historical={historical}
      comunasGeoJson={comunasGeoJson}
      safetySummary={safetySummary}
    />
  );
}
