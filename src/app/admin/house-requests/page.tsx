"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, RefreshCw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadAdminCsv } from "@/lib/admin-csv";

type AgentNotice = { id: string; status: string; sentAt: string; responseNote: string | null; agent: { id: string; name: string; email: string; phone: string; businessName: string | null } };
type HouseRequest = {
  id: string; reference: string; name: string; phone: string; email: string | null;
  contactPreference: string; propertyType: string; bedrooms: number; countyName: string; townName: string | null;
  preferredAreas: string[]; preferredLocations: { label?: string; name?: string }[];
  minRent: number | null; maxRent: number; moveIn: string; mustHaves: string[]; notes: string | null;
  consent: boolean; agentSharingConsent: boolean; createdAt: string; agentNotifications: AgentNotice[];
};

function rent(value: number | null) {
  return value == null ? "" : "KSh " + Math.round(value).toLocaleString("en-KE");
}

function requestLocations(item: HouseRequest) {
  const fromTree = Array.isArray(item.preferredLocations) ? item.preferredLocations.map((location) => location.label || location.name || "").filter(Boolean) : [];
  return fromTree.length ? fromTree.join(" · ") : [item.townName, item.countyName, ...item.preferredAreas].filter(Boolean).join(" · ");
}

export default function AdminHouseRequestsPage() {
  const [requests, setRequests] = useState<HouseRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/admin/house-requests", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to load requests.");
      setRequests(data.requests || []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load requests.");
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function updateNotification(notice: AgentNotice, status: "RESPONDED" | "UNAVAILABLE") {
    setBusyId(notice.id); setMessage(""); setError("");
    try {
      const response = await fetch("/api/admin/house-requests", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update-notification", notificationId: notice.id, status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to record agent response.");
      setMessage(notice.agent.name + ": " + data.message);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to record agent response.");
    } finally { setBusyId(""); }
  }

  async function notifyAgents(item: HouseRequest) {
    setBusyId(item.id); setMessage(""); setError("");
    try {
      const response = await fetch("/api/admin/house-requests", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: item.id, action: "notify-matching-agents" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to notify matching agents.");
      setMessage(item.reference + ": " + data.message);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to notify matching agents.");
    } finally { setBusyId(""); }
  }

  const filtered = requests.filter((item) => {
    const needle = query.trim().toLowerCase();
    return !needle || [item.reference, item.name, item.phone, item.countyName, item.townName || "", requestLocations(item)].join(" ").toLowerCase().includes(needle);
  });

  return (
    <main className="min-h-screen bg-[#f7f8f5] text-[#263327]">
      <header className="border-b border-[#e3e8df] bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6"><div><Link href="/admin" className="inline-flex items-center gap-2 text-xs text-[#71806c] hover:text-[#40563a]"><ArrowLeft className="h-3.5 w-3.5" /> Admin dashboard</Link><h1 className="mt-1 text-lg font-semibold">House Hunt requests</h1></div><nav className="flex flex-wrap gap-2 text-sm"><Link className="rounded-lg px-3 py-2 text-[#63705f] hover:bg-[#f4f6f1]" href="/admin/agents">Agents</Link><Link className="rounded-lg bg-[#edf2e8] px-3 py-2 font-medium text-[#40563a]" href="/admin/house-requests">House Hunt requests</Link></nav></div></header>
      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#75856c]">Service coordination</p><h2 className="mt-1 text-2xl font-semibold tracking-tight">Connect renters with local supply</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-[#697466]">Review a request, check the consent status, and notify approved agents whose coverage and rent range match. Previously notified agents are not emailed again.</p></div><Button variant="outline" onClick={() => void load()} className="rounded-xl border-[#dfe5da] bg-white"><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button></div>
        <div className="mt-6 grid gap-3 sm:grid-cols-3"><div className="rounded-2xl border border-[#e3e8df] bg-white p-4"><p className="text-sm text-[#6e7869]">Requests loaded</p><p className="mt-1 text-2xl font-semibold">{requests.length}</p></div><div className="rounded-2xl border border-[#e3e8df] bg-white p-4"><p className="text-sm text-[#6e7869]">Consent to agent sharing</p><p className="mt-1 text-2xl font-semibold">{requests.filter((item) => item.agentSharingConsent).length}</p></div><div className="rounded-2xl border border-[#e3e8df] bg-white p-4"><p className="text-sm text-[#6e7869]">Agent notifications sent</p><p className="mt-1 text-2xl font-semibold">{requests.reduce((sum, item) => sum + item.agentNotifications.length, 0)}</p></div></div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-t-xl border border-[#e3e8df] bg-white p-3"><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by reference, renter, phone or location…" className="h-9 w-full rounded-lg border border-[#e0e5dc] bg-white px-3 text-xs outline-none focus:border-[#91a386] sm:max-w-lg" /><div className="flex items-center gap-3"><span className="text-xs text-[#71806c]">{filtered.length} results</span><button type="button" disabled={!filtered.length} onClick={() => downloadAdminCsv('nyumbafinder-house-hunt-requests.csv',['Reference','Name','Phone','Email','Contact preference','Property type','Bedrooms','Locations','Minimum budget','Maximum budget','Move-in','Must-haves','Notes','Consent','Agent sharing consent','Agent notifications','Submitted'],filtered.map(item=>[item.reference,item.name,item.phone,item.email,item.contactPreference,item.propertyType,item.bedrooms,requestLocations(item),item.minRent,item.maxRent,item.moveIn,item.mustHaves.join('; '),item.notes,item.consent?'Yes':'No',item.agentSharingConsent?'Yes':'No',item.agentNotifications.length,item.createdAt]))} className="rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-40">Export CSV</button></div></div>
        {message && <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}
        {error && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
        <div className="overflow-x-auto rounded-b-xl border border-t-0 border-[#e3e8df] bg-white">
          {loading ? <p className="p-8 text-center text-sm text-[#71806c]">Loading House Hunt requests…</p> : <table className="w-full min-w-[1180px] text-left text-xs"><thead className="border-b bg-[#f5f7f3] text-[10px] uppercase tracking-wide text-[#718076]"><tr>{["Request / renter", "Contact", "Locations", "Search & budget", "Consent", "Agents", "Submitted", "Actions"].map(label=><th key={label} className="px-3 py-2.5">{label}</th>)}</tr></thead><tbody className="divide-y divide-[#edf0ea]">{filtered.map(item=><tr key={item.id} className="align-top hover:bg-[#fbfcfa]"><td className="px-3 py-2.5"><p className="font-semibold">{item.reference}</p><p className="mt-0.5 text-[#526456]">{item.name}</p></td><td className="px-3 py-2.5"><a className="text-[#405f49] hover:underline" href={'tel:'+item.phone}>{item.phone}</a><p className="mt-0.5 text-[10px] text-[#788279]">{item.email||'No email'} · {item.contactPreference}</p></td><td className="max-w-[200px] px-3 py-2.5"><p className="truncate" title={requestLocations(item)}>{requestLocations(item)||'—'}</p></td><td className="px-3 py-2.5"><p>{item.propertyType}{item.bedrooms>0?' · '+item.bedrooms+' bed':''}</p><p className="mt-0.5 whitespace-nowrap text-[10px] text-[#788279]">{item.minRent!=null?rent(item.minRent)+' – ': 'Up to '}{rent(item.maxRent)} monthly</p></td><td className="px-3 py-2.5"><span className={'rounded-full px-2 py-1 text-[10px] '+(item.agentSharingConsent?'bg-emerald-50 text-emerald-800':'bg-amber-50 text-amber-800')}>{item.agentSharingConsent?'Sharing allowed':'No sharing'}</span></td><td className="whitespace-nowrap px-3 py-2.5">{item.agentNotifications.length} notified</td><td className="whitespace-nowrap px-3 py-2.5">{new Date(item.createdAt).toLocaleDateString()}</td><td className="whitespace-nowrap px-3 py-2.5"><Button disabled={busyId===item.id||!item.agentSharingConsent} onClick={()=>void notifyAgents(item)} className="h-8 rounded-lg bg-[#53694b] px-2.5 text-[10px] hover:bg-[#43563c]">{busyId===item.id?'Sending…':<><Send className="mr-1 h-3 w-3"/>Notify</>}</Button><details className="relative mt-1"><summary className="cursor-pointer text-[10px] text-[#788279]">Full request & responses</summary><div className="absolute right-8 z-20 mt-1 w-[min(720px,90vw)] rounded-lg border border-[#e2e6df] bg-white p-4 text-[11px] shadow-xl"><div className="grid gap-3 sm:grid-cols-2"><div><p><b>Locations:</b> {requestLocations(item)}</p><p className="mt-1"><b>Move-in:</b> {item.moveIn}</p><p className="mt-1"><b>Must-haves:</b> {item.mustHaves.join(', ')||'—'}</p><p className="mt-1 whitespace-pre-wrap"><b>Notes:</b> {item.notes||'—'}</p><p className="mt-1"><b>Consent:</b> Request {item.consent?'yes':'no'} · agent sharing {item.agentSharingConsent?'yes':'no'}</p></div><div><p className="font-semibold">Agent activity · {item.agentNotifications.length} notified</p>{item.agentNotifications.length===0?<p className="mt-2 text-[#788279]">No agents have been notified yet.</p>:<div className="mt-2 max-h-56 space-y-2 overflow-auto">{item.agentNotifications.map(notice=><div key={notice.id} className="flex items-center justify-between gap-2 rounded bg-[#f7f8f5] p-2"><div className="min-w-0"><p className="truncate font-medium">{notice.agent.name}{notice.agent.businessName?' · '+notice.agent.businessName:''}</p><p className="truncate text-[#788279]">{notice.agent.email} · {notice.status.toLowerCase()}</p>{notice.responseNote&&<p className="truncate text-[#788279]">{notice.responseNote}</p>}</div><div className="flex shrink-0 gap-1"><button disabled={busyId===notice.id||notice.status==='RESPONDED'} onClick={()=>void updateNotification(notice,'RESPONDED')} className="rounded border px-2 py-1 text-[10px] disabled:opacity-40">Responded</button><button disabled={busyId===notice.id||notice.status==='UNAVAILABLE'} onClick={()=>void updateNotification(notice,'UNAVAILABLE')} className="rounded border px-2 py-1 text-[10px] disabled:opacity-40">Unavailable</button></div></div>)}</div>}</div></div>{item.agentNotifications.length>0&&<p className="mt-2 border-t pt-2 text-[10px] text-[#788279]">Previously notified agents will not be emailed again.</p>}</div></details></td></tr>)}{!filtered.length&&<tr><td colSpan={8} className="px-4 py-10 text-center text-sm text-[#788279]">No matching requests.</td></tr>}</tbody></table>}
        </div>
      </div>
    </main>
  );
}

