import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type NearbyPlace = { id: string; name: string; category: string; distanceKm: number; lat: number; lng: number; source: string };
type GooglePlace = {
  id?: string;
  displayName?: { text?: string };
  location?: { latitude?: number; longitude?: number };
  primaryType?: string;
  types?: string[];
};

const TYPE_CATEGORIES: Record<string, string> = {
  supermarket: "Shopping", shopping_mall: "Shopping", grocery_store: "Shopping", convenience_store: "Shopping", market: "Shopping",
  school: "Schools", primary_school: "Schools", secondary_school: "Schools", university: "Schools", preschool: "Schools",
  hospital: "Healthcare", medical_center: "Healthcare", doctor: "Healthcare", pharmacy: "Healthcare", dentist: "Healthcare",
  park: "Parks", garden: "Parks", playground: "Parks", national_park: "Parks",
  gym: "Fitness", fitness_center: "Fitness", sports_club: "Fitness", sports_complex: "Fitness",
  bus_station: "Transport", transit_station: "Transport", train_station: "Transport", subway_station: "Transport",
  restaurant: "Food & drink", cafe: "Food & drink", coffee_shop: "Food & drink", bakery: "Food & drink", meal_takeaway: "Food & drink",
  bank: "Services", atm: "Services", post_office: "Services", laundry: "Services", gas_station: "Services",
};

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const rad = (value: number) => value * Math.PI / 180;
  const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function diversify(places: NearbyPlace[]) {
  const categories = ["Shopping", "Schools", "Healthcare", "Parks", "Fitness", "Transport", "Food & drink", "Services"];
  const groups = new Map(categories.map((category) => [category, places.filter((place) => place.category === category).sort((a, b) => a.distanceKm - b.distanceKm)]));
  const output: NearbyPlace[] = [];
  for (let index = 0; index < 20; index += 1) {
    for (const category of categories) {
      const place = groups.get(category)?.[index];
      if (place) output.push(place);
      if (output.length >= 80) return output;
    }
  }
  return output;
}

export async function GET(request: NextRequest) {
  const params = new URL(request.url).searchParams;
  const lat = Number(params.get("lat")), lng = Number(params.get("lng"));
  const radius = Math.max(250, Math.min(5000, Number(params.get("radius")) || 5000));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ message: "A valid property latitude and longitude are required." }, { status: 400 });
  }

  let manualPlaces: NearbyPlace[] = [];
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: "manual_map_amenities_v1" }, select: { value: true } });
    const saved = row ? JSON.parse(row.value) : [];
    if (Array.isArray(saved)) manualPlaces = saved
      .filter((item) => item && typeof item.id === "string" && typeof item.name === "string" && typeof item.lat === "number" && typeof item.lng === "number")
      .map((item) => ({ id: "manual:" + item.id, name: item.name, category: item.category, distanceKm: distanceKm(lat, lng, item.lat, item.lng), lat: item.lat, lng: item.lng, source: "NyumbaFinder" }))
      .filter((place) => place.distanceKm <= radius / 1000);
  } catch { manualPlaces = []; }

  const apiKey = process.env.GOOGLE_MAPS_SERVER_API_KEY;
  if (!apiKey) return NextResponse.json({ places: diversify(manualPlaces), radiusMeters: radius, source: "NyumbaFinder" }, { headers: { "Cache-Control": "no-store" } });

  try {
    const response = await fetch("https://places.googleapis.com/v1/places:searchNearby", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "places.id,places.displayName,places.location,places.primaryType,places.types",
      },
      body: JSON.stringify({
        includedTypes: [
          "supermarket", "shopping_mall", "grocery_store", "convenience_store", "market",
          "school", "primary_school", "secondary_school", "university", "preschool",
          "hospital", "medical_center", "doctor", "pharmacy", "dentist",
          "park", "garden", "playground", "gym", "fitness_center", "sports_complex",
          "bus_station", "transit_station", "train_station",
          "restaurant", "cafe", "coffee_shop", "bakery",
          "bank", "atm", "post_office", "laundry", "gas_station",
        ],
        maxResultCount: 20,
        rankPreference: "DISTANCE",
        locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius } },
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error("Google Places Nearby Search failed");
    const payload = await response.json() as { places?: GooglePlace[] };
    const googlePlaces = (payload.places || []).flatMap((place): NearbyPlace[] => {
      const pointLat = place.location?.latitude, pointLng = place.location?.longitude;
      if (typeof pointLat !== "number" || typeof pointLng !== "number" || !place.id) return [];
      const types = [place.primaryType, ...(place.types || [])].filter((value): value is string => Boolean(value));
      const category = types.map((type) => TYPE_CATEGORIES[type]).find(Boolean) || "Services";
      return [{
        id: "google:" + place.id,
        name: place.displayName?.text || "Nearby place",
        category,
        distanceKm: distanceKm(lat, lng, pointLat, pointLng),
        lat: pointLat,
        lng: pointLng,
        source: "Google Places",
      }];
    });
    const merged = [...googlePlaces, ...manualPlaces];
    const unique = [...new Map(merged.map((place) => [place.id, place])).values()];
    return NextResponse.json({ places: diversify(unique), radiusMeters: radius, source: "Google Places" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ places: diversify(manualPlaces), radiusMeters: radius, source: "NyumbaFinder" }, { headers: { "Cache-Control": "no-store" } });
  }
}
