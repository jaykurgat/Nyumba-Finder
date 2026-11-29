"use client";
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { downloadAdminCsv } from '@/lib/admin-csv';

type Report = { id: string; type: string; description: string | null; status: string; createdAt: string; property: { id: string; title: string; location: string; status: string } };

export default function AdminReports() {
  const [reports, setReports] = useState<Report[]>([]);
  const load = () => fetch('/api/admin/reports').then(r => r.json()).then(setReports);
  useEffect(() => { load(); }, []);
  async function update(id: string, status: string) {
    await fetch('/api/admin/reports', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, status }) });
    load();
  }
  return <main className="min-h-screen bg-muted/20"><header className="border-b bg-background"><div className="mx-auto flex max-w-7xl gap-5 px-4 py-4"><Link href="/admin" className="font-semibold">NyumbaFinder Admin</Link><Link href="/admin/properties" className="text-sm text-muted-foreground">Properties</Link></div></header><div className="mx-auto max-w-7xl px-4 py-8"><div className="flex flex-wrap items-end justify-between gap-3"><h1 className="text-3xl font-semibold">Reports & problems</h1><button type="button" onClick={()=>downloadAdminCsv('nyumbafinder-reports.csv',['Listing','Location','Issue','Description','Status','Submitted'],reports.map(r=>[r.property.title,r.property.location,r.type,r.description,r.status,r.createdAt]))} disabled={!reports.length} className="rounded-lg border bg-white px-3 py-2 text-xs font-semibold disabled:opacity-40">Export CSV</button></div><div className="mt-6 overflow-x-auto rounded-xl border bg-background"><table className="w-full min-w-[760px] text-xs"><thead className="border-b bg-muted/40 text-left text-[10px] uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2.5">Listing</th><th className="px-3 py-2.5">Issue</th><th className="px-3 py-2.5">Description</th><th className="px-3 py-2.5">Status</th></tr></thead><tbody className="divide-y">{reports.map(r => <tr key={r.id}><td className="px-3 py-2.5"><Link href={'/properties/'+r.property.id} className="font-medium">{r.property.title}</Link><div className="text-[10px] text-muted-foreground">{r.property.location}</div></td><td className="px-3 py-2.5">{r.type}</td><td className="max-w-md truncate px-3 py-2.5" title={r.description || ''}>{r.description || '—'}</td><td className="px-3 py-2.5"><select value={r.status} onChange={e => update(r.id,e.target.value)} className="rounded-md border bg-background px-2 py-1.5 text-[11px]">{['OPEN','REVIEWING','RESOLVED','DISMISSED'].map(s=><option key={s}>{s}</option>)}</select></td></tr>)}</tbody></table>{reports.length===0&&<p className="p-8 text-center text-sm text-muted-foreground">No reports.</p>}</div></div></main>;
}

