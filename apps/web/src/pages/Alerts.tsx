import { Api, when } from '../api';
import { Button, Card, Empty, PageHead, Pill, Skeleton, useLoad } from '../ui';

const KIND: Record<string, [string, string]> = { price: ['📈', 'Price'], goal: ['🎯', 'Goal'], sip_reminder: ['🗓️', 'SIP reminder'], news: ['📰', 'News'], custom: ['🔔', 'Custom'] };

export function Alerts() {
  const { data, reload } = useLoad(Api.alerts);
  const groups = [['active', 'Watching'], ['triggered', 'Triggered'], ['dismissed', 'Dismissed']] as const;
  return (
    <div>
      <PageHead title="Alerts" sub="Banana watches these and nudges you on the channel you chose. Ask on a call to add one." />
      {!data ? <Skeleton className="h-60" /> : !data.length ? <Card><Empty icon="🔔" title="No alerts" sub="Try: “Tell me if Infosys drops below ₹1,500.”" /></Card> : (
        <div className="space-y-6">{groups.map(([st, label]) => {
          const list = data.filter((a) => a.status === st);
          if (!list.length) return null;
          return (
            <section key={st}><h2 className="text-xs font-medium uppercase tracking-wider text-ink-3 mb-2">{label} · {list.length}</h2>
              <Card pad={false}><ul className="divide-y divide-line">{list.map((a) => (
                <li key={a.id} className="flex items-center gap-4 p-4 sm:px-6">
                  <span className="grid place-items-center h-10 w-10 rounded-xl bg-paper text-lg">{KIND[a.kind]?.[0] ?? '🔔'}</span>
                  <div className="flex-1 min-w-0"><p className="font-medium text-sm">{a.title}</p>
                    <p className="text-xs text-ink-3">{KIND[a.kind]?.[1] ?? a.kind} · via {a.channel} · {a.triggered_at ? `fired ${when(a.triggered_at)}` : `since ${when(a.created_at)}`}</p></div>
                  <Pill tone={st === 'active' ? 'gain' : st === 'triggered' ? 'banana' : 'neutral'}>{st}</Pill>
                  {st !== 'dismissed'
                    ? <Button variant="ghost" className="h-8 px-3" onClick={() => Api.updateAlert(a.id, 'dismissed').then(reload)}>Dismiss</Button>
                    : <Button variant="ghost" className="h-8 px-3" onClick={() => Api.updateAlert(a.id, 'active').then(reload)}>Restore</Button>}
                </li>))}</ul></Card></section>
          );
        })}</div>
      )}
    </div>
  );
}
