/**
 * Banana text chat: streamed replies (reviewed a sentence at a time on the server), tool-call chips while Banana
 * looks things up, rupee figures linked to where they came from, and suggested prompts to get going.
 */
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { streamChat, type Citation, type Message } from './api';
import { cx, ErrorNote } from './ui';

type Tool = { name: string; status: 'running' | 'done' | 'error' };
type Turn = { key: string; role: 'user' | 'assistant'; content: string; citations?: Citation[]; tools?: Tool[]; live?: boolean };

const TOOL_LABEL: Record<string, string> = {
  get_portfolio: 'Checking your portfolio', get_portfolio_totals: 'Adding it up', get_portfolio_xray: 'X-raying your funds',
  get_daily_briefing: "Today's moves", get_goals: 'Looking at your goals', get_goal_projections: 'Projecting your goals',
  project_savings: 'Running the numbers', get_tax_view: 'Checking tax', create_goal: 'Saving your goal', add_holding: 'Adding the holding',
  save_memory: 'Remembering that', search_mutual_funds: 'Finding the fund', get_mutual_fund_nav: 'Fetching the NAV',
  get_stock_quote: 'Live price', get_ipo_info: 'IPO calendar',
};
const toolLabel = (n: string) => TOOL_LABEL[n] ?? n.replace(/^get_/, '').replace(/_/g, ' ');

const SOURCE_LABEL: Record<string, string> = { you: 'what you said', profile: 'your profile' };
const sourceLabel = (c: Citation) => `From ${SOURCE_LABEL[c.source] ?? toolLabel(c.source).toLowerCase()}${c.field ? ` · ${c.field.replace(/_rupees$|_pct$/, '').replace(/_/g, ' ')}` : ''}`;

export const SUGGESTIONS = [
  'Mera portfolio kaisa chal raha hai?',
  'Where am I losing money?',
  'How far is my biggest goal?',
  'SIP kya hota hai, simple mein?',
  "What moved in my portfolio today?",
  'Am I paying too much in fund fees?',
];

const fromMessages = (messages: Message[]): Turn[] => {
  const out: Turn[] = [];
  let tools: Tool[] = [];
  for (const m of messages) {
    if (m.role === 'tool') { if (m.tool_name) tools.push({ name: m.tool_name, status: /"(error|needs_confirmation)"/.test(m.content) ? 'error' : 'done' }); continue; }
    if (m.role !== 'user' && m.role !== 'assistant') continue;
    let citations: Citation[] | undefined;
    try { citations = m.metadata ? JSON.parse(m.metadata).citations : undefined; } catch { /* old rows */ }
    out.push({ key: m.id, role: m.role, content: m.content, citations, tools: m.role === 'assistant' && tools.length ? tools : undefined });
    if (m.role === 'assistant') tools = [];
  }
  return out;
};

