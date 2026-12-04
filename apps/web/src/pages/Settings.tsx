import { useState } from 'react';
import { Bell, Blocks, Download, Lightbulb, MessageCircle, Share, Shield, Sparkles } from 'lucide-react';
import { Api, canResearch, inr, when, type Me, type VaultItem } from '../api';
import { useInstall } from '../InstallPrompt';
import { ThemeSwitch } from '../ThemeSwitch';
import { Button, Card, CardHead, Empty, ErrorNote, Field, Pill, Skeleton, Toggle, useLoad } from '../ui';
import { PRIVACY_URL, TERMS_URL } from '../legal';

const CONSENTS = [
  ['nudges', 'Banana reaches out first (nudges)'], ['call_recording', 'Call recording and transcripts'], ['memory', 'Long-term memory'], ['whatsapp_messages', 'WhatsApp messages'], ['marketing', 'Product updates'],
] as const;

const VAULT_KINDS: [string, string][] = [
  ['nominee', 'Nominee'], ['insurance_policy', 'Insurance policy'], ['advisor_contact', 'Advisor contact'], ['will_location', 'Where my will is'],
  ['broker_name', 'Broker'], ['note', 'Note'], ['other', 'Other'],
];
const kindLabel = (k: string) => VAULT_KINDS.find(([id]) => id === k)?.[1] ?? k.replace(/_/g, ' ');

