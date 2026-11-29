"use client";
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { downloadAdminCsv } from '@/lib/admin-csv';
export default function AdminActivity() {
  const [items,setItems]=useState<any[]>([]);
  useEffect(()=>{fetch('/api/admin/activity').then(r=>r.json()).then(setItems)},[]);
  return <main className="min-h-screen bg-muted/20"><header className="border-b bg-background"><div className="mx-auto flex max-w-7xl gap-5 px-4 py-4"><Link href="/admin" className="font-semibold">NyumbaFinder Admin</Link><Link href="/admin/properties" className="text-sm text-muted-foreground">Properties</Link></div></header><div className="mx-auto max-w-7xl px-4 py-8"><div className="flex items-center justify-between gap-3"><h1 className="text-3xl font-semibold">Activity log</h1><button type="button" disabled={!items.length} onClick={()=>downloadAdminCsv('nyumbafinder-activity.csv',['Date/time','Action','Entity','Entity ID'],items.map(i=>[i.createdAt,i.action,i.entityType,i.entityId]))} className="rounded-lg border bg-white px-3 py-2 text-xs font-semibold disabled:opacity-40">Export CSV</button></div><div className="mt-6 divide-y overflow-hidden rounded-xl border bg-background text-xs">{items.map(i=><div key={i.id} className="grid gap-1.5 px-3 py-2.5 md:grid-cols-[190px_220px_1fr]"><span className="whitespace-nowrap text-muted-foreground">{new Date(i.createdAt).toLocaleString()}</span><span className="font-semibold">{i.action}</span><span className="truncate text-muted-foreground">{i.entityType}{i.entityId?' · '+i.entityId:''}</span></div>)}{items.length===0&&<p className="p-8 text-center text-sm text-muted-foreground">No activity recorded.</p>}</div></div></main>;
}

