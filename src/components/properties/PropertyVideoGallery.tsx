export type VideoPresentation = { kind: "embed" | "file" | "link"; src: string };

export function getVideoPresentation(rawUrl: string): VideoPresentation | null {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");

    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      if (id && /^[\w-]{6,}$/.test(id)) return { kind: "embed", src: `https://www.youtube-nocookie.com/embed/${id}` };
    }
    if (["youtube.com", "m.youtube.com", "youtube-nocookie.com"].includes(host)) {
      const id = url.searchParams.get("v") || url.pathname.match(/\/(?:embed|shorts|live)\/([\w-]+)/)?.[1];
      if (id && /^[\w-]{6,}$/.test(id)) return { kind: "embed", src: `https://www.youtube-nocookie.com/embed/${id}` };
    }
    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const id = url.pathname.match(/\/(?:video\/)?(\d+)/)?.[1];
      if (id) return { kind: "embed", src: `https://player.vimeo.com/video/${id}` };
    }
    if (/\.(mp4|webm|mov|ogg|ogv|m3u8)$/i.test(url.pathname)) return { kind: "file", src: url.toString() };
    return { kind: "link", src: url.toString() };
  } catch {
    return null;
  }
}
