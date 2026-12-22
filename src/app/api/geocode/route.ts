import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const apiKey = process.env.GOOGLE_MAPS_SERVER_API_KEY;
  if (!apiKey) return NextResponse.json({ message: "Google Maps geocoding is not configured." }, { status: 503 });

  let body: { address?: string; lat?: number; lng?: number };
  try { body = await request.json(); } catch { return NextResponse.json({ message: "A valid JSON request is required." }, { status: 400 }); }

  const address = typeof body.address === "string" ? body.address.trim().slice(0, 200) : "";
  const hasCoordinates = typeof body.lat === "number" && typeof body.lng === "number"
    && Number.isFinite(body.lat) && Number.isFinite(body.lng)
    && Math.abs(body.lat) <= 90 && Math.abs(body.lng) <= 180;
  if (!address && !hasCoordinates) return NextResponse.json({ message: "Provide an address or valid coordinates." }, { status: 400 });

  const params = new URLSearchParams({ key: apiKey });
  if (address) {
    params.set("address", address);
    params.set("region", "ke");
  } else {
    params.set("latlng", String(body.lat) + "," + String(body.lng));
  }

  try {
    const response = await fetch("https://maps.googleapis.com/maps/api/geocode/json?" + params.toString(), { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error("Google Geocoding request failed");
    const data = await response.json() as {
      status?: string;
      error_message?: string;
      results?: Array<{ formatted_address?: string; geometry?: { location?: { lat?: number; lng?: number } }; place_id?: string }>;
    };
    const result = data.results?.[0];
    const location = result?.geometry?.location;
    if (data.status !== "OK" || !result || typeof location?.lat !== "number" || typeof location.lng !== "number") {
      return NextResponse.json({ message: data.status === "ZERO_RESULTS" ? "No matching location was found." : "Google Geocoding could not resolve that location." }, { status: 404 });
    }
    return NextResponse.json({ formattedAddress: result.formatted_address, latitude: location.lat, longitude: location.lng, placeId: result.place_id });
  } catch {
    return NextResponse.json({ message: "Google Geocoding is temporarily unavailable." }, { status: 502 });
  }
}
