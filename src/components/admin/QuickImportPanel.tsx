"use client";

import { useState } from "react";

type Result = {
  message: string;
  listingId?: string;
  status: string;
  duplicate: boolean;
  title: string;
  description: string;
  category: string;
  propertyType: string;
  location: string;
  amenities?: string[];
  price: number | null;
  currency: string | null;
  missingFields: string[];
  confidence: Record<string, number>;
  sourceUrl: string;
  acquisitionMethod?: string;
  requiresDuplicateReview?: boolean;
  candidates?: Array<{ id: string; kind: string; title: string; sourceUrl?: string | null; location?: string | null; price?: number | null; status?: string | null; similarity: number; classification: string; reasons: string[] }>;
  draft?: unknown;
};

export default function QuickImportPanel({ onImported }: { onImported: (listingId?: string) => void | Promise<void> }) {
  const [url, setUrl] = useState("");
  const [content, setContent] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError(""); setResult(null);
    try {
      const response = await fetch("/api/admin/ai-importer/quick-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim(), content, authorized }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not import this property.");
      setResult(data as Result);
      if (data.listingId) await onImported(data.listingId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not import this property.");
    } finally {
      setBusy(false);
    }
  }

  async function proceedWithFlaggedRecord() {
    if (!result?.draft) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/ai-importer/quick-import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "confirm-duplicate-review", draft: result.draft }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not save the flagged review record.");
      setResult(data as Result);
      await onImported(data.listingId);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save the flagged review record."); }
    finally { setBusy(false); }
  }

  return (
    <section className="mb-6 rounded-2xl border border-[#dce7dc] bg-white p-5 shadow-[0_2px_8px_rgba(31,48,35,.035)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#64856b]">Individual property import</p>
          <h2 className="mt-1 text-xl font-semibold">Quick Import with AI</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-[#718076]">Import from an accessible source or paste listing text/HTML when you have permission to use it but automated retrieval is unavailable. A page being publicly viewable does not itself grant reuse rights. Images are never imported.</p>
        </div>
        <span className="rounded-full bg-[#edf6eb] px-3 py-1.5 text-xs font-semibold text-[#47734c]">AI field mapping</span>
      </div>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <label className="block text-xs font-semibold text-[#59675d]">
          Property page URL (optional when pasting)
          <input type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="Add now or later in the review queue" className="mt-1.5 h-11 w-full rounded-lg border border-[#dce4da] px-3 text-sm font-normal outline-none focus:border-[#719579]" />
        </label>
        <label className="block text-xs font-semibold text-[#59675d]">Paste listing page text or HTML
          <textarea value={content} onChange={e => setContent(e.target.value)} rows={6} maxLength={150000} placeholder="If you have permission to reuse this listing information but the source blocks automated retrieval (HTTP 403), paste the listing content here. This will not request the source URL." className="mt-1.5 w-full rounded-lg border border-[#dce4da] p-3 text-sm font-normal outline-none focus:border-[#719579]" />
          <span className="mt-1 block font-normal text-[#829087]">Up to 150,000 characters. Pasted content is processed directly and saved for review without requiring a URL.</span>
        </label>
        <label className="flex items-start gap-2 rounded-lg bg-[#f7f9f6] p-3 text-xs leading-5 text-[#59675d]">
          <input type="checkbox" checked={authorized} onChange={e => setAuthorized(e.target.checked)} className="mt-0.5 accent-[#315a3d]" />
          I confirm I have permission to use this listing information on Nyumba-Finder. Access to a public page alone is not permission to reproduce its content.
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={busy || !authorized || (!content.trim() && !url.trim())} className="rounded-lg bg-[#284b35] px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Analysing page with AI…" : content.trim() ? "Extract pasted content & save for review" : "Fetch, extract & save for review"}
          </button>
          <span className="text-xs text-[#829087]">Private review only · No image downloads</span>
        </div>
      </form>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>}
      {result && <div className="mt-5 rounded-xl border border-[#dce7dc] bg-[#f9fbf8] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-[#365f40]">{result.message}</p>
          <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#526456]">{result.status.replaceAll("_", " ")}</span>
        </div>
        {result.requiresDuplicateReview && <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
          <p className="font-semibold">Inspect these matches before creating a review record</p>
          <div className="mt-2 space-y-2">{(result.candidates || []).map(candidate => <div key={candidate.kind + candidate.id} className="rounded-md bg-white/80 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2"><strong>{candidate.title}</strong><span>{candidate.classification.replaceAll("_", " ")} · {candidate.similarity}% similarity</span></div>
            <p className="mt-1 text-[#675634]">{candidate.kind === "PUBLISHED_PROPERTY" ? "Published Nyumba-Finder listing" : "Pending/imported listing"}{candidate.sourceUrl ? " · " + candidate.sourceUrl : ""}{candidate.location ? " · " + candidate.location : ""}</p>
            <p className="mt-1">{candidate.reasons.join(" · ")}</p>
          </div>)}</div>
          <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => void proceedWithFlaggedRecord()} className="rounded-lg bg-amber-900 px-3 py-2 font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Create flagged private review record"}</button><button type="button" onClick={() => setResult(null)} className="rounded-lg border border-amber-400 px-3 py-2 font-semibold">Cancel</button></div>
        </div>}
        <h3 className="mt-3 text-base font-semibold">{result.title}</h3>
        <p className="mt-1 text-xs leading-5 text-[#68766c]">{result.description}</p>
        <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg bg-white p-2.5"><span className="text-[#829087]">Category</span><p className="mt-1 font-semibold">{result.category} · {result.propertyType}</p></div>
          <div className="rounded-lg bg-white p-2.5"><span className="text-[#829087]">Location</span><p className="mt-1 font-semibold">{result.location || "Not detected"}</p></div>
          <div className="rounded-lg bg-white p-2.5"><span className="text-[#829087]">Price</span><p className="mt-1 font-semibold">{result.price == null ? "Not detected / verify currency" : (result.currency || "KES") + " " + result.price.toLocaleString()}</p></div>
          <div className="rounded-lg bg-white p-2.5"><span className="text-[#829087]">Duplicate check</span><p className="mt-1 font-semibold">{result.duplicate ? "Possible duplicate" : "No matching duplicate found"}</p></div>
        </div>
        {result.amenities && result.amenities.length > 0 && <p className="mt-3 text-xs text-[#59675d]"><strong>Amenities found:</strong> {result.amenities.join(", ")}</p>}
        {result.missingFields?.length > 0 && <p className="mt-3 text-xs leading-5 text-amber-800"><strong>Missing information:</strong> {result.missingFields.join(", ")}</p>}
        <a href={result.sourceUrl} target="_blank" rel="noreferrer" className="mt-3 inline-block break-all text-xs font-semibold text-[#477653] underline underline-offset-2">Open original property page ↗</a>
        <p className="mt-2 text-[11px] text-[#829087]">{result.requiresDuplicateReview ? "No review record has been created yet." : "Saved privately. Refresh the review queue below to inspect it before approval."}</p>
      </div>}
    </section>
  );
}
