import { useState } from 'react';
import { Api, CHANNEL_LABEL, convTitle, day, dur, when, type MetricsSummary } from '../api';
import { Button, CHANNEL_ICON, Card, Empty, PageHead, Pill, Skeleton, cx, useLoad } from '../ui';
import { Transcript } from './Calls';

const TABS = [['review', 'Conversation review'], ['metrics', 'Latency & cost'], ['users', 'Users'], ['waitlist', 'Waitlist']];

export function Admin({ tab = 'review', id }: { tab?: string; id?: string }) {
  const { data: s } = useLoad(Api.admin.stats);
  return (
    <div>
      <PageHead title="Admin" sub="Every transcript you open here is written to the audit log." />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        {[['Users', s?.users], ['Waiting', s?.waitlist], ['Conversations', s?.conversations], ['Last 7 days', s?.conversations_7d]].map(([l, v]) => (
          <Card key={l as string}><p className="text-xs text-ink-3">{l}</p><p className="num text-2xl font-semibold mt-1">{v ?? '—'}</p></Card>))}
      </div>
      <div className="flex gap-1 mb-4 border-b border-line">{TABS.map(([t, l]) => (
        <a key={t} href={`#/admin/${t}`} className={cx('px-3 pb-3 text-sm -mb-px border-b-2', tab === t ? 'border-ink font-medium' : 'border-transparent text-ink-3 hover:text-ink')}>{l}</a>))}</div>
      {tab === 'users' ? <Users /> : tab === 'waitlist' ? <Waitlist /> : tab === 'metrics' ? <Metrics /> : <Review id={id} />}
    </div>
  );
}

function Review({ id }: { id?: string }) {
  const { data } = useLoad(Api.admin.conversations);
  const { data: conv } = useLoad(() => (id ? Api.admin.conversation(id) : Promise.resolve(undefined)), [id]);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
      <Card pad={false}>{!data ? <div className="p-4"><Skeleton /></div> : !data.length ? <Empty icon="💬" title="No conversations yet" /> : (
        <ul className="divide-y divide-line">{data.map((c) => (
          <li key={c.id}><a href={`#/admin/review/${c.id}`} className={cx('block p-4', id === c.id ? 'bg-banana-soft' : 'hover:bg-sunken')}>
            <div className="flex items-center gap-2 text-xs text-ink-3"><span>{CHANNEL_ICON[c.channel]}</span><span className="font-medium text-ink">{c.user_name}</span><span>· {when(c.started_at)}</span><span className="ml-auto">{c.message_count} {c.message_count === 1 ? 'message' : 'messages'}</span></div>
            <p className={cx('text-sm mt-1 line-clamp-2', !c.summary && 'text-ink-2')}>{convTitle(c)}</p></a></li>))}</ul>)}
      </Card>
      <Card>{!id ? <Empty icon="🔍" title="Pick a conversation to review" /> : !conv ? <Skeleton className="h-64" /> : (
        <div><div className="flex flex-wrap items-center gap-2 mb-4"><Pill tone="ink">{conv.user_name}</Pill><Pill>{CHANNEL_LABEL[conv.channel] ?? conv.channel}</Pill><Pill>{conv.status}</Pill>
          <span className="text-xs text-ink-3">{when(conv.started_at)} {conv.duration_sec ? `· ${dur(conv.duration_sec)}` : ''}</span></div>
          {conv.summary && <p className="rounded-2xl bg-sunken p-4 mb-5 text-sm">{conv.summary}</p>}
          <Transcript messages={conv.messages} userLabel={conv.user_name} /></div>)}
      </Card>
    </div>
  );
}

function Users() {
  const { data } = useLoad(Api.admin.users);
  return (
    <Card pad={false} className="overflow-x-auto">{!data ? <div className="p-4"><Skeleton /></div> : (
      <table className="w-full text-sm min-w-[560px]"><thead><tr className="text-left text-xs text-ink-3 border-b border-line">
        <th className="font-medium py-3 pl-6">User</th><th className="font-medium">Role</th><th className="font-medium text-right">Conversations</th><th className="font-medium">Last seen</th><th className="font-medium pr-6">Joined</th></tr></thead>
        <tbody className="divide-y divide-line">{data.map((u) => (
          <tr key={u.id}><td className="py-3 pl-6"><p className="font-medium">{u.name}</p><p className="text-xs text-ink-3">{u.email}</p></td>
            <td><Pill tone={u.role === 'admin' ? 'ink' : 'neutral'}>{u.role}</Pill></td><td className="num text-right">{u.conversations}</td>
            <td className="text-ink-2">{when(u.last_seen_at)}</td><td className="text-ink-2 pr-6">{day(u.created_at)}</td></tr>))}</tbody></table>)}
    </Card>
  );
}

