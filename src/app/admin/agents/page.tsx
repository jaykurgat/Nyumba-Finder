"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadAdminCsv } from "@/lib/admin-csv";

type Agent = {
  id: string; name: string; businessName: string | null; email: string; phone: string;
  whatsapp: string | null; agentType: string; coverageCounties: string[]; coverageTowns: string[];
  coverageAreas: string[]; propertyTypes: string[]; minRent: number | null; maxRent: number | null;
  canVideoPreview: boolean; notes: string | null; status: string; createdAt: string;
  _count: { notifications: number };
};

const statusStyle: Record<string, string> = {
  PENDING: "bg-amber-50 text-amber-800 border-amber-200",
  APPROVED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  REJECTED: "bg-slate-100 text-slate-600 border-slate-200",
  SUSPENDED: "bg-rose-50 text-rose-700 border-rose-200",
};

function rent(value: number | null) {
  return value == null ? "No limit" : "KSh " + Math.round(value).toLocaleString("en-KE");
}

export default function AdminAgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [filter, setFilter] = useState("PENDING");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/admin/agents", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to load agent applications.");
      setAgents(data.agents || []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load agent applications.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function changeStatus(agent: Agent, status: string) {
    setBusyId(agent.id); setMessage(""); setError("");
    try {
      const response = await fetch("/api/admin/agents", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: agent.id, status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to update this agent.");
      setMessage(agent.name + " is now " + status.toLowerCase() + ". An email notification was attempted.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update this agent.");
    } finally { setBusyId(""); }
  }

  const filtered = (filter === "ALL" ? agents : agents.filter((agent) => agent.status === filter)).filter((agent) => !query.trim() || [agent.name, agent.businessName, agent.email, agent.phone, ...agent.coverageCounties, ...agent.coverageTowns, ...agent.coverageAreas].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const counts = ["PENDING", "APPROVED", "SUSPENDED", "REJECTED"].map((status) => ({ status, count: agents.filter((agent) => agent.status === status).length }));

  return (
    <main className="min-h-screen bg-[#f7f8f5] text-[#263327]">
      <header className="border-b border-[#e3e8df] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div><Link href="/admin" className="inline-flex items-center gap-2 text-xs text-[#71806c] hover:text-[#40563a]"><ArrowLeft className="h-3.5 w-3.5" /> Admin dashboard</Link><h1 className="mt-1 text-lg font-semibold">Agent Network</h1></div>
          <nav className="flex flex-wrap gap-2 text-sm"><Link className="rounded-lg bg-[#edf2e8] px-3 py-2 font-medium text-[#40563a]" href="/admin/agents">Agents</Link><Link className="rounded-lg px-3 py-2 text-[#63705f] hover:bg-[#f4f6f1]" href="/admin/house-requests">House Hunt requests</Link></nav>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#75856c]">Supply network</p><h2 className="mt-1 text-2xl font-semibold tracking-tight">Review local partners</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-[#697466]">Approve agents before they can receive renter enquiries. Check their coverage, rent range and ability to provide video previews.</p></div><Button variant="outline" onClick={() => void load()} className="rounded-xl border-[#dfe5da] bg-white"><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button></div>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{counts.map((item) => <div key={item.status} className="rounded-2xl border border-[#e3e8df] bg-white p-4"><p className="text-sm text-[#6e7869]">{item.status.charAt(0) + item.status.slice(1).toLowerCase()}</p><p className="mt-1 text-2xl font-semibold">{item.count}</p></div>)}</div>
        {message && <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}
        {error && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
        <div className="mt-6 flex flex-wrap gap-2">{[["PENDING","Pending review"],["APPROVED","Approved"],["SUSPENDED","Suspended"],["REJECTED","Rejected"],["ALL","All applications"]].map(([value,label]) => <button key={value} onClick={() => setFilter(value)} className={"rounded-full border px-3.5 py-2 text-sm transition " + (filter === value ? "border-[#6d8163] bg-[#eaf0e5] font-medium text-[#40563a]" : "border-[#e0e5dc] bg-white text-[#6a7566] hover:bg-[#f4f6f1]")}>{label}</button>)}</div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-t-xl border border-[#e3e8df] bg-white p-3"><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search agent, email, phone or coverage…" className="h-9 w-full max-w-sm rounded-lg border border-[#e0e5dc] px-3 text-xs"/><div className="flex items-center gap-3"><span className="text-xs text-[#71806c]">{filtered.length} results</span><button type="button" disabled={!filtered.length} onClick={() => downloadAdminCsv('nyumbafinder-agents.csv',['Name','Business','Type','Email','Phone','WhatsApp','Counties','Towns','Areas','Property types','Min rent','Max rent','Video preview','Requests notified','Status','Applied','Notes'],filtered.map(agent=>[agent.name,agent.businessName,agent.agentType,agent.email,agent.phone,agent.whatsapp,agent.coverageCounties.join('; '),agent.coverageTowns.join('; '),agent.coverageAreas.join('; '),agent.propertyTypes.join('; '),agent.minRent,agent.maxRent,agent.canVideoPreview?'Yes':'No',agent._count.notifications,agent.status,agent.createdAt,agent.notes]))} className="rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-40">Export CSV</button></div></div>
        <div className="overflow-x-auto rounded-b-xl border border-t-0 border-[#e3e8df] bg-white">
          {loading ? <div className="p-8 text-center text-sm text-[#71806c]">Loading agent applications…</div> : <table className="w-full min-w-[1120px] text-left text-xs"><thead className="border-b bg-[#f5f7f3] text-[10px] uppercase tracking-wide text-[#718076]"><tr>{["Agent", "Contact", "Coverage", "Property fit", "Notified", "Applied", "Status", "Review"].map(label=><th key={label} className="px-3 py-2.5">{label}</th>)}</tr></thead><tbody className="divide-y divide-[#edf0ea]">{filtered.map(agent=><tr key={agent.id} className="hover:bg-[#fbfcfa]"><td className="px-3 py-2.5"><p className="font-semibold">{agent.name}</p><p className="mt-0.5 text-[10px] text-[#788279]">{agent.businessName || agent.agentType}</p></td><td className="px-3 py-2.5"><a className="text-[#405f49] hover:underline" href={'mailto:'+agent.email}>{agent.email}</a><p className="mt-0.5 text-[10px] text-[#788279]">{agent.phone}</p></td><td className="max-w-[180px] px-3 py-2.5"><p className="truncate" title={agent.coverageCounties.join(', ')}>{agent.coverageCounties.join(', ')||'No counties supplied'}</p><details className="mt-1"><summary className="cursor-pointer text-[10px] text-[#627660]">More coverage</summary><p className="mt-1 text-[10px] text-[#788279]">Towns: {agent.coverageTowns.join(', ')||'—'}<br/>Areas: {agent.coverageAreas.join(', ')||'—'}</p></details></td><td className="max-w-[190px] px-3 py-2.5"><p className="truncate" title={agent.propertyTypes.join(', ')}>{agent.propertyTypes.join(', ')||'Any type'}</p><p className="mt-0.5 whitespace-nowrap text-[10px] text-[#788279]">{rent(agent.minRent)}–{rent(agent.maxRent)} / month</p></td><td className="px-3 py-2.5">{agent._count.notifications}</td><td className="whitespace-nowrap px-3 py-2.5">{new Date(agent.createdAt).toLocaleDateString()}</td><td className="px-3 py-2.5"><span className={'inline-flex rounded-full border px-2 py-1 text-[10px] font-semibold '+(statusStyle[agent.status]||statusStyle.PENDING)}>{agent.status}</span></td><td className="whitespace-nowrap px-3 py-2.5"><div className="flex items-center gap-1.5">{agent.status !== 'APPROVED' && <button disabled={busyId===agent.id} onClick={()=>void changeStatus(agent,'APPROVED')} className="rounded-md bg-[#53694b] px-2 py-1.5 text-[10px] font-semibold text-white disabled:opacity-40">{agent.status==='SUSPENDED'?'Reactivate':'Approve'}</button>}{agent.status!=='REJECTED'&&agent.status!=='APPROVED'&&<button disabled={busyId===agent.id} onClick={()=>void changeStatus(agent,'REJECTED')} className="rounded-md border px-2 py-1.5 text-[10px]">Reject</button>}{agent.status==='APPROVED'&&<button disabled={busyId===agent.id} onClick={()=>void changeStatus(agent,'SUSPENDED')} className="rounded-md border border-rose-200 px-2 py-1.5 text-[10px] text-rose-700">Pause</button>}</div><details className="mt-1"><summary className="cursor-pointer text-[10px] text-[#788279]">Notes & extras</summary><p className="mt-1 max-w-xs whitespace-pre-wrap text-[10px] text-[#647064]">{agent.notes||'No notes'} · {agent.canVideoPreview?'Video preview available':'Video preview not confirmed'} · WhatsApp {agent.whatsapp||'—'}</p></details></td></tr>)}{!filtered.length&&<tr><td colSpan={8} className="px-4 py-10 text-center text-sm text-[#788279]">No applications in this view.</td></tr>}</tbody></table>}
        </div>
      </div>
    </main>
  );
}

