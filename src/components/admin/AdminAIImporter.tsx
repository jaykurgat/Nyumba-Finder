"use client";

import Link from "next/link";
import QuickImportPanel from "./QuickImportPanel";
import ReviewCompletionPanel from "./ReviewCompletionPanel";
import { downloadAdminCsv } from "@/lib/admin-csv";
import { useEffect, useState } from "react";
import { PROPERTY_AMENITIES } from "@/lib/property-amenities";

type Source = {
  id: string; name: string; baseUrl: string; listingUrl: string | null; listingPatterns: string[]; enabled: boolean;
  accessApproved: boolean; redisplayAllowed: boolean; lastRunAt: string | null; lastError: string | null;
};
type ScanItem = { id: string; url: string; status: string; attempts: number; error: string | null; updatedAt: string; };
type Scan = { id: string; status: string; discovered: number; processed: number; queued: number; possibleDuplicates: number; rejected: number; failed: number; source: { name: string }; items: ScanItem[]; };
type Listing = {
  id: string; title: string; description: string; price: number | null; bedrooms: number | null;
  bathrooms: number | null; propertyType: string | null; location: string; sourceUrl: string;
  sizeSqm: number | null; amenities: string[];
  imageUrls: string[]; status: string; source: { name: string; redisplayAllowed: boolean };
  reviewImages: { id: string; kind: "PROPERTY" | "LOGO" | "BANNER" | "UNRELATED"; reusePermitted: boolean; position: number; mimeType: string; sourceUrl: string | null }[];
  rawData: Record<string, unknown> | null;
};
type LocationOption = { id: string; name: string; label: string; countyId: string; countyName: string; parentName: string | null; latitude: number | null; longitude: number | null };

const money = (value: number | null) => value == null ? "Price not detected" : "KES " + value.toLocaleString("en-KE");

function quickImportReview(rawData: Listing["rawData"]) {
  const value = rawData?.quickImport;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  const confidence = data.confidence && typeof data.confidence === "object" && !Array.isArray(data.confidence)
    ? Object.entries(data.confidence as Record<string, unknown>).filter((entry): entry is [string, number] => typeof entry[1] === "number")
    : [];
  const evidence = data.fieldEvidence && typeof data.fieldEvidence === "object" && !Array.isArray(data.fieldEvidence)
    ? Object.entries(data.fieldEvidence as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === "string" && !!entry[1].trim())
    : [];
  const missing = Array.isArray(data.missingFields) ? data.missingFields.filter((field): field is string => typeof field === "string") : [];
  const contradictions = Array.isArray(data.contradictions) ? data.contradictions.filter((item): item is { field: string; values: string[]; evidence: string[] } =>
    !!item && typeof item === "object" && typeof (item as { field?: unknown }).field === "string" &&
    Array.isArray((item as { values?: unknown }).values) && Array.isArray((item as { evidence?: unknown }).evidence)) : [];
  return { confidence, evidence, missing, contradictions };
}

