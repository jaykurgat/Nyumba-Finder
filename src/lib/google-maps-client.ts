let browserKeyPromise: Promise<string | null> | null = null;
let mapsPromise: Promise<any | null> | null = null;

async function getBrowserKey(): Promise<string | null> {
  if (!browserKeyPromise) {
    browserKeyPromise = fetch("/api/maps-config", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        const data = await response.json() as { apiKey?: unknown };
        return typeof data.apiKey === "string" && data.apiKey.trim() ? data.apiKey.trim() : null;
      })
      .catch(() => null);
  }
  return browserKeyPromise;
}

/**
 * Loads the browser-restricted Google Maps key from the server configuration
 * endpoint and loads the Maps JavaScript API once for the current page.
 * The browser key is intentionally public and must be restricted by HTTP
 * referrer and by the exact APIs used by this website.
 */
export function loadGoogleMaps(): Promise<any | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const existing = (window as any).google?.maps;
  if (existing) return Promise.resolve(existing);
  if (mapsPromise) return mapsPromise;

  mapsPromise = getBrowserKey().then((apiKey) => {
    if (!apiKey) return null;
    return new Promise<any>((resolve, reject) => {
      const prior = document.getElementById("nyumbafinder-google-maps") as HTMLScriptElement | null;
      if (prior) {
        if ((window as any).google?.maps) {
          resolve((window as any).google.maps);
          return;
        }
        prior.addEventListener("load", () => resolve((window as any).google.maps), { once: true });
        prior.addEventListener("error", () => reject(new Error("Google Maps could not be loaded.")), { once: true });
        return;
      }

      const script = document.createElement("script");
      script.id = "nyumbafinder-google-maps";
      script.src = "https://maps.googleapis.com/maps/api/js?key=" + encodeURIComponent(apiKey) + "&v=weekly&libraries=places";
      script.async = true;
      script.defer = true;
      script.onload = () => {
        const maps = (window as any).google?.maps;
        if (maps) resolve(maps);
        else reject(new Error("Google Maps loaded without exposing the Maps JavaScript API."));
      };
      script.onerror = () => reject(new Error("Google Maps could not be loaded. Check the browser key, billing status and API restrictions."));
      document.head.appendChild(script);
    });
  }).catch((error) => {
    mapsPromise = null;
    throw error;
  });
  return mapsPromise;
}
