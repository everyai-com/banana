import { Api, when } from '../api';
import { Button, Card, PageHead, Pill, Skeleton, useLoad } from '../ui';

export const PROVIDERS: Record<string, { name: string; icon: string; blurb: string }> = {
  whatsapp: { name: 'WhatsApp', icon: '🟢', blurb: 'Chat with Banana and get alerts on WhatsApp.' },
  google_calendar: { name: 'Google Calendar', icon: '📅', blurb: 'SIP dates and review calls on your calendar.' },
  cams: { name: 'CAMS statement', icon: '📄', blurb: 'Import mutual fund holdings from your CAS.' },
  kfintech: { name: 'KFintech statement', icon: '📄', blurb: 'Import holdings from KFintech-serviced funds.' },
  zerodha_console: { name: 'Zerodha Console', icon: '📊', blurb: 'Import stock holdings (read-only export).' },
  email: { name: 'Email digests', icon: '✉️', blurb: 'A weekly summary in your inbox.' },
};

export function Apps() {
  const { data, reload } = useLoad(Api.connections);
  const byProvider = new Map((data ?? []).map((c) => [c.provider, c]));
  return (
    <div>
      <PageHead title="Connected apps" sub="Banana never asks for bank, demat or broker passwords. Imports are read-only." />
      {!data ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-52" />)}</div> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 stagger">
          {Object.entries(PROVIDERS).map(([id, p]) => {
            const c = byProvider.get(id), on = c?.status === 'connected';
            return (
              <Card key={id} className="flex flex-col">
                <div className="flex items-start justify-between mb-3"><span className="grid place-items-center h-11 w-11 rounded-2xl bg-sunken text-xl">{p.icon}</span>
                  {c && <Pill tone={on ? 'gain' : c.status === 'error' ? 'loss' : 'neutral'}>{c.status}</Pill>}</div>
                <p className="font-semibold">{p.name}</p><p className="text-sm text-ink-3 mt-1 flex-1">{p.blurb}</p>
                {c?.detail && on && <p className="text-xs text-ink-2 mt-3">{c.detail} · synced {when(c.last_sync_at)}</p>}
                <div className="mt-4">{on
                  ? <Button variant="outline" className="w-full" onClick={() => Api.disconnect(c!.id).then(reload)}>Disconnect</Button>
                  : <Button variant="outline" className="w-full" disabled title="Coming soon">Connect · soon</Button>}</div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
