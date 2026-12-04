import { NextResponse } from "next/server";
import { getLiveAirStatus } from "@/lib/data-loader";

export const dynamic = "force-dynamic";

export async function GET() {
  const payload = await getLiveAirStatus();
  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": "public, s-maxage=600, stale-while-revalidate=300",
    },
  });
}
