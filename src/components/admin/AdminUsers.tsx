"use client";

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { downloadAdminCsv } from '@/lib/admin-csv';

type ManagedUser = {
  id: string;
  email: string | null;
  phone: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
  accessRole: 'LANDLORD' | 'SUPERLANDLORD' | 'ADMIN';
  emailVerifiedAt: string | null;
  createdAt: string;
  profile: { displayName: string | null; firstName: string | null; lastName: string | null } | null;
  landlordProfile: unknown | null;
  tenantProfile: unknown | null;
};

const inputClass = 'w-full rounded-lg border border-[#dce4da] bg-white px-2.5 py-2 text-xs';

function displayName(user: ManagedUser) {
  return user.profile?.displayName || [user.profile?.firstName, user.profile?.lastName].filter(Boolean).join(' ') || user.email || user.phone || user.id;
}

export default function AdminUsers() {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState('');
  const [query, setQuery] = useState('');
  const [drafts, setDrafts] = useState<Record<string, { accessRole: ManagedUser['accessRole']; status: ManagedUser['status'] }>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/users', { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Unable to load user accounts.');
      setUsers(body.users);
      setDrafts(Object.fromEntries(body.users.map((user: ManagedUser) => [user.id, { accessRole: user.accessRole, status: user.status }])));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load user accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const visibleUsers = users.filter((user) => [displayName(user), user.email, user.phone, user.accessRole, user.status]
    .some((value) => String(value || '').toLowerCase().includes(query.trim().toLowerCase())));

  function edit(id: string, key: 'accessRole' | 'status', value: string) {
    setDrafts((current) => ({ ...current, [id]: { ...current[id], [key]: value } }));
  }

  async function save(user: ManagedUser) {
    const draft = drafts[user.id];
    if (!draft || (draft.accessRole === user.accessRole && draft.status === user.status)) return;
    if (draft.accessRole === 'ADMIN' && user.accessRole !== 'ADMIN'
      && !window.confirm(`Give ${displayName(user)} administrator access to the full admin area?`)) return;
    if (draft.status === 'DEACTIVATED' && user.status !== 'DEACTIVATED'
      && !window.confirm(`Deactivate ${displayName(user)}? They will no longer be able to sign in, and their property records will be kept.`)) return;

    setBusyId(user.id);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: user.id, ...draft }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Unable to update user access.');
      setNotice(body.message || 'User access updated.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update user access.');
    } finally {
      setBusyId('');
    }
  }

  return <main className="min-h-screen bg-[#f7f8f5] text-[#26372d]">
    <header className="border-b border-[#e2e6df] bg-white"><div className="mx-auto flex max-w-7xl items-center gap-5 px-4 py-4"><Link href="/admin" className="font-semibold">NyumbaFinder Admin</Link><Link href="/admin/properties" className="text-sm text-[#6f7b71]">Properties</Link></div></header>
    <div className="mx-auto max-w-7xl px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-[#69846d]">People & access</p><h1 className="mt-1 text-3xl font-semibold">Users</h1><p className="mt-2 text-sm text-[#738075]">Assign landlord, Superlandlord or admin access, suspend accounts, or remove sign-in access.</p></div>
        <button type="button" onClick={() => downloadAdminCsv('nyumbafinder-users.csv', ['Name','Email','Phone','Access role','Profile','Status','Created'], visibleUsers.map(user => [displayName(user),user.email,user.phone,user.accessRole,[user.landlordProfile ? 'Landlord' : '',user.tenantProfile ? 'Tenant' : ''].filter(Boolean).join(', ') || '—',user.status,user.createdAt]))} disabled={!visibleUsers.length} className="rounded-lg border border-[#dce4da] bg-white px-3 py-2 text-xs font-semibold disabled:opacity-40">Export CSV</button>
      </div>

      <label className="mt-5 block max-w-md text-xs font-semibold text-[#59675d]">Find a user<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Name, email or phone" className={inputClass + ' mt-1.5'} /></label>
      {notice && <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      <div className="mt-5 overflow-x-auto rounded-xl border border-[#e1e7df] bg-white">
        <table className="w-full min-w-[980px] text-xs">
          <thead className="border-b bg-[#f6f8f4] text-left text-[10px] uppercase tracking-wide text-[#718076]"><tr><th className="px-3 py-3">User</th><th className="px-3 py-3">Profile</th><th className="w-48 px-3 py-3">Access role</th><th className="w-40 px-3 py-3">Account status</th><th className="px-3 py-3">Created</th><th className="px-3 py-3">Action</th></tr></thead>
          <tbody className="divide-y divide-[#edf0ea]">
            {!loading && visibleUsers.map(user => {
              const draft = drafts[user.id] || { accessRole: user.accessRole, status: user.status };
              const changed = draft.accessRole !== user.accessRole || draft.status !== user.status;
              return <tr key={user.id}>
                <td className="px-3 py-3"><p className="font-semibold text-[#2e4033]">{displayName(user)}</p><p className="mt-0.5 text-[#78857b]">{user.email || user.phone || 'No email or phone'}{user.emailVerifiedAt ? ' · verified' : ''}</p></td>
                <td className="px-3 py-3 text-[#5f6e62]">{[user.landlordProfile ? 'Landlord' : '',user.tenantProfile ? 'Tenant' : ''].filter(Boolean).join(' · ') || 'No profile'}</td>
                <td className="px-3 py-3"><select aria-label={'Access role for ' + displayName(user)} value={draft.accessRole} onChange={event => edit(user.id, 'accessRole', event.target.value)} className={inputClass}><option value="LANDLORD">Landlord</option><option value="SUPERLANDLORD">Superlandlord</option><option value="ADMIN">Admin</option></select></td>
                <td className="px-3 py-3"><select aria-label={'Account status for ' + displayName(user)} value={draft.status} onChange={event => edit(user.id, 'status', event.target.value)} className={inputClass}><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option><option value="DEACTIVATED">Deactivated</option></select></td>
                <td className="whitespace-nowrap px-3 py-3 text-[#6f7b71]">{new Date(user.createdAt).toLocaleDateString()}</td>
                <td className="px-3 py-3"><button type="button" onClick={() => void save(user)} disabled={!!busyId || !changed} className="rounded-lg bg-[#284b35] px-3 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">{busyId === user.id ? 'Saving…' : 'Save access'}</button></td>
              </tr>;
            })}
          </tbody>
        </table>
        {loading ? <p className="p-8 text-center text-sm text-[#78857b]">Loading user accounts…</p> : visibleUsers.length === 0 ? <p className="p-8 text-center text-sm text-[#78857b]">{users.length ? 'No users match that search.' : 'No user accounts yet.'}</p> : null}
      </div>
      <p className="mt-3 text-xs leading-5 text-[#78857b]">Deactivating removes sign-in access while keeping the account and its listing history. At least one active administrator must remain. Changes to your own admin access must be made by another administrator.</p>
    </div>
  </main>;
}
