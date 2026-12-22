"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin, Minus, Plus } from "lucide-react";

export type MapPosition = { lat: number; lng: number };
export type PropertyMapMarker = {
  id: string;
  position: MapPosition;
  label: string;
  title: string;
  kind?: "price" | "amenity" | "property";
};

type Viewport = { north: number; south: number; east: number; west: number; center: MapPosition; zoom: number };
type Props = {
  value: MapPosition | null;
  onChange?: (position: MapPosition) => void;
  interactive?: boolean;
  className?: string;
  heightClassName?: string;
  zoom?: number;
  markers?: PropertyMapMarker[];
  onMarkerSelect?: (id: string) => void;
  selectedMarkerId?: string | null;
  showPinInstructions?: boolean;
  onViewportChange?: (viewport: Viewport) => void;
};

const KENYA_CENTER: MapPosition = { lat: -0.0236, lng: 37.9062 };
let mapsLoader: Promise<any> | null = null;

function loadGoogleMaps(apiKey: string): Promise<any> {
  if (typeof window === "undefined") return Promise.reject(new Error("Maps are only available in the browser."));
  const existing = (window as any).google?.maps;
  if (existing) return Promise.resolve(existing);
  if (mapsLoader) return mapsLoader;

  mapsLoader = new Promise((resolve, reject) => {
    const prior = document.getElementById("nyumbafinder-google-maps") as HTMLScriptElement | null;
    if (prior) {
      prior.addEventListener("load", () => resolve((window as any).google.maps), { once: true });
      prior.addEventListener("error", () => reject(new Error("Google Maps could not be loaded.")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.id = "nyumbafinder-google-maps";
    script.src = "https://maps.googleapis.com/maps/api/js?key=" + encodeURIComponent(apiKey) + "&v=weekly&libraries=places";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve((window as any).google.maps);
    script.onerror = () => reject(new Error("Google Maps could not be loaded. Check the API key and API restrictions."));
    document.head.appendChild(script);
  }).catch((error) => {
    mapsLoader = null;
    throw error;
  });
  return mapsLoader;
}

export function InteractiveLocationMap({
  value,
  onChange,
  interactive = true,
  className = "",
  heightClassName = "h-64",
  zoom: initialZoom = 15,
  markers = [],
  onMarkerSelect,
  selectedMarkerId,
  showPinInstructions = true,
  onViewportChange,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const pinRef = useRef<any>(null);
  const markerRefs = useRef<any[]>([]);
  const listenersRef = useRef<any[]>([]);
  const callbacksRef = useRef({ onChange, onMarkerSelect, onViewportChange });
  const [status, setStatus] = useState<"loading" | "ready" | "missing-key" | "error">("loading");

  callbacksRef.current = { onChange, onMarkerSelect, onViewportChange };
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  useEffect(() => {
    let cancelled = false;
    if (!apiKey) {
      setStatus("missing-key");
      return;
    }
    if (!hostRef.current) return;

    loadGoogleMaps(apiKey).then((maps) => {
      if (cancelled || !hostRef.current) return;
      const start = value ?? markers[0]?.position ?? KENYA_CENTER;
      const map = new maps.Map(hostRef.current, {
        center: start,
        zoom: value ? initialZoom : markers.length ? 11 : 6,
        mapTypeId: "roadmap",
        mapTypeControl: true,
        mapTypeControlOptions: { position: maps.ControlPosition.TOP_RIGHT, mapTypeIds: ["roadmap", "satellite", "hybrid", "terrain"] },
        fullscreenControl: true,
        streetViewControl: false,
        clickableIcons: false,
        gestureHandling: interactive ? "greedy" : "cooperative",
      });
      mapRef.current = map;

      if (interactive && onChange && markers.length === 0) {
        const pin = new maps.Marker({ map, position: start, draggable: true, title: "Drag to adjust property location" });
        pinRef.current = pin;
        listenersRef.current.push(pin.addListener("dragend", (event: any) => {
          if (event.latLng) callbacksRef.current.onChange?.({ lat: event.latLng.lat(), lng: event.latLng.lng() });
        }));
        listenersRef.current.push(map.addListener("click", (event: any) => {
          if (!event.latLng) return;
          const next = { lat: event.latLng.lat(), lng: event.latLng.lng() };
          pin.setPosition(next);
          callbacksRef.current.onChange?.(next);
        }));
      }

      listenersRef.current.push(map.addListener("idle", () => {
        const bounds = map.getBounds();
        const center = map.getCenter();
        if (!bounds || !center) return;
        const ne = bounds.getNorthEast();
        const sw = bounds.getSouthWest();
        callbacksRef.current.onViewportChange?.({
          north: ne.lat(), south: sw.lat(), east: ne.lng(), west: sw.lng(),
          center: { lat: center.lat(), lng: center.lng() }, zoom: map.getZoom() ?? initialZoom,
        });
      }));
      setStatus("ready");
    }).catch(() => {
      if (!cancelled) setStatus("error");
    });

    return () => {
      cancelled = true;
      listenersRef.current.forEach((listener) => listener.remove?.());
      listenersRef.current = [];
      markerRefs.current.forEach((marker) => marker.setMap(null));
      markerRefs.current = [];
      pinRef.current?.setMap(null);
      pinRef.current = null;
      mapRef.current = null;
    };
  // The map is intentionally created once per component instance.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (value) {
      map.setCenter(value);
      if (pinRef.current) pinRef.current.setPosition(value);
    }
  }, [value?.lat, value?.lng]);

  useEffect(() => {
    const map = mapRef.current;
    const maps = (window as any).google?.maps;
    if (!map || !maps) return;
    markerRefs.current.forEach((marker) => marker.setMap(null));
    markerRefs.current = markers.map((item) => {
      const isSelected = selectedMarkerId === item.id;
      const isAmenity = item.kind === "amenity";
      const marker = new maps.Marker({
        map,
        position: item.position,
        title: item.title,
        label: isAmenity ? undefined : { text: item.label, color: "#ffffff", fontSize: "11px", fontWeight: "600" },
        icon: isAmenity ? {
          path: maps.SymbolPath.CIRCLE, scale: isSelected ? 8 : 6,
          fillColor: isSelected ? "#f28c28" : "#244c2c", fillOpacity: 1,
          strokeColor: "#ffffff", strokeWeight: 2,
        } : undefined,
        zIndex: isSelected ? 1000 : undefined,
      });
      marker.addListener("click", () => callbacksRef.current.onMarkerSelect?.(item.id));
      return marker;
    });
    if (selectedMarkerId) {
      const selected = markers.find((item) => item.id === selectedMarkerId);
      if (selected) map.panTo(selected.position);
    }
  }, [markers, selectedMarkerId, status]);

  function zoomBy(delta: number) {
    const map = mapRef.current;
    if (map) map.setZoom(Math.max(5, Math.min(20, (map.getZoom() ?? initialZoom) + delta)));
  }

  return (
    <div className={"relative overflow-hidden rounded-xl border bg-muted " + heightClassName + " " + className}>
      <div ref={hostRef} className="absolute inset-0 h-full w-full" aria-label="Google Maps property location map" />
      {status !== "ready" && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#f1f3ef] px-5 text-center">
          <div className="max-w-sm">
            <MapPin className="mx-auto h-7 w-7 text-[#60715b]" />
            <p className="mt-2 text-sm font-semibold text-[#26372d]">
              {status === "missing-key" ? "Google Maps API key not configured" : status === "error" ? "Google Maps could not be loaded" : "Loading Google Maps…"}
            </p>
            {status === "missing-key" && <p className="mt-1 text-xs leading-5 text-[#687066]">Add NEXT_PUBLIC_GOOGLE_MAPS_API_KEY to the project environment to display the map.</p>}
            {status === "error" && <p className="mt-1 text-xs leading-5 text-[#687066]">Check that Maps JavaScript API is enabled and the browser key allows this website.</p>}
          </div>
        </div>
      )}
      {status === "ready" && interactive && showPinInstructions && (
        <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-lg bg-white/95 px-3 py-2 text-xs font-medium text-[#26372d] shadow-sm">
          {value ? "Drag the pin or click the map to adjust the location" : "Click the map to place the property pin"}
        </div>
      )}
      {status === "ready" && (
        <div className="absolute bottom-3 right-3 z-10 flex overflow-hidden rounded-lg border bg-white shadow-sm">
          <button type="button" aria-label="Zoom in" className="flex h-9 w-9 items-center justify-center hover:bg-muted" onClick={() => zoomBy(1)}><Plus className="h-4 w-4" /></button>
          <button type="button" aria-label="Zoom out" className="flex h-9 w-9 items-center justify-center border-l hover:bg-muted" onClick={() => zoomBy(-1)}><Minus className="h-4 w-4" /></button>
        </div>
      )}
    </div>
  );
}
