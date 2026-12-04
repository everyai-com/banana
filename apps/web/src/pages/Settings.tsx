import { Download, Share } from 'lucide-react';
import { Api, inr, when, type Me } from '../api';
import { useInstall } from '../InstallPrompt';
import { ThemeSwitch } from '../ThemeSwitch';
import { Button, Card, CardHead, Empty, PageHead, Pill, SkLine, Toggle, useLoad } from '../ui';

const CONSENTS = [
  ['call_recording', 'Call recording and transcripts'], ['memory', 'Long-term memory'], ['whatsapp_messages', 'WhatsApp messages'], ['marketing', 'Product updates'],
] as const;

export function Settings({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const consents = useLoad(Api.consents);
  const vault = useLoad(Api.vault);
  const profile = useLoad(Api.profile);
  const memory = useLoad(Api.memory);
  const audit = useLoad(Api.audit);
  const granted = (p: string) => consents.data?.find((c) => c.purpose === p)?.granted === 1;
  const pr = profile.data;
  const inst = useInstall();
  return (
    <div>
      <PageHead title="Vault and settings" sub="Your data, your call." action={<Button variant="outline" onClick={onLogout}>Sign out</Button>} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHead title="Profile" sub={me.email} />
          {!pr ? <div className="grid grid-cols-2 gap-4">{[1, 2, 3, 4, 5, 6].map((i) => <SkLine key={i} w="70%" className="h-8 !rounded-lg" />)}</div> :
          <dl className="grid grid-cols-2 gap-y-4 gap-x-6 text-sm">
            {[['Age', pr?.age], ['City', pr?.city], ['Occupation', pr?.occupation], ['Dependents', pr?.dependents],
              ['Monthly income', pr?.monthly_income_paise != null ? inr(pr.monthly_income_paise) : null], ['Monthly spend', pr?.monthly_expense_paise != null ? inr(pr.monthly_expense_paise) : null],
              ['Risk', pr?.risk_profile], ['Tax regime', pr?.tax_regime]].map(([k, v]) => (
              <div key={k as string}><dt className="text-xs text-ink-3">{k}</dt><dd className="font-medium capitalize num">{v ?? '—'}</dd></div>))}
          </dl>}
        </Card>
        <Card>
          <CardHead title="Vault" sub="Encrypted with AES-256. Opening an item is logged." />
          {!vault.data?.length ? <Empty icon="🔐" title="Vault is empty" sub="Nominee details, policy numbers, notes." /> : (
            <ul className="divide-y divide-line -my-2">{vault.data.map((v) => (
              <li key={v.id} className="flex items-center justify-between py-3 text-sm"><span><span className="font-medium">{v.label}</span><span className="block text-xs text-ink-3 capitalize">{v.kind.replace('_', ' ')}</span></span><span className="text-ink-3 tracking-widest">••••••</span></li>))}</ul>
          )}
        </Card>
        <Card>
          <CardHead title="Permissions" sub="Every change is recorded in your consent history." />
          <ul className="divide-y divide-line -my-2">{CONSENTS.map(([p, label]) => (
            <li key={p} className="flex items-center justify-between py-3 text-sm">{label}
              <Toggle label={label} on={granted(p)} onChange={(v) => Api.setConsent(p, v).then(consents.reload)} /></li>))}</ul>
        </Card>
        <Card>
          <CardHead title="What Banana remembers" sub="Forget anything, any time." />
          {!memory.data?.length ? <Empty icon="🧠" title="Nothing remembered yet" /> : (
            <ul className="space-y-2">{memory.data.map((m) => (
              <li key={m.id} className="group flex items-start gap-3 rounded-xl bg-sunken p-3 text-sm">
                <span className="flex-1">{m.fact}<span className="block mt-1"><Pill>{m.category.replace('_', ' ')}</Pill> <span className="text-xs text-ink-3">from {m.source}</span></span></span>
                <button className="text-xs text-ink-3 hover:text-loss" onClick={() => Api.forget(m.id).then(memory.reload)}>Forget</button></li>))}</ul>
          )}
        </Card>
        <Card>
          <CardHead title="Appearance" sub="Dark mode follows your phone unless you pick one." />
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
          <ul className="divide-y divide-line text-sm">{(audit.data ?? []).slice(0, 8).map((a) => (
            <li key={a.id} className="flex items-center gap-3 py-2.5"><code className="text-xs bg-sunken rounded-md px-1.5 py-0.5">{a.action}</code>
              <span className="text-ink-3 text-xs flex-1">{a.actor}</span><span className="text-xs text-ink-3">{when(a.created_at)}</span></li>))}</ul>
        </Card>
      </div>
    </div>
  );
}
