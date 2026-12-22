import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const apiKey = process.env.GOOGLE_MAPS_BROWSER_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { message: "Google Maps browser key is not configured." },
      { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }

  // This key is designed for browser use and is protected by Google Cloud
  // HTTP-referrer and API restrictions. Never return the server key here.
  return NextResponse.json(
    { apiKey },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