export function Settings({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const consents = useLoad(Api.consents);
  const profile = useLoad(Api.profile);
  const memory = useLoad(Api.memory);
  const audit = useLoad(Api.audit);
  const [saving, setSaving] = useState<string>();
  // Nudges are on until turned off; everything else needs a yes.
  const granted = (p: string) => { const g = consents.data?.find((c) => c.purpose === p)?.granted; return p === 'nudges' ? g !== 0 : g === 1; };
  const pr = profile.data;
  const inst = useInstall();
  return (
    <div>
      <header className="flex items-center gap-4 mb-6 sm:mb-8 animate-rise">
        <span className="grid place-items-center h-16 w-16 rounded-full bg-banana text-on-banana display text-2xl shrink-0">{me.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>
        <div className="min-w-0 flex-1"><h1 className="display text-3xl sm:text-4xl truncate">{me.name.split(' ')[0]}</h1><p className="text-sm text-ink-2 truncate">Your data, your call.</p></div>
        <Button variant="outline" className="rounded-full" onClick={onLogout}>Sign out</Button>
      </header>
      <nav className="lg:hidden grid grid-cols-2 gap-2 mb-5 stagger">
        {[['#/calls', <MessageCircle size={18} />, 'Calls & chats'], ['#/alerts', <Bell size={18} />, 'Alerts'], ...(canResearch(me) ? [['#/thesis', <Lightbulb size={18} />, 'Research']] : []), ['#/apps', <Blocks size={18} />, 'Connected apps'],
          ...(me.role === 'admin' ? [['#/admin', <Shield size={18} />, 'Admin']] : []), ['#/wrapped', <Sparkles size={18} />, 'Wrapped']].map(([href, icon, label]) => (
          <a key={href as string} href={href as string} className="press lift rounded-2xl border border-line bg-card h-14 px-4 flex items-center gap-2.5 text-sm font-semibold">{icon}{label}</a>))}
      </nav>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHead title="Profile" sub={me.email} />
          {!pr ? <Skeleton className="h-40" /> : (
            <dl className="grid grid-cols-2 gap-y-4 gap-x-6 text-sm">
              {[['Age', pr.age], ['City', pr.city], ['Occupation', pr.occupation], ['Dependents', pr.dependents],
                ['Monthly income', pr.monthly_income_paise != null ? inr(pr.monthly_income_paise) : null], ['Monthly spend', pr.monthly_expense_paise != null ? inr(pr.monthly_expense_paise) : null],
                ['Risk', pr.risk_profile], ['Tax regime', pr.tax_regime]].map(([k, v]) => (
                <div key={k as string}><dt className="text-xs text-ink-3">{k}</dt><dd className="font-medium num">{v != null ? <span className="capitalize">{v}</span> : <span className="text-ink-3 font-normal">Not shared</span>}</dd></div>))}
            </dl>
          )}
          {pr && <p className="text-xs text-ink-3 mt-4">Banana fills this in as you talk. Tell it on a call or in chat to change anything.</p>}
        </Card>
        <Vault />
        <Card>
          <CardHead title="Permissions" sub="Every change is recorded in your consent history." />
          {!consents.data ? <Skeleton className="h-40" /> : (
            <ul className="divide-y divide-line -my-2">{CONSENTS.map(([p, label]) => (
              <li key={p} className="flex items-center justify-between gap-4 py-3 text-sm">{label}
                <Toggle label={label} on={granted(p)} disabled={saving === p}
                  onChange={(v) => { setSaving(p); Api.setConsent(p, v).then(consents.reload).finally(() => setSaving(undefined)); }} /></li>))}</ul>
          )}
        </Card>
        <Card>
          <CardHead title="What Banana remembers" sub="Forget anything, any time." />
          {!memory.data ? <Skeleton className="h-40" /> : !memory.data.length ? <Empty icon="🧠" title="Nothing remembered yet" sub="Facts you share on calls and chats show here." /> : (
            <ul className="space-y-2">{memory.data.map((m) => (
              <li key={m.id} className="group flex items-start gap-3 rounded-xl bg-sunken p-3 text-sm">
                <span className="flex-1">{m.fact}<span className="block mt-1"><Pill>{m.category.replace(/_/g, ' ')}</Pill> <span className="text-xs text-ink-3">from {m.source}</span></span></span>
                <button className="text-xs text-ink-3 hover:text-loss" onClick={() => Api.forget(m.id).then(memory.reload)}>Forget</button></li>))}</ul>
          )}
        </Card>
        <Card>
          <CardHead title="Appearance" sub="Dark by default. Pick light, or follow your phone." />
          <ThemeSwitch />
        </Card>
        <Card>
          <CardHead title="Banana on your home screen" sub="Opens full-screen, like an app." />
          {inst.kind === 'prompt' ? <Button onClick={inst.install}><Download size={16} />Install Banana</Button>
            : inst.kind === 'ios' ? <p className="text-sm text-ink-2">In Safari, tap <Share size={14} className="inline -mt-0.5" /> Share, then “Add to Home Screen”.</p>
            : <p className="text-sm text-ink-2">Use your browser's “Install app” or “Add to Home Screen” option. Already installed? You're set.</p>}
        </Card>
        <Card className="lg:col-span-2">
          <CardHead title="Activity log" sub="Who touched your data, and when." />
          {!audit.data ? <Skeleton className="h-32" /> : !audit.data.length ? <Empty icon="📜" title="No activity yet" /> : (
            <ul className="divide-y divide-line text-sm">{audit.data.slice(0, 8).map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-2.5"><code className="text-xs bg-sunken rounded px-1.5 py-0.5">{a.action}</code>
                <span className="text-ink-3 text-xs flex-1">{a.actor}</span><span className="text-xs text-ink-3">{when(a.created_at)}</span></li>))}</ul>
          )}
        </Card>
        <DeleteAccount onDeleted={onLogout} />
        <p className="text-xs text-ink-3 text-center"><a className="underline" href={PRIVACY_URL} target="_blank" rel="noreferrer">Privacy policy</a> · <a className="underline" href={TERMS_URL} target="_blank" rel="noreferrer">Terms</a></p>
      </div>
    </div>
  );
}

