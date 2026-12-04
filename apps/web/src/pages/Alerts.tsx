import { Bell, BellRing, CalendarClock, Newspaper, Phone, Target, TrendingUp } from 'lucide-react';
import { Api, when } from '../api';
import { Button, Card, Empty, Eyebrow, LinkButton, PageHead, Pill, Skeleton, cx, useLoad } from '../ui';

const KIND: Record<string, [typeof Bell, string]> = { price: [TrendingUp, 'Price'], goal: [Target, 'Goal'], sip_reminder: [CalendarClock, 'SIP reminder'], news: [Newspaper, 'News'], custom: [Bell, 'Custom'] };
const CHANNEL: Record<string, string> = { whatsapp: 'WhatsApp', web: 'in app', voice: 'call', email: 'email', sms: 'SMS', push: 'push' };

export function Alerts() {
  const { data, reload } = useLoad(Api.alerts);
  const groups = [['active', 'Watching'], ['triggered', 'Triggered'], ['dismissed', 'Dismissed']] as const;
  return (
    <div>
      <PageHead title="Alerts" sub="Banana watches these and nudges you on the channel you chose. Ask on a call to add one." />
      {!data ? <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-[72px]" />)}</div>
        : !data.length ? <Card><Empty icon={<BellRing />} title="Nothing on watch yet" sub="Try saying: “Tell me if Infosys drops below ₹1,500.”"
          action={<LinkButton href="#/calls"><Phone size={16} />Call Banana</LinkButton>} /></Card> : (
        <div className="space-y-7 stagger">{groups.map(([st, label]) => {
          const list = data.filter((a) => a.status === st);
          if (!list.length) return null;
          return (
            <section key={st}><Eyebrow className="mb-2.5 px-1">{label} · {list.length}</Eyebrow>
              <Card pad={false}><ul className="divide-y divide-line">{list.map((a) => {
                const [I, kind] = KIND[a.kind] ?? [Bell, a.kind];
                return (
                  <li key={a.id} className={cx('flex items-center gap-4 p-4 sm:px-6 transition-opacity', st === 'dismissed' && 'opacity-60')}>
                    <span className={cx('grid place-items-center h-10 w-10 rounded-xl shrink-0', st === 'triggered' ? 'bg-banana-soft text-banana-deep' : 'bg-sunken text-ink-2')}><I size={18} /></span>
                    <div className="flex-1 min-w-0"><p className="font-medium text-sm truncate">{a.title}</p>
                      <p className="text-xs text-ink-3 truncate">{kind} · via {CHANNEL[a.channel] ?? a.channel} · {a.triggered_at ? `fired ${when(a.triggered_at)}` : `since ${when(a.created_at)}`}</p></div>
                    <Pill className="hidden sm:inline-flex" tone={st === 'active' ? 'gain' : st === 'triggered' ? 'banana' : 'neutral'}>{st === 'active' ? 'Watching' : st}</Pill>
                    {st !== 'dismissed'
                      ? <Button variant="ghost" className="h-8 px-3" onClick={() => Api.updateAlert(a.id, 'dismissed').then(reload)}>Dismiss</Button>
                      : <Button variant="ghost" className="h-8 px-3" onClick={() => Api.updateAlert(a.id, 'active').then(reload)}>Restore</Button>}
                  </li>);
              })}</ul></Card></section>
          );
        })}</div>
      )}
    </div>
  );
}