export function Chat({ id, messages = [], onConversation, suggestions = SUGGESTIONS }: {
  id?: string; messages?: Message[]; onConversation?: (id: string, isNew: boolean) => void; suggestions?: string[];
}) {
  const [turns, setTurns] = useState<Turn[]>(() => fromMessages(messages));
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [turns]);

  const update = (key: string, f: (t: Turn) => Turn) => setTurns((ts) => ts.map((t) => (t.key === key ? f(t) : t)));

  async function send(message: string) {
    const msg = message.trim();
    if (!msg || busy) return;
    const key = `a-${Date.now()}`, userKey = `u-${Date.now()}`;
    setBusy(true); setErr(''); setText('');
    setTurns((ts) => [...ts, { key: userKey, role: 'user', content: msg }, { key, role: 'assistant', content: '', tools: [], live: true }]);
    try {
      const done = await streamChat(msg, id, (e) => {
        if (e.type === 'text') update(key, (t) => ({ ...t, content: t.content + e.delta }));
        else if (e.type === 'reset') update(key, (t) => ({ ...t, content: '' }));
        else update(key, (t) => {
          const tools = [...(t.tools ?? [])];
          const i = tools.findIndex((x) => x.name === e.name && x.status === 'running');
          if (i >= 0) tools[i] = { name: e.name, status: e.status }; else tools.push({ name: e.name, status: e.status });
          return { ...t, tools };
        });
      });
      update(key, (t) => ({ ...t, content: done.reply, citations: done.citations, live: false,
        tools: t.tools?.length ? t.tools : done.tools.map((name) => ({ name, status: 'done' as const })) }));
      onConversation?.(done.conversation_id, !id);
    } catch (e) {
      setTurns((ts) => ts.filter((t) => t.key !== key && t.key !== userKey));
      setErr((e as Error).message); setText(msg);
    } finally { setBusy(false); }
  }

  return (
    <div className="flex flex-col min-h-[50vh]">
      {!turns.length ? (
        <div className="flex-1 grid place-items-center text-center py-8">
          <div>
            <p className="text-4xl mb-3" aria-hidden>🍌</p>
            <p className="font-semibold text-lg">Kya scene hai? Ask me anything about your money.</p>
            <p className="text-ink-3 text-sm mt-1">English, Hindi or Hinglish. I'll pull your real numbers.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2 max-w-xl mx-auto">
              {suggestions.map((s) => (
                <button key={s} onClick={() => send(s)} disabled={busy}
                  className="rounded-full border border-line bg-card px-3.5 h-9 text-sm hover:border-ink hover:bg-sunken transition">{s}</button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <ol className="space-y-4 flex-1" aria-live="polite">
          {turns.map((t) => <TurnView key={t.key} turn={t} />)}
        </ol>
      )}
      <div ref={end} />
      <form className="mt-6 pt-4 border-t border-line flex gap-2 sticky bottom-0 bg-card" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message Banana…" aria-label="Message Banana" disabled={busy} autoFocus={!id}
          className="flex-1 min-w-0 h-11 rounded-xl border border-line bg-card px-3.5 text-[15px] outline-none focus:border-ink focus:ring-4 focus:ring-banana/40" />
        <button disabled={busy || !text.trim()} className="rounded-xl h-11 px-4 bg-ink text-paper text-sm font-semibold disabled:opacity-40">{busy ? '…' : 'Send'}</button>
      </form>
      <div className="mt-2"><ErrorNote msg={err} /></div>
    </div>
  );
}

function TurnView({ turn: t }: { turn: Turn }) {
  if (t.role === 'user')
    return (
      <li className="flex flex-col items-end ml-auto max-w-[85%]">
        <p className="rounded-2xl rounded-br-md bg-ink text-paper px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap">{t.content}</p>
      </li>
    );
  return (
    <li className="flex flex-col items-start max-w-[92%]">
      <span className="text-[11px] text-ink-3 mb-1">🍌 Banana</span>
      {!!t.tools?.length && (
        <div className="flex flex-wrap gap-1.5 mb-1.5" aria-label="What Banana looked up">
          {t.tools.map((x, i) => (
            <span key={i} className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 h-6 text-[11px] border',
              x.status === 'running' ? 'border-banana bg-banana-soft text-ink' : x.status === 'error' ? 'border-line text-ink-3 line-through' : 'border-line text-ink-2')}>
              {x.status === 'running' ? <span className="h-1.5 w-1.5 rounded-full bg-ink animate-pulse" /> : x.status === 'done' ? '✓' : '·'} {toolLabel(x.name)}
            </span>
          ))}
        </div>
      )}
      <div className="rounded-2xl rounded-bl-md bg-banana-soft px-4 py-2.5 text-sm leading-relaxed min-w-[3rem]">
        {t.content ? <Rich text={t.content} citations={t.citations} /> : t.live ? <Dots /> : null}
        {t.live && t.content && <span className="inline-block w-1.5 h-4 align-middle bg-ink/60 animate-pulse ml-0.5" />}
      </div>
    </li>
  );
}

const Dots = () => (
  <span className="flex gap-1 py-1" aria-label="Banana is thinking">
    {[0, 150, 300].map((d) => <span key={d} className="h-1.5 w-1.5 rounded-full bg-ink-3 animate-bounce" style={{ animationDelay: `${d}ms` }} />)}
  </span>
);

/** A small Markdown subset (paragraphs, "- " bullets, **bold**) with cited rupee figures marked. */
function Rich({ text, citations = [] }: { text: string; citations?: Citation[] }) {
  const blocks = text.trim().split(/\n{2,}/);
  return (
    <>
      {blocks.map((b, i) => {
        const lines = b.split('\n');
        if (lines.every((l) => /^\s*[-*•]\s/.test(l)))
          return <ul key={i} className="list-disc pl-5 my-1.5 space-y-0.5">{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*[-*•]\s/, ''), citations)}</li>)}</ul>;
        return <p key={i} className={cx(i > 0 && 'mt-2')}>{lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{inline(l, citations)}</Fragment>)}</p>;
      })}
    </>
  );
}

function inline(s: string, citations: Citation[]): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*)/g).flatMap((part, i): ReactNode[] => {
    const bold = /^\*\*(.+)\*\*$/.exec(part);
    const body = cite(bold ? bold[1] : part, citations, i);
    return bold ? [<strong key={i}>{body}</strong>] : body;
  });
}

function cite(s: string, citations: Citation[], k: number): ReactNode[] {
  if (!citations.length) return [s];
  const figs = [...new Set(citations.map((c) => c.figure))].sort((a, b) => b.length - a.length);
  const re = new RegExp(`(${figs.map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');
  return s.split(re).map((part, i) => {
    const c = citations.find((x) => x.figure === part);
    return c
      ? <abbr key={`${k}-${i}`} title={sourceLabel(c)} tabIndex={0}
          className="no-underline rounded px-0.5 bg-card/70 border-b border-dotted border-ink-3 cursor-help">{part}</abbr>
      : part;
  });
}