function Waitlist() {
  const { data, reload } = useLoad(Api.admin.waitlist);
  if (data && !data.length) return <Card><Empty title="Waitlist is empty" /></Card>;
  return (
    <Card pad={false} className="overflow-x-auto">{!data ? <div className="p-4"><Skeleton /></div> : (
      <table className="w-full text-sm min-w-[560px]"><thead><tr className="text-left text-xs text-ink-3 border-b border-line">
        <th className="font-medium py-3 pl-6">Person</th><th className="font-medium">Source</th><th className="font-medium">Status</th><th className="font-medium">Joined</th><th className="pr-6" /></tr></thead>
        <tbody className="divide-y divide-line">{data.map((w) => (
          <tr key={w.id}><td className="py-3 pl-6"><p className="font-medium">{w.name ?? w.email ?? w.phone ?? '—'}</p>{w.name && <p className="text-xs text-ink-3">{w.email ?? w.phone}</p>}</td>
            <td className="text-ink-2">{w.source ?? '—'}</td><td><Pill tone={w.status === 'joined' ? 'gain' : w.status === 'invited' ? 'banana' : 'neutral'}>{w.status}</Pill></td>
            <td className="text-ink-2">{when(w.created_at)}</td>
            <td className="pr-6 text-right">{w.status === 'waiting' && <Button variant="outline" className="h-8 px-3" onClick={() => Api.admin.setWaitlist(w.id, 'invited').then(reload)}>Invite</Button>}</td></tr>))}</tbody></table>)}
    </Card>
  );
}

const ms = (n: number | null) => (n == null ? '—' : n >= 10_000 ? `${Math.round(n / 1000)} s` : `${(n / 1000).toFixed(1)} s`);
const money = (n: number) => (n >= 1 ? `$${n.toFixed(2)}` : `$${n.toFixed(4)}`);

/** Per-channel latency (time to first shown text, whole turn) and cost from turn_metrics. Voice rows are whole calls. */
function Metrics() {
  const [days, setDays] = useState(7);
  const { data } = useLoad(() => Api.admin.metrics(days), [days]);
  const rows: [string, MetricsSummary][] = data
    ? [...data.by_channel.map((c) => [CHANNEL_LABEL[c.channel] ?? c.channel, c] as [string, MetricsSummary]), ['All', data.all]]
    : [];
  return (
    <Card pad={false}>
      <div className="flex items-center justify-between gap-3 p-4 border-b border-line">
        <p className="text-sm text-ink-2">Chat and WhatsApp: one row per reply. Calls: one row per call (length, and cost per minute).</p>
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Window" className="h-9 rounded-lg border border-line bg-card px-2 text-sm">
          {[1, 7, 30].map((d) => <option key={d} value={d}>Last {d === 1 ? 'day' : `${d} days`}</option>)}
        </select>
      </div>
      {!data ? <div className="p-4"><Skeleton /></div> : !data.all.turns ? <Empty icon="⏱" title="No turns recorded yet" /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm num">
            <thead className="text-xs text-ink-3 text-left"><tr className="border-b border-line">
              {['Channel', 'Turns', 'First text p50', 'p95', 'Turn / call p50', 'p95', 'Cost', 'Per turn', 'Fallbacks', 'Repaired'].map((h) => <th key={h} className="px-4 py-2 font-medium whitespace-nowrap">{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-line">{rows.map(([label, r]) => (
              <tr key={label} className={cx(label === 'All' && 'font-semibold')}>
                <td className="px-4 py-2.5">{label}</td><td className="px-4">{r.turns}</td>
                <td className="px-4">{ms(r.first_shown_ms.p50)}</td><td className="px-4 text-ink-3">{ms(r.first_shown_ms.p95)}</td>
                <td className="px-4">{ms(r.total_ms.p50)}</td><td className="px-4 text-ink-3">{ms(r.total_ms.p95)}</td>
                <td className="px-4">{money(r.cost_usd)}</td><td className="px-4 text-ink-3">{money(r.avg_cost_usd)}</td>
                <td className="px-4">{r.fallbacks}</td><td className="px-4">{r.repaired}</td>
              </tr>))}
            </tbody>
          </table>
          <p className="p-4 text-xs text-ink-3">
            By day: {data.daily.map((d) => `${d.day.slice(5)} · ${d.turns} turns · first text ${ms(d.first_shown_ms.p50)} · ${money(d.cost_usd)}`).join('   |   ')}
          </p>
        </div>
      )}
    </Card>
  );
}
