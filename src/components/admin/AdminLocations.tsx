"use client";
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { downloadAdminCsv } from '@/lib/admin-csv';

type LocationRow = { id: string; name: string; kind: string; parent: string; children: number };

export default function AdminLocations() {
  const [counties, setCounties] = useState<any[]>([]);
  const [form, setForm] = useState({ kind:'county', name:'', code:'', countyId:'', townId:'' });
  const load=()=>fetch('/api/admin/locations').then(r=>r.json()).then(setCounties);
  useEffect(()=>{load();},[]);
  async function add(){const body={...form}; const r=await fetch('/api/admin/locations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}); if(r.ok){setForm({...form,name:'',code:''});load();}}
  const towns=counties.find(c=>c.id===form.countyId)?.towns||[];
  const rows = useMemo<LocationRow[]>(() => counties.flatMap((county) => [
    { id: county.id, name: county.name, kind: 'County', parent: 'Kenya', children: county.towns?.length ?? 0 },
    ...(county.towns ?? []).flatMap((town: any) => [
      { id: town.id, name: town.name, kind: town.level === 'CITY' ? 'City' : 'Town', parent: county.name, children: town.areas?.length ?? 0 },
      ...(town.areas ?? []).map((area: any) => ({ id: area.id, name: area.name, kind: 'Area', parent: town.name + ', ' + county.name, children: 0 })),
    ]),
  ]), [counties]);

  return <main className="min-h-screen bg-muted/20"><header className="border-b bg-background"><div className="mx-auto flex max-w-7xl gap-5 px-4 py-4"><Link href="/admin" className="font-semibold">NyumbaFinder Admin</Link><Link href="/admin/properties" className="text-sm text-muted-foreground">Properties</Link></div></header><div className="mx-auto max-w-7xl px-4 py-8"><div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-3xl font-semibold">Locations</h1><p className="mt-2 text-sm text-muted-foreground">Manage Kenya → county → town/city → area hierarchy.</p></div><button type="button" disabled={!rows.length} onClick={()=>downloadAdminCsv('nyumbafinder-locations.csv',['Name','Type','Parent','Child locations'],rows.map(row=>[row.name,row.kind,row.parent,row.children]))} className="rounded-lg border bg-white px-3 py-2 text-xs font-semibold disabled:opacity-40">Export CSV</button></div><div className="mt-6 grid gap-3 rounded-xl border bg-background p-4 md:grid-cols-4"><select value={form.kind} onChange={e=>setForm({...form,kind:e.target.value})} className="h-10 rounded-md border bg-background px-2 text-sm"><option value="county">County</option><option value="town">Town / City</option><option value="area">Area / Estate</option></select><input value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Location name" className="h-10 rounded-md border px-3 text-sm"/>{form.kind==='county'?<input value={form.code} onChange={e=>setForm({...form,code:e.target.value})} placeholder="County code" className="h-10 rounded-md border px-3 text-sm"/>:form.kind==='town'?<select value={form.countyId} onChange={e=>setForm({...form,countyId:e.target.value})} className="h-10 rounded-md border bg-background px-2 text-sm"><option value="">County</option>{counties.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>:<select value={form.townId} onChange={e=>setForm({...form,townId:e.target.value})} className="h-10 rounded-md border bg-background px-2 text-sm"><option value="">Town / City</option>{towns.map((t:any)=><option key={t.id} value={t.id}>{t.name}</option>)}</select>}<button onClick={add} className="h-10 rounded-md bg-primary px-5 text-sm text-primary-foreground">Add location</button></div><div className="mt-5 overflow-x-auto rounded-xl border bg-background"><table className="w-full min-w-[620px] text-left text-xs"><thead className="border-b bg-muted/40 text-[10px] uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2.5">Location</th><th className="px-3 py-2.5">Type</th><th className="px-3 py-2.5">Parent</th><th className="px-3 py-2.5">Child locations</th></tr></thead><tbody className="divide-y">{rows.map(row=><tr key={row.id} className="hover:bg-muted/20"><td className="px-3 py-2.5 font-semibold">{row.name}</td><td className="px-3 py-2.5">{row.kind}</td><td className="px-3 py-2.5 text-muted-foreground">{row.parent}</td><td className="px-3 py-2.5">{row.children}</td></tr>)}</tbody></table>{!rows.length&&<p className="p-8 text-center text-sm text-muted-foreground">No locations loaded.</p>}</div></div></main>;
}