function Vault() {
  const vault = useLoad(Api.vault);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ kind: 'nominee', label: '', value: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Record<string, string>>({});
  const reveal = async (v: VaultItem) => {
    if (open[v.id] !== undefined) { const { [v.id]: _, ...rest } = open; setOpen(rest); return; }
    const r = await Api.readVault(v.id); setOpen({ ...open, [v.id]: r.value });
  };
  return (
    <Card>
      <CardHead title="Vault" sub="Encrypted with AES-256. Opening an item is logged."
        action={!adding && <Button variant="outline" className="h-8 px-3" onClick={() => setAdding(true)}>+ Add</Button>} />
      {adding && (
        <form className="space-y-3 mb-5 rounded-2xl bg-sunken p-4" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setErr('');
          try { await Api.addVault(f); setF({ kind: 'nominee', label: '', value: '' }); setAdding(false); vault.reload(); }
          catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
        }}>
          <label className="block"><span className="text-[13px] font-medium text-ink-2">Kind</span>
            <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}
              className="mt-1.5 w-full h-11 rounded-xl border border-line bg-card px-3 text-[15px] outline-none focus:border-ink">
              {VAULT_KINDS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select></label>
          <Field label="Label" required maxLength={120} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="e.g. Term insurance (LIC)" />
          <label className="block"><span className="text-[13px] font-medium text-ink-2">Details</span>
            <textarea required maxLength={10000} rows={3} value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-line bg-card px-3.5 py-2.5 text-[15px] outline-none focus:border-ink focus:ring-4 focus:ring-banana/40" /></label>
          <p className="text-xs text-ink-3">No PAN, Aadhaar, bank or card numbers, or passwords. Banana refuses them.</p>
          <ErrorNote msg={err} />
          <div className="flex gap-2"><Button type="button" variant="ghost" onClick={() => { setAdding(false); setErr(''); }}>Cancel</Button>
            <Button className="flex-1" disabled={busy}>{busy ? 'Encrypting…' : 'Save to Vault'}</Button></div>
        </form>
      )}
      {!vault.data ? <Skeleton className="h-32" /> : !vault.data.length ? (!adding && <Empty icon="🔐" title="Vault is empty" sub="Nominee details, policy numbers, notes." />) : (
        <ul className="divide-y divide-line -my-2">{vault.data.map((v) => (
          <li key={v.id} className="py-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0"><span className="font-medium block truncate">{v.label}</span><span className="block text-xs text-ink-3">{kindLabel(v.kind)}</span></span>
              <span className="flex items-center gap-1 shrink-0">
                <Button variant="ghost" className="h-8 px-3" onClick={() => reveal(v)}>{open[v.id] !== undefined ? 'Hide' : 'Show'}</Button>
                <Button variant="danger" className="h-8 px-3" onClick={() => { if (confirm(`Delete “${v.label}” from your Vault?`)) Api.deleteVault(v.id).then(vault.reload); }}>Delete</Button>
              </span>
            </div>
            {open[v.id] !== undefined && <p className="mt-2 rounded-xl bg-sunken p-3 whitespace-pre-wrap break-words">{open[v.id]}</p>}
          </li>))}</ul>
      )}
    </Card>
  );
}

function DeleteAccount({ onDeleted }: { onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <Card className="lg:col-span-2 border-loss/30">
      <CardHead title="Delete account" sub="Erases your profile, holdings, goals, conversations, memory and Vault for good. This can't be undone."
        action={!open && <Button variant="danger" className="border border-loss/30" onClick={() => setOpen(true)}>Delete my account</Button>} />
      {open && (
        <form className="space-y-3 max-w-md" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setErr('');
          try { await Api.deleteAccount(); onDeleted(); } catch (e) { setErr((e as Error).message); setBusy(false); }
        }}>
          <Field label="Type DELETE to confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          <ErrorNote msg={err} />
          <div className="flex gap-2"><Button type="button" variant="ghost" onClick={() => { setOpen(false); setTyped(''); }}>Cancel</Button>
            <Button className="flex-1 !bg-loss hover:!bg-loss/85" disabled={typed !== 'DELETE' || busy}>{busy ? 'Deleting…' : 'Permanently delete'}</Button></div>
        </form>
      )}
    </Card>
  );
}
