"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { downloadAdminCsv } from "@/lib/admin-csv";

type Contact = {
  id: string; companyName: string; contactName: string | null; role: string | null; properties: { id: string; title: string; location: string; status: string }[];
  phone: string | null; whatsapp: string | null; email: string | null; website: string | null;
  notes: string; propertyCount: number; updatedAt: string;
};
type Draft = Omit<Contact, "id" | "propertyCount" | "updatedAt" | "properties">;
const empty: Draft = { companyName: "", contactName: "", role: "", phone: "", whatsapp: "", email: "", website: "", notes: "" };
const fields: { key: keyof Draft; label: string; placeholder: string; type?: string }[] = [
  { key: "companyName", label: "Partner company name *", placeholder: "Company or agency name" },
  { key: "contactName", label: "Contact person", placeholder: "Full name" },
  { key: "role", label: "Role / position", placeholder: "e.g. Lettings manager" },
  { key: "phone", label: "Phone", placeholder: "+254...", type: "tel" },
  { key: "whatsapp", label: "WhatsApp", placeholder: "+254...", type: "tel" },
  { key: "email", label: "Email", placeholder: "name@company.com", type: "email" },
  { key: "website", label: "Website", placeholder: "https://..." , type: "url"},
];

export default function AdminPartnerContacts() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [draft, setDraft] = useState<Draft>(empty);
  const [editingId, setEditingId] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);

  async function load() {
    const response = await fetch("/api/admin/partner-contacts", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Unable to load contacts.");
    setContacts(data.contacts || []);
  }
  useEffect(() => { load().catch(e => setError(e.message)); }, []);

  function startEdit(contact: Contact) {
    setShowForm(true);
    setEditingId(contact.id);
    setDraft({ companyName: contact.companyName, contactName: contact.contactName || "", role: contact.role || "", phone: contact.phone || "", whatsapp: contact.whatsapp || "", email: contact.email || "", website: contact.website || "", notes: contact.notes || "" });
    setError(""); setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function reset() { setDraft(empty); setEditingId(""); setShowForm(false); }
  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/partner-contacts", { method: editingId ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...draft, id: editingId || undefined }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not save contact.");
      await load(); reset(); setNotice(data.message || "Saved.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save contact."); }
    finally { setBusy(false); }
  }
  async function remove(contact: Contact) {
    if (!window.confirm("Delete the contact for " + contact.companyName + "? Its property listings will remain, but the partner association will be cleared.")) return;
    setError(""); setNotice("");
    const response = await fetch("/api/admin/partner-contacts?id=" + encodeURIComponent(contact.id), { method: "DELETE" });
    const data = await response.json();
    if (!response.ok) { setError(data.message || "Could not delete contact."); return; }
    setContacts(current => current.filter(item => item.id !== contact.id));
    if (editingId === contact.id) reset();
    setNotice(data.message || "Deleted.");
  }

  const visible = contacts.filter(c => [c.companyName, c.contactName, c.phone, c.whatsapp, c.email, c.notes].some(v => (v || "").toLowerCase().includes(query.toLowerCase())));

  function exportCsv() {
    downloadAdminCsv("nyumbafinder-partner-directory.csv", ["Company", "Contact", "Role", "Phone", "WhatsApp", "Email", "Website", "Properties", "Last updated", "Notes"], visible.map(contact => [contact.companyName, contact.contactName, contact.role, contact.phone, contact.whatsapp, contact.email, contact.website, contact.propertyCount, contact.updatedAt, contact.notes]));
  }

  return <main className="min-h-screen bg-[#f7f8f5] text-[#26372d]">
    <header className="border-b border-[#e2e6df] bg-white"><div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-4"><Link href="/admin" className="font-semibold">NyumbaFinder Admin</Link><span className="text-sm text-[#788279]">Partner directory</span><Link href="/admin/properties" className="ml-auto text-sm underline">Properties</Link></div></header>
    <div className="mx-auto max-w-7xl px-4 py-6">
      <section className="overflow-hidden rounded-xl border border-[#e2e6df] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#edf0ea] px-4 py-3">
          <div><h1 className="text-lg font-semibold">Partner directory</h1><p className="mt-0.5 text-xs text-[#788279]">{visible.length} of {contacts.length} partners · compact listing and contact records</p></div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={exportCsv} disabled={!visible.length} className="rounded-lg border border-[#dce3d9] px-3 py-2 text-xs font-semibold text-[#405643] hover:bg-[#f7f8f5] disabled:opacity-40">Export CSV</button>
            <button type="button" onClick={() => { if (showForm) reset(); else setShowForm(true); }} className="rounded-lg bg-[#355d41] px-3 py-2 text-xs font-semibold text-white hover:bg-[#294d34]">{showForm ? "Close form" : "+ Add partner"}</button>
          </div>
        </div>
        {showForm && <div className="border-b border-[#edf0ea] bg-[#fbfcfa] p-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#64806a]">{editingId ? "Edit existing record" : "New partner record"}</p>
        <h2 className="mt-1 text-base font-semibold">{editingId ? "Update partner contact" : "Add a property partner"}</h2>
        <form onSubmit={save} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {fields.map(field => <label key={field.key} className="block text-sm font-medium">{field.label}<input required={field.key === "companyName"} type={field.type || "text"} value={draft[field.key] || ""} onChange={e => setDraft(prev => ({ ...prev, [field.key]: e.target.value }))} placeholder={field.placeholder} className="mt-1 block w-full rounded-lg border border-[#dfe4dc] bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-[#6b9275]" /></label>)}
          <label className="block text-sm font-medium sm:col-span-2 lg:col-span-4">Internal notes<textarea value={draft.notes} onChange={e => setDraft(prev => ({ ...prev, notes: e.target.value }))} rows={2} placeholder="Optional internal note" className="mt-1 block w-full rounded-lg border border-[#dfe4dc] px-3 py-2.5 text-sm font-normal outline-none focus:border-[#6b9275]" /></label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {notice && <p role="status" className="text-sm text-green-800">{notice}</p>}
          <div className="flex gap-2 pt-1 sm:col-span-2 lg:col-span-4"><button disabled={busy} className="rounded-lg bg-[#355d41] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : editingId ? "Save changes" : "Add partner"}</button>{editingId && <button type="button" onClick={reset} className="rounded-lg border px-4 py-2.5 text-sm">Cancel</button>}</div>
        </form>
        </div>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#edf0ea] bg-[#fbfcfa] px-4 py-3">
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search company, contact, phone, email…" aria-label="Search partners" className="w-full max-w-md rounded-lg border border-[#dfe4dc] bg-white px-3 py-2 text-sm" />
          <span className="text-xs text-[#788279]">{visible.length} results</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left text-xs">
            <thead className="bg-[#f5f7f3] text-[10px] font-semibold uppercase tracking-wide text-[#718076]"><tr>{["Partner / contact", "Phone", "WhatsApp", "Email", "Properties", "Website", "Updated", "Actions"].map(label => <th key={label} className="px-3 py-2.5">{label}</th>)}</tr></thead>
            <tbody className="divide-y divide-[#edf0ea]">
              {visible.map(c => <tr key={c.id} className="align-middle hover:bg-[#fbfcfa]">
                <td className="max-w-[230px] px-3 py-2.5"><p className="truncate font-semibold text-[#2c4033]" title={c.companyName}>{c.companyName}</p><p className="mt-0.5 truncate text-[11px] text-[#788279]">{[c.contactName, c.role].filter(Boolean).join(" · ") || "No contact named"}</p></td>
                <td className="whitespace-nowrap px-3 py-2.5">{c.phone ? <a className="text-[#405f49] hover:underline" href={"tel:" + c.phone}>{c.phone}</a> : "—"}</td>
                <td className="whitespace-nowrap px-3 py-2.5">{c.whatsapp ? <a className="text-[#405f49] hover:underline" href={"https://wa.me/" + c.whatsapp.replace(/[^\d]/g, "")} target="_blank" rel="noreferrer">Open chat ↗</a> : "—"}</td>
                <td className="max-w-[220px] truncate px-3 py-2.5">{c.email ? <a className="text-[#405f49] hover:underline" href={"mailto:" + c.email} title={c.email}>{c.email}</a> : "—"}</td>
                <td className="px-3 py-2.5">{c.propertyCount}</td>
                <td className="px-3 py-2.5">{c.website ? <a className="text-[#405f49] hover:underline" href={c.website} target="_blank" rel="noreferrer">Open ↗</a> : "—"}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#788279]">{new Date(c.updatedAt).toLocaleDateString()}</td>
                <td className="whitespace-nowrap px-3 py-2.5"><div className="flex items-center gap-2"><button onClick={() => startEdit(c)} className="font-semibold text-[#405f49] hover:underline">Edit</button><button onClick={() => remove(c)} className="text-red-700 hover:underline">Delete</button></div><details className="group relative mt-1"><summary className="cursor-pointer list-none text-[10px] text-[#788279] hover:text-[#405f49]">More details</summary><div className="absolute right-0 z-20 mt-1 w-72 rounded-lg border border-[#e2e6df] bg-white p-3 text-[11px] shadow-lg"><p className="font-semibold">Linked properties</p>{c.properties?.length ? <ul className="mt-1 space-y-1">{c.properties.map(property => <li key={property.id} className="flex items-center justify-between gap-2"><span className="min-w-0 truncate">{property.title} · {property.location}</span><Link href={"/list-property?edit=" + encodeURIComponent(property.id)} className="shrink-0 text-[#405f49] underline">Open</Link></li>)}</ul> : <p className="mt-1 text-[#788279]">No linked properties.</p>}{c.notes && <p className="mt-2 border-t pt-2 text-[#657267]">{c.notes}</p>}</div></details></td>
              </tr>)}
              {!visible.length && <tr><td colSpan={8} className="px-4 py-10 text-center text-sm text-[#788279]">{contacts.length ? "No partners match your search." : "No partner contacts yet. Add the first one."}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  </main>;
}

