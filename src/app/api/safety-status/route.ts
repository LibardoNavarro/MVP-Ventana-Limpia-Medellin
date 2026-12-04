import { NextResponse } from "next/server";
import { getSafetyStatus } from "@/lib/data-loader";

export const dynamic = "force-dynamic";

export async function GET() {
  const payload = await getSafetyStatus();
  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=600",
    },
  });
}