export default function AdminAIImporter() {
  const [sources, setSources] = useState<Source[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [scans, setScans] = useState<Scan[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [listingUrl, setListingUrl] = useState("");
  const [patterns, setPatterns] = useState("");
  const [accessApproved, setAccessApproved] = useState(false);
  const [redisplayAllowed, setRedisplayAllowed] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [editingListingId, setEditingListingId] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editLocationNodeId, setEditLocationNodeId] = useState("");
  const [locationOptions, setLocationOptions] = useState<LocationOption[]>([]);
  const [editPropertyType, setEditPropertyType] = useState("");
  const [editCategory, setEditCategory] = useState("RESIDENTIAL");
  const [editListingType, setEditListingType] = useState("FOR_SALE");
  const [editPricePeriod, setEditPricePeriod] = useState("ONE_TIME");
  const [editCurrency, setEditCurrency] = useState("KES");
  const [editBedrooms, setEditBedrooms] = useState("");
  const [editBathrooms, setEditBathrooms] = useState("");
  const [editArea, setEditArea] = useState("");
  const [editAmenities, setEditAmenities] = useState<string[]>([]);
  const [newAmenity, setNewAmenity] = useState("");

  async function load() {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/admin/ai-importer", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to load importer.");
      setSources(data.sources || []); setListings(data.listings || []); setScans(data.scans || []);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load importer."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!editingListingId || editLocation.trim().length < 2) { setLocationOptions([]); return; }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/locations?q=" + encodeURIComponent(editLocation) + "&level=SEARCHABLE", { cache: "no-store" });
        const data = await response.json();
        if (!cancelled) setLocationOptions(Array.isArray(data.locations) ? data.locations : []);
      } catch { if (!cancelled) setLocationOptions([]); }
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [editingListingId, editLocation]);

  async function saveSource(event: React.FormEvent) {
    event.preventDefault(); setBusy("save"); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/ai-importer", {
        method: editingId ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: editingId ? "update-source" : "save-source", id: editingId || undefined, name, baseUrl, listingUrl, listingPatterns: patterns.split("\n").map(v => v.trim()).filter(Boolean), accessApproved, redisplayAllowed, enabled, accessMethod: "AUTHORIZED_WEB" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not save source.");
      setNotice(editingId ? "Source updated." : "Source saved. It will only be scanned when enabled and approved.");
      resetSourceForm();
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save source."); }
    finally { setBusy(""); }
  }

  function resetSourceForm() {
    setEditingId(""); setName(""); setBaseUrl(""); setListingUrl(""); setPatterns("");
    setAccessApproved(false); setRedisplayAllowed(false); setEnabled(false);
  }

  function editSource(source: Source) {
    setEditingId(source.id); setName(source.name); setBaseUrl(source.baseUrl);
    setListingUrl(source.listingUrl || ""); setPatterns((source.listingPatterns || []).join("\n")); setAccessApproved(source.accessApproved);
    setRedisplayAllowed(source.redisplayAllowed); setEnabled(source.enabled);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function removeSource(source: Source) {
    if (!window.confirm("Remove " + source.name + "? Sources with import history cannot be deleted; you can disable those instead.")) return;
    setBusy("delete:" + source.id); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/ai-importer?id=" + encodeURIComponent(source.id), { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not remove source.");
      setNotice(data.message || "Source removed.");
      if (editingId === source.id) resetSourceForm();
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not remove source."); }
    finally { setBusy(""); }
  }

  async function processScan(scanId: string) {
    let finished = false;
    while (!finished) {
      const response = await fetch("/api/admin/ai-importer/worker", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scanId }) });
      const raw = await response.text();
      let data: any;
      try { data = JSON.parse(raw); } catch { throw new Error("Worker HTTP " + response.status + " returned non-JSON: " + raw.slice(0, 240)); }
      if (!response.ok) throw new Error(data.message || "Scan worker failed (HTTP " + response.status + ").");
      if (data.scan) { const s = data.scan; setNotice("Processing: " + s.processed + "/" + s.discovered + " · " + s.queued + " queued · " + s.possibleDuplicates + " duplicates · " + s.failed + " failed."); }
      finished = data.done === true;
      if (data.busy) await new Promise(resolve => setTimeout(resolve, 1000));
      await load();
    }
    setNotice("Scan completed. Check the scan totals and review queue.");
  }

  async function runSource(sourceName: string) {
    setBusy("run:" + sourceName); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/ai-importer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start-scan", name: sourceName }) });
      const raw = await response.text(); let data: any;
      try { data = JSON.parse(raw); } catch { throw new Error("Scan start HTTP " + response.status + " returned non-JSON: " + raw.slice(0, 240)); }
      if (!response.ok) throw new Error(data.message || "Could not start scan.");
      await load(); await processScan(data.scan.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Source scan failed."); await load(); }
    finally { setBusy(""); }
  }

  async function resumeScan(scanId: string) {
    setBusy("scan:" + scanId); setError("");
    try { await processScan(scanId); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to resume scan."); }
    finally { setBusy(""); }
  }

  async function review(id: string, action: "approve" | "reject") {
    setBusy(id); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/ai-importer", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Review action failed.");
      setNotice(data.message || "Review saved."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Review action failed."); }
    finally { setBusy(""); }
  }

  async function markDistinct(id: string) {
    if (!window.confirm("After comparing the recorded matches, mark this property as distinct? It will remain private and still needs normal approval.")) return;
    setBusy(id); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/ai-importer", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action: "mark-distinct" }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not resolve duplicate review.");
      setNotice(data.message); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not resolve duplicate review."); }
    finally { setBusy(""); }
  }

  async function saveListingEdits(id: string) {
    setBusy("edit:" + id); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/ai-importer", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        id, action: "edit-listing", title: editTitle, description: editDescription,
        price: editPrice === "" ? null : Number(editPrice), location: editLocation, locationNodeId: editLocationNodeId, propertyType: editPropertyType,
        propertyCategory: editCategory, listingType: editListingType, pricePeriod: editPricePeriod,
        currency: editCurrency,
        bedrooms: editBedrooms === "" ? null : Number(editBedrooms), bathrooms: editBathrooms === "" ? null : Number(editBathrooms),
        sizeSqm: editArea === "" ? null : Number(editArea), amenities: editAmenities,
      }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not save listing edits.");
      setEditingListingId(""); setNotice("Listing corrections saved. Review it again before approval."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save listing edits."); }
    finally { setBusy(""); }
  }

  function beginListingEdit(item: Listing) {
    setEditingListingId(item.id); setEditTitle(item.title); setEditDescription(item.description || "");
    setEditPrice(item.price == null ? "" : String(item.price)); setEditLocation(item.location || "");
    setEditPropertyType(item.propertyType || "");
    const quick = item.rawData?.quickImport as Record<string, unknown> | undefined;
    setEditLocationNodeId(typeof quick?.locationNodeId === "string" ? quick.locationNodeId : "");
    setEditCategory(typeof quick?.propertyCategory === "string" ? quick.propertyCategory : "RESIDENTIAL");
    setEditListingType(typeof quick?.listingType === "string" ? quick.listingType : "FOR_SALE");
    setEditPricePeriod(typeof quick?.pricePeriod === "string" ? quick.pricePeriod : "ONE_TIME");
    setEditCurrency(typeof quick?.currency === "string" ? quick.currency : "KES");
    setEditBedrooms(item.bedrooms == null ? "" : String(item.bedrooms));
    setEditBathrooms(item.bathrooms == null ? "" : String(item.bathrooms));
    setEditArea(item.sizeSqm == null ? "" : String(item.sizeSqm));
    setEditAmenities(Array.isArray(item.amenities) ? item.amenities : []);
    setNewAmenity("");
  }

  return (
    <main className="min-h-screen bg-[#f6f8f5] text-[#26372d]">
      <header className="border-b border-[#e2e7df] bg-white">
        <div className="mx-auto flex max-w-[1440px] items-center gap-4 px-5 py-4">
          <Link href="/admin" className="text-sm font-semibold">NyumbaFinder Admin</Link>
          <span className="text-sm text-[#839087]">/ AI property importer</span>
          <button onClick={() => void load()} className="ml-auto rounded-lg border border-[#dce4da] px-3 py-2 text-xs font-semibold hover:bg-[#f6f8f5]">Refresh</button>
        </div>
      </header>
      <div className="mx-auto max-w-[1440px] px-5 py-7">
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#64856b]">Inventory discovery</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">AI property importer</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[#718076]">Discover residential properties for sale from approved sources. Extracted listings remain private until you review and approve them.</p>
        </div>
        {error && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="mb-4 rounded-lg border border-[#cbdcc9] bg-[#f0f6ee] px-4 py-3 text-sm text-[#426c49]">{notice}</p>}
        <QuickImportPanel onImported={async (listingId) => {
          await load();
          setNotice("Private review record saved. Complete the listing details, location, amenities and review steps below.");
          if (listingId) {
            const response = await fetch("/api/admin/ai-importer", { cache: "no-store" });
            const data = await response.json();
            const item = (data.listings as Listing[] | undefined)?.find(listing => listing.id === listingId);
            if (item) {
              beginListingEdit(item);
              window.setTimeout(() => {
                const row = document.getElementById("imported-listing-" + listingId);
                if (row instanceof HTMLDetailsElement) row.open = true;
                row?.scrollIntoView({ behavior: "smooth", block: "center" });
              }, 100);
            }
          }
        }} />

        <section className="grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(320px,.9fr)]">
          <div className="rounded-2xl border border-[#e1e7df] bg-white p-5 shadow-[0_2px_8px_rgba(31,48,35,.035)]">
            <div className="mb-4"><h2 className="text-lg font-semibold">Approved source websites</h2><p className="mt-1 text-xs leading-5 text-[#7a877d]">Add a website only when you have permission to access it automatically. Image reuse requires separate permission.</p></div>
            <div className="space-y-3">
              {sources.map(source => <details key={source.id} className="group rounded-xl border border-[#edf0eb] bg-white">
                <summary className="grid cursor-pointer list-none grid-cols-[minmax(180px,1.4fr)_minmax(170px,1fr)_minmax(130px,.8fr)_auto] items-center gap-3 px-3 py-3 [&::-webkit-details-marker]:hidden"><span className="truncate text-sm font-semibold">{source.name}</span><span className="truncate text-xs text-[#7b887e]">{source.baseUrl}</span><span className="text-xs text-[#78857b]">{source.redisplayAllowed ? "Image reuse approved" : "No image reuse permission"}</span><span className="flex items-center gap-2"><span className={"rounded-full px-2.5 py-1 text-[11px] font-semibold " + (source.enabled && source.accessApproved ? "bg-[#edf6eb] text-[#47734c]" : "bg-[#f4f1e9] text-[#8a7444]")}>{source.enabled && source.accessApproved ? "Ready" : "Disabled"}</span><span className="text-[#7b887e] transition-transform group-open:rotate-180">⌄</span></span></summary>
                <div className="border-t border-[#edf0eb] p-3">
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#78857b]"><span>{source.redisplayAllowed ? "Image reuse approved" : "No image reuse permission"}</span><div className="flex flex-wrap gap-2"><button disabled={!!busy} onClick={() => editSource(source)} className="rounded-lg border border-[#dce4da] px-3 py-2 font-semibold text-[#365f40] disabled:opacity-40">Edit</button><button disabled={!!busy} onClick={() => void removeSource(source)} className="rounded-lg border border-[#eadbd6] px-3 py-2 font-semibold text-[#986254] disabled:opacity-40">{busy === "delete:" + source.id ? "Removing…" : "Remove"}</button><button disabled={!source.enabled || !source.accessApproved || !!busy} onClick={() => void runSource(source.name)} className="rounded-lg bg-[#284b35] px-3 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">{busy === "run:" + source.name ? "Scanning…" : "Scan source"}</button></div></div>
                {source.lastError && <p className="mt-2 whitespace-pre-wrap text-xs text-red-700">{source.lastError}</p>}
                </div>
              </details>)}
              {sources.length === 0 && <p className="rounded-xl border border-dashed border-[#dfe6dd] px-4 py-6 text-center text-sm text-[#829087]">No sources configured yet.</p>}
            </div>
          </div>

          <form onSubmit={saveSource} className="rounded-2xl border border-[#e1e7df] bg-white p-5 shadow-[0_2px_8px_rgba(31,48,35,.035)]">
            <h2 className="text-lg font-semibold">{editingId ? "Edit source" : "Add a source"}</h2>
            <p className="mb-4 mt-1 text-xs leading-5 text-[#7a877d]">Start with one Kenyan property website or an authorized listing feed.</p>
            <label className="mb-3 block text-xs font-semibold text-[#59675d]">Source name<input required value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Partner property feed" className="mt-1.5 h-10 w-full rounded-lg border border-[#dce4da] px-3 text-sm font-normal outline-none focus:border-[#719579]" /></label>
            <label className="mb-3 block text-xs font-semibold text-[#59675d]">Website URL<input required type="url" value={baseUrl} onChange={e => setBaseUrl(e.target.value)} placeholder="https://example.co.ke" className="mt-1.5 h-10 w-full rounded-lg border border-[#dce4da] px-3 text-sm font-normal outline-none focus:border-[#719579]" /></label>
            <label className="mb-3 block text-xs font-semibold text-[#59675d]">Search / listings page URL<input required type="url" value={listingUrl} onChange={e => setListingUrl(e.target.value)} placeholder="https://example.co.ke/houses-for-sale" className="mt-1.5 h-10 w-full rounded-lg border border-[#dce4da] px-3 text-sm font-normal outline-none focus:border-[#719579]" /></label>
            <label className="mb-4 block text-xs font-semibold text-[#59675d]">Listing URL patterns (optional, one per line)<textarea value={patterns} onChange={e => setPatterns(e.target.value)} rows={2} placeholder="property/\d+&#10;listing/" className="mt-1.5 w-full rounded-lg border border-[#dce4da] px-3 py-2 text-sm font-normal outline-none focus:border-[#719579]" /></label>
            <div className="space-y-3 rounded-xl bg-[#f7f9f6] p-3">
              <label className="flex items-start gap-2 text-xs leading-5 text-[#59675d]"><input type="checkbox" checked={accessApproved} onChange={e => setAccessApproved(e.target.checked)} className="mt-0.5 accent-[#315a3d]" />I confirm Nyumba-Finder has permission to access this website/feed automatically.</label>
              <label className="flex items-start gap-2 text-xs leading-5 text-[#59675d]"><input type="checkbox" checked={redisplayAllowed} onChange={e => setRedisplayAllowed(e.target.checked)} className="mt-0.5 accent-[#315a3d]" />I have permission to reuse the source's property photographs on Nyumba-Finder.</label>
              <label className="flex items-start gap-2 text-xs leading-5 text-[#59675d]"><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} className="mt-0.5 accent-[#315a3d]" />Allow manual scans for this source.</label>
            </div>
            <button disabled={busy === "save"} className="mt-4 w-full rounded-lg bg-[#284b35] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy === "save" ? "Saving…" : editingId ? "Save changes" : "Save source"}</button>{editingId && <button type="button" onClick={resetSourceForm} className="mt-2 w-full rounded-lg border border-[#dce4da] px-4 py-2.5 text-sm font-semibold text-[#526456]">Cancel editing</button>}
          </form>
        </section>

        <section className="mt-7">
          <div className="mb-3"><h2 className="text-xl font-semibold">Scan activity</h2><p className="mt-1 text-xs text-[#7b887e]">Saved listing jobs can be resumed without repeating completed work.</p></div>
          <div className="grid gap-3 md:grid-cols-2">
            {scans.map(scan => <details key={scan.id} className="group rounded-xl border border-[#e1e7df] bg-white">
              <summary className="grid cursor-pointer list-none grid-cols-[minmax(150px,1fr)_minmax(120px,.7fr)_minmax(240px,1.5fr)_auto] items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden"><span className="truncate text-sm font-semibold">{scan.source.name}</span><span className="text-[11px] font-semibold uppercase text-[#64856b]">{scan.status}</span><span className="text-xs text-[#718076]">{scan.processed}/{scan.discovered} processed · {scan.queued} queued · {scan.possibleDuplicates} duplicates · {scan.failed} failed</span><span className="text-[#7b887e] transition-transform group-open:rotate-180">⌄</span></summary>
              <div className="border-t border-[#edf0eb] p-4">
              <p className="mt-2 text-xs text-[#718076]">{scan.processed}/{scan.discovered} processed · {scan.queued} queued · {scan.possibleDuplicates} duplicates · {scan.failed} failed</p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#edf1eb]"><div className="h-full rounded-full bg-[#668c6c]" style={{ width: (scan.discovered ? Math.min(100, scan.processed / scan.discovered * 100) : 0) + "%" }} /></div>
              {["PROCESSING","QUEUED"].includes(scan.status) && <button disabled={!!busy} onClick={() => void resumeScan(scan.id)} className="mt-3 rounded-lg bg-[#284b35] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">{busy === "scan:" + scan.id ? "Processing…" : "Resume scan"}</button>}
              {scan.items?.some(item => item.status === "FAILED" && item.attempts < 5 && item.error?.includes("AI extraction service returned HTTP 503")) && <button disabled={!!busy} onClick={async () => { setBusy("retry:" + scan.id); try { const r = await fetch("/api/admin/ai-importer/worker", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scanId: scan.id, action: "retry-failed" }) }); const d = await r.json(); if (!r.ok) throw new Error(d.message || "Could not retry temporary AI failures."); await load(); if (d.retried > 0) { setNotice("Retrying " + d.retried + " temporary AI failure(s). " + d.skipped + " other failure(s) left untouched."); await processScan(scan.id); } } catch (e) { setError(e instanceof Error ? e.message : "Could not retry temporary AI failures."); } finally { setBusy(""); } }} className="ml-2 mt-3 rounded-lg border border-[#dce4da] px-3 py-2 text-xs font-semibold text-[#365f40] disabled:opacity-40">{busy === "retry:" + scan.id ? "Retrying…" : "Retry temporary AI failures"}</button>}
              <div className="mt-4 border-t border-[#edf0eb] pt-3">
                <p className="mb-2 text-xs font-semibold text-[#526456]">Discovered URLs and results ({scan.items?.length || 0})</p>
                <div className="max-h-80 space-y-2 overflow-y-auto">
                  {(scan.items || []).map(item => <div key={item.id} className="rounded-lg border border-[#edf0eb] bg-[#fbfcfa] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={"rounded-full px-2 py-1 text-[10px] font-semibold " + (item.status === "FAILED" ? "bg-red-50 text-red-700" : item.status === "COMPLETED" ? "bg-[#edf6eb] text-[#47734c]" : "bg-[#f4f1e9] text-[#8a7444]")}>{item.status}</span>
                      <span className="text-[10px] text-[#829087]">Attempt {item.attempts}</span>
                    </div>
                    <a href={item.url} target="_blank" rel="noreferrer" className="mt-2 block break-all text-xs font-medium text-[#477653] underline underline-offset-2">{item.url}</a>
                    {item.error && <div className="mt-2"><p className="text-[11px] font-semibold text-red-700">{item.error.includes("HTTP 403") ? "Source access denied" : item.error.includes("HTTP 503") ? "Temporary AI service unavailable" : "Processing failure"}</p><p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-red-700">Failure reason: {item.error}</p>{item.error.includes("HTTP 403") && <p className="mt-1 text-[11px] leading-4 text-[#7b655d]">Not automatically retried. Use an authorized API/feed or obtain source permission.</p>}{item.error.includes("HTTP 503") && item.attempts >= 5 && <p className="mt-1 text-[11px] leading-4 text-[#7b655d]">Automatic retry limit reached.</p>}</div>}
                  </div>)}
                  {(!scan.items || scan.items.length === 0) && <p className="text-xs text-[#829087]">No listing URLs recorded for this scan.</p>}
                </div>
              </div>
              </div>
            </details>)}
            {scans.length === 0 && <p className="rounded-xl border border-dashed border-[#dfe6dd] bg-white p-5 text-sm text-[#829087]">No scans have been started yet.</p>}
          </div>
        </section>

        <section className="mt-7">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2"><div><h2 className="text-xl font-semibold">Review queue</h2><p className="mt-1 text-xs text-[#7b887e]">Only approved listings can become public Nyumba-Finder properties.</p></div><div className="flex items-center gap-2"><span className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[#526456]">{listings.length} awaiting review</span><button type="button" onClick={() => downloadAdminCsv("nyumbafinder-import-review-queue.csv", ["Title", "Price", "Location", "Property type", "Bedrooms", "Bathrooms", "Source", "Source URL", "Status", "Description"], listings.map(item => [item.title, item.price, item.location, item.propertyType, item.bedrooms, item.bathrooms, item.source.name, item.sourceUrl, item.status, item.description]))} disabled={!listings.length} className="rounded-lg border border-[#dce4da] bg-white px-3 py-2 text-xs font-semibold text-[#365f40] disabled:opacity-40">Export CSV</button></div></div>
          {loading ? <p className="rounded-xl border border-[#e1e7df] bg-white p-8 text-center text-sm text-[#7b887e]">Loading imported listings…</p> : listings.length === 0 ? <p className="rounded-xl border border-dashed border-[#dfe6dd] bg-white p-8 text-center text-sm text-[#829087]">No imported properties need review yet.</p> :
            <div className="overflow-x-auto rounded-xl border border-[#e1e7df] bg-white"><div className="min-w-[960px] divide-y divide-[#edf0eb]">{listings.map(item => <details id={"imported-listing-" + item.id} key={item.id} className="group">
              <summary className="grid cursor-pointer list-none grid-cols-[minmax(135px,.8fr)_minmax(230px,1.6fr)_minmax(170px,1fr)_minmax(115px,.6fr)_minmax(110px,.6fr)_auto] items-center gap-4 px-4 py-3 text-sm hover:bg-[#f8faf7] [&::-webkit-details-marker]:hidden">
                <span className="truncate text-xs font-semibold uppercase tracking-wide text-[#66836b]">{item.source.name}</span><span className="truncate font-semibold text-[#263b2c]">{item.title}</span><span className="truncate text-xs text-[#78857b]">{item.location || "Location not detected"} · {item.propertyType || "Type missing"}</span><span className="font-semibold text-[#365f40]">{money(item.price)}</span><span className={"w-fit rounded-full px-2 py-1 text-[10px] font-semibold " + (item.status === "POSSIBLE_DUPLICATE" ? "bg-amber-50 text-amber-800" : "bg-[#eef5ec] text-[#4b714e]")}>{item.status === "POSSIBLE_DUPLICATE" ? "Possible duplicate" : "Needs review"}</span><span className="flex items-center gap-2 text-xs font-semibold text-[#477653]">Review <span className="transition-transform group-open:rotate-180">⌄</span></span>
              </summary>
              <article className="border-t border-[#edf0eb] bg-[#fbfcfa] px-4 py-4">
              <div className="p-4">
                <div className="flex items-center justify-between gap-2"><span className="text-[11px] font-semibold uppercase tracking-wide text-[#66836b]">{item.source.name}</span><span className={"rounded-full px-2 py-1 text-[10px] font-semibold " + (item.status === "POSSIBLE_DUPLICATE" ? "bg-amber-50 text-amber-800" : "bg-[#eef5ec] text-[#4b714e]")}>{item.status === "POSSIBLE_DUPLICATE" ? "Possible duplicate" : "Needs review"}</span></div>
                <h3 className="mt-2 text-base font-semibold leading-6">{item.title}</h3>
                <p className="mt-1 text-sm font-semibold text-[#365f40]">{money(item.price)}</p>
                <p className="mt-2 text-xs text-[#78857b]">{item.location || "Location not detected"} · {item.propertyType || "Property type not detected"}</p>
                <p className="mt-2 line-clamp-3 text-xs leading-5 text-[#68766c]">{item.description || "No description extracted."}</p>
                <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-[#718076]">{item.bedrooms != null && <span>{item.bedrooms} bedrooms</span>}{item.bathrooms != null && <span>{item.bathrooms} bathrooms</span>}</div>
                <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="mt-3 inline-block text-xs font-semibold text-[#477653] underline underline-offset-2">Open original listing ↗</a>
                {item.status === "POSSIBLE_DUPLICATE" && (() => {
                  const quick = item.rawData?.quickImport as any;
                  const candidates = quick?.duplicateReview?.candidates;
                  if (!Array.isArray(candidates) || !candidates.length) return <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">Possible duplicate. Compare the source and property details before deciding.</p>;
                  return <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"><p className="font-semibold">Possible matches recorded during import</p><div className="mt-2 space-y-2">{candidates.map((candidate: any) => <div key={candidate.kind + candidate.id} className="rounded bg-white/80 p-2"><p className="font-semibold">{candidate.title} · {candidate.classification?.replaceAll("_", " ")} · {candidate.similarity}%</p><p className="mt-1">{candidate.kind === "PUBLISHED_PROPERTY" ? "Published listing" : "Pending/imported listing"}{candidate.sourceName ? " · " + candidate.sourceName : ""}{candidate.location ? " · " + candidate.location : ""}{candidate.price != null ? " · KES " + Number(candidate.price).toLocaleString() : ""}</p><p className="mt-1">{Array.isArray(candidate.reasons) ? candidate.reasons.join(" · ") : ""}</p>{candidate.sourceUrl && <a href={candidate.sourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block underline">Open candidate source ↗</a>}</div>)}</div><button disabled={!!busy} onClick={() => void markDistinct(item.id)} className="mt-3 rounded-lg border border-amber-700 px-3 py-2 font-semibold text-amber-950 disabled:opacity-50">{busy === item.id ? "Saving…" : "Mark as distinct after review"}</button></div>;
                })()}
                {(() => {
                  const reviewData = quickImportReview(item.rawData);
                  if (!reviewData) return null;
                  return <div className="mt-3 space-y-2">
                    {reviewData.contradictions.map((conflict, index) => <div key={conflict.field + index} className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                      <p className="font-semibold">Conflicting source details: {conflict.field}</p>
                      <p className="mt-1">Values: {conflict.values.join(" · ")}</p>
                      {conflict.evidence.length > 0 && <p className="mt-1 text-amber-900">Evidence: {conflict.evidence.join(" · ")}</p>}
                    </div>)}
                    {(reviewData.evidence.length > 0 || reviewData.confidence.length > 0 || reviewData.missing.length > 0) && <details className="rounded-lg border border-[#dce4da] bg-[#f8faf7] p-3 text-xs text-[#526456]">
                      <summary className="cursor-pointer font-semibold">Extraction evidence and confidence</summary>
                      {reviewData.missing.length > 0 && <p className="mt-2"><strong>Missing:</strong> {reviewData.missing.join(", ")}</p>}
                      {reviewData.confidence.length > 0 && <ul className="mt-2 grid gap-1 sm:grid-cols-2">{reviewData.confidence.map(([field, score]) => <li key={field}>{field}: <strong>{Math.round(Math.max(0, Math.min(1, score)) * 100)}%</strong></li>)}</ul>}
                      {reviewData.evidence.length > 0 && <ul className="mt-2 space-y-1 border-t border-[#e3e9e0] pt-2">{reviewData.evidence.slice(0, 15).map(([field, quote]) => <li key={field}><strong>{field}:</strong> “{quote}”</li>)}</ul>}
                    </details>}
                  </div>;
                })()}
                {editingListingId === item.id ? <div className="mt-3 space-y-2 rounded-lg bg-[#f7f9f6] p-3">
                  <label className="block text-[11px] font-semibold text-[#59675d]">Nyumba-Finder title<input value={editTitle} onChange={e => setEditTitle(e.target.value)} className="mt-1 w-full rounded border border-[#dce4da] bg-white px-2 py-2 text-xs font-normal" /></label>
                  <label className="block text-[11px] font-semibold text-[#59675d]">Description<textarea rows={4} value={editDescription} onChange={e => setEditDescription(e.target.value)} className="mt-1 w-full rounded border border-[#dce4da] bg-white px-2 py-2 text-xs font-normal" /></label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-[11px] font-semibold text-[#59675d]">Price<input type="number" min="1" value={editPrice} onChange={e => setEditPrice(e.target.value)} className="mt-1 w-full rounded border border-[#dce4da] bg-white px-2 py-2 text-xs font-normal" /></label>
                    <label className="block text-[11px] font-semibold text-[#59675d]">Source currency<input value={editCurrency} readOnly className="mt-1 w-full rounded border border-[#dce4da] bg-[#f2f4f1] px-2 py-2 text-xs font-normal" /></label>
                  </div>
                  <div className="block text-[11px] font-semibold text-[#59675d]">Location <span className="font-normal text-[#829087]">Choose a mapped place; imported locations default to Nairobi when the source is unclear.</span><input value={editLocation} onChange={e => { setEditLocation(e.target.value); setEditLocationNodeId(""); }} placeholder="Search estate, area, town or Nairobi" className="mt-1 w-full rounded border border-[#dce4da] bg-white px-2 py-2 text-xs font-normal" />
                    {locationOptions.length > 0 && <div className="mt-1 max-h-40 overflow-y-auto rounded border border-[#dce4da] bg-white">{locationOptions.map(option => <button type="button" key={option.id} onClick={() => { setEditLocation(option.parentName ? `${option.name}, ${option.parentName}` : option.name); setEditLocationNodeId(option.id); setLocationOptions([]); }} className="block w-full px-2 py-2 text-left text-xs font-normal hover:bg-[#f0f6ee]">{option.label}</button>)}</div>}
                    <p className="mt-1 font-normal text-[#829087]">{editLocationNodeId ? "Mapped to Nyumba-Finder location data." : "Select one of the suggested locations before saving."}</p></div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-[11px] font-semibold text-[#59675d]">Category<select value={editCategory} onChange={e => setEditCategory(e.target.value)} className="mt-1 w-full rounded border border-[#dce4da] bg-white px-2 py-2 text-xs font-normal"><option value="RESIDENTIAL">Residential</option><option value="COMMERCIAL">Commercial</option><option value="LAND">Land</option></select></label>
                    <label className="block text-[11px] font-semibold text-[#59675d]">Property type<input value={editPropertyType} onChange={e => setEditPropertyType(e.target.value)} className="mt-1 w-full rounded border border-[#dce4da] bg-white px-2 py-2 text-xs font-normal" /></label>
                    <label className="block text-[11px] font-semibold text-[#59675d]">Listing type<select value={editListingType} onChange={e => { setEditListingType(e.target.value); if (e.target.value === "FOR_SALE") setEditPricePeriod("ONE_TIME"); else if (editPricePeriod === "ONE_TIME") setEditPricePeriod("MONTH"); }} className="mt-1 w-full rounded border border-[#dce4da] bg-white px-2 py-2 text-xs font-normal"><option value="FOR_SALE">For sale</option><option value="FOR_RENT">For rent</option></select></label>
                    <label className="block text-[11px] font-semibold text-[#59675d]">Price period<select value={editPricePeriod} onChange={e => setEditPricePeriod(e.target.value)} className="mt-1 w-full rounded border border-[#dce4da] bg-white px-2 py-2 text-xs font-normal"><option value="ONE_TIME">One time</option><option value="MONTH">Per month</option><option value="WEEK">Per week</option><option value="DAY">Per day</option></select></label>
                    <label className="block text-[11px] font-semibold text-[#59675d]">Bedrooms<input type="number" min="0" value={editBedrooms} onChange={e => setEditBedrooms(e.target.value)} className="mt-1 w-full rounded border border-[#dce4da] bg-white px-2 py-2 text-xs font-normal" /></label>
                    <label className="block text-[11px] font-semibold text-[#59675d]">Bathrooms<input type="number" min="0" value={editBathrooms} onChange={e => setEditBathrooms(e.target.value)} className="mt-1 w-full rounded border border-[#dce4da] bg-white px-2 py-2 text-xs font-normal" /></label>
                    <label className="block text-[11px] font-semibold text-[#59675d]">Area (m²)<input type="number" min="0" step="any" value={editArea} onChange={e => setEditArea(e.target.value)} className="mt-1 w-full rounded border border-[#dce4da] bg-white px-2 py-2 text-xs font-normal" /></label>
                  </div>
                  <fieldset className="rounded border border-[#dce4da] p-2"><legend className="px-1 text-[11px] font-semibold">Amenities</legend>
                    <div className="grid grid-cols-2 gap-2">{Array.from(new Set([...PROPERTY_AMENITIES, ...editAmenities])).map(amenity => <label key={amenity} className="flex items-center gap-2 text-[11px] font-normal"><input type="checkbox" checked={editAmenities.includes(amenity)} onChange={event => setEditAmenities(current => event.target.checked ? [...current, amenity] : current.filter(value => value !== amenity))} />{amenity}</label>)}</div>
                    <div className="mt-2 flex gap-2"><input value={newAmenity} onChange={e => setNewAmenity(e.target.value)} maxLength={60} placeholder="Add another amenity" className="min-w-0 flex-1 rounded border border-[#dce4da] bg-white px-2 py-2 text-xs font-normal" /><button type="button" onClick={() => { const value = newAmenity.trim(); if (value && !editAmenities.some(item => item.toLowerCase() === value.toLowerCase())) setEditAmenities(current => [...current, value]); setNewAmenity(""); }} className="rounded border px-3 text-xs">Add</button></div>
                  </fieldset>
                  <div className="flex gap-2"><button disabled={!!busy} onClick={() => void saveListingEdits(item.id)} className="flex-1 rounded-lg bg-[#284b35] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">{busy === "edit:" + item.id ? "Saving…" : "Save corrections"}</button><button disabled={!!busy} onClick={() => setEditingListingId("")} className="rounded-lg border border-[#dce4da] px-3 py-2 text-xs font-semibold">Cancel</button></div>
                </div> : <button disabled={!!busy} onClick={() => beginListingEdit(item)} className="mt-3 rounded-lg border border-[#dce4da] px-3 py-2 text-xs font-semibold text-[#365f40] disabled:opacity-40">Edit listing details</button>}
                <ReviewCompletionPanel listing={item} onSaved={() => { void load(); setNotice("Progress saved. Publishing remains optional."); }} onPublish={() => {
                  if (window.confirm("Publish this listing with the details currently saved? You can add photos and continue editing it from the property page afterward.")) void review(item.id, "approve");
                }} />
                {item.status === "POSSIBLE_DUPLICATE" && <p className="mt-2 text-xs text-amber-800">Approval remains blocked until an administrator reviews and resolves the duplicate flag.</p>}
                <div className="mt-4 flex gap-2 border-t border-[#edf0eb] pt-3">
                  <button disabled={!!busy} onClick={() => void review(item.id, "reject")} className="rounded-lg border border-[#e4d8d4] px-3 py-2.5 text-xs font-semibold text-[#986254] disabled:opacity-40">Reject</button>
                </div>
              </div>
              </article>
            </details>)}</div></div>}
        </section>
      </div>
    </main>
  );
}
