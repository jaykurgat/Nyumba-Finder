import { ExternalLink, Play, Video } from "lucide-react";

function getVideoPresentation(rawUrl: string): { kind: "embed" | "file" | "link"; src: string } | null {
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

export function PropertyVideoGallery({ videos, title }: { videos?: string[]; title: string }) {
  const items = (videos ?? []).map((url) => ({ url, presentation: getVideoPresentation(url) })).filter((item): item is { url: string; presentation: NonNullable<ReturnType<typeof getVideoPresentation>> } => Boolean(item.presentation));
  if (!items.length) return null;

  return (
    <section className="rounded-none border bg-background p-4 shadow-sm md:p-5" aria-labelledby="property-videos-title">
      <div className="mb-3 flex items-center gap-2">
        <Video className="h-4 w-4 text-primary" aria-hidden="true" />
        <h2 id="property-videos-title" className="text-base font-semibold">Property videos</h2>
        <span className="text-xs text-muted-foreground">{items.length}</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {items.map(({ url, presentation }, index) => (
          <div key={`${url}-${index}`} className="min-w-0 overflow-hidden rounded-none border bg-muted/20">
            {presentation.kind === "embed" ? (
              <iframe
                src={presentation.src}
                title={`${title} video ${index + 1}`}
                className="aspect-video w-full"
                loading="lazy"
                referrerPolicy="strict-origin-when-cross-origin"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            ) : presentation.kind === "file" ? (
              <video src={presentation.src} controls playsInline preload="metadata" className="aspect-video w-full bg-black" aria-label={`${title} video ${index + 1}`}>
                Your browser does not support video playback. <a href={url}>Open the video</a>.
              </video>
            ) : (
              <a href={presentation.src} target="_blank" rel="noopener noreferrer" className="group flex aspect-video items-center justify-center gap-3 bg-[#f5f7f3] p-5 text-center text-sm font-semibold text-[#31543a] transition hover:bg-[#edf2e9]">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#31543a] text-white"><Play className="ml-0.5 h-5 w-5" fill="currentColor" /></span>
                <span className="flex items-center gap-1.5">Watch property video <ExternalLink className="h-3.5 w-3.5" /></span>
              </a>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

