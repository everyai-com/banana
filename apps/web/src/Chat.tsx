/**
 * Banana text chat: streamed replies (reviewed a sentence at a time on the server), tool-call chips while Banana
 * looks things up, rupee figures linked to where they came from, and suggested prompts to get going.
 */
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { streamChat, type Citation, type Message } from './api';
import { ArrowUp, Check, X } from 'lucide-react';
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
        else if (e.type === 'reply') update(key, (t) => ({ ...t, content: e.reply, citations: e.citations, live: false }));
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
    // Desktop: the thread scrolls inside its card and the composer sits at the card's foot.
    // Phone: the page scrolls and the composer sticks just above the bottom nav (--bottom-nav-h).
    <div className="flex flex-col min-h-[50vh] lg:min-h-0 lg:h-full">
      <div className="flex-1 lg:min-h-0 lg:overflow-y-auto overscroll-contain lg:-mx-6 lg:px-6 lg:pt-3 lg:pb-2 lg:[mask-image:linear-gradient(to_bottom,transparent,black_20px)]">
        {!turns.length ? (
          <div className="grid place-items-center text-center py-8 sm:py-12 h-full animate-fade">
            <div>
              <img src="/banana.svg" alt="" aria-hidden className="mx-auto h-14 w-14 -rotate-[8deg] mb-4 drop-shadow-[0_8px_16px_rgba(138,100,0,.25)]" />
              <p className="text-xl display">Kya scene hai?</p>
              <p className="text-ink-2 mt-1">Ask me anything about your money. English, Hindi or Hinglish; I'll pull your real numbers.</p>
              <div className="mt-6 flex flex-wrap justify-center gap-2 max-w-xl mx-auto [&>*:nth-child(n+5)]:hidden sm:[&>*:nth-child(n+5)]:inline-flex">
                {suggestions.map((s) => (
                  <button key={s} onClick={() => send(s)} disabled={busy}
                    className="press inline-flex items-center rounded-full border border-line-strong bg-card px-3.5 h-9 text-sm text-ink-2 hover:text-ink hover:border-ink-3 hover:bg-sunken">{s}</button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <ol className="space-y-5" aria-live="polite">
            {turns.map((t) => <TurnView key={t.key} turn={t} />)}
          </ol>
        )}
        <div ref={end} className="scroll-mb-[calc(var(--bottom-nav-h)+5rem)] lg:scroll-mb-0" />
      </div>
      <div className="sticky bottom-[var(--bottom-nav-h)] lg:static z-10 -mx-5 sm:-mx-6 px-5 sm:px-6 pt-3 pb-3 lg:pb-0 bg-card
        before:content-[''] before:absolute before:inset-x-0 before:-top-6 before:h-6 before:bg-gradient-to-t before:from-card before:to-transparent before:pointer-events-none lg:before:hidden lg:border-t lg:border-line lg:mt-2">
        <form className="flex items-center gap-2 rounded-full border border-line-strong bg-card pl-4 pr-1.5 h-12 transition focus-within:border-ink focus-within:ring-4 focus-within:ring-banana/35"
          onSubmit={(e) => { e.preventDefault(); void send(text); }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message Banana…" aria-label="Message Banana" disabled={busy} autoFocus={!id}
            enterKeyHint="send" className="flex-1 min-w-0 bg-transparent text-base outline-none placeholder:text-ink-3/80" />
          <button aria-label="Send" title="Send" disabled={busy || !text.trim()}
            className="press grid place-items-center h-9 w-9 shrink-0 rounded-full bg-ink text-paper disabled:bg-line-strong disabled:text-ink-3">
            {busy ? <span className="h-3.5 w-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" /> : <ArrowUp size={18} strokeWidth={2.4} />}
          </button>
        </form>
        <div className={cx(err && 'mt-2')}><ErrorNote msg={err} /></div>
      </div>
    </div>
  );
}

function TurnView({ turn: t }: { turn: Turn }) {
  if (t.role === 'user')
    return (
      <li className="flex flex-col items-end ml-auto max-w-[85%] animate-rise">
        <p className="rounded-[20px] rounded-br-md bg-ink text-paper px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap">{t.content}</p>
      </li>
    );
  return (
    <li className="flex flex-col items-start max-w-[92%] sm:max-w-[85%] animate-rise">
      <span className="text-xs font-medium text-ink-3 mb-1.5">🍌 Banana</span>
      {!!t.tools?.length && (
        <div className="flex flex-wrap gap-1.5 mb-1.5" aria-label="What Banana looked up">
          {t.tools.map((x, i) => (
            <span key={i} className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 h-6 text-xs font-medium transition-colors',
              x.status === 'running' ? 'skeleton text-ink' : x.status === 'error' ? 'bg-sunken text-ink-3 line-through' : 'bg-sunken text-ink-2')}>
              {x.status === 'running' ? <span className="h-1.5 w-1.5 rounded-full bg-banana-deep animate-pulse" /> : x.status === 'done' ? <Check size={12} strokeWidth={3} className="text-gain" /> : <X size={12} />}
              {toolLabel(x.name)}
            </span>
          ))}
        </div>
      )}
      <div className="rounded-[20px] rounded-bl-md bg-banana-soft px-4 py-3 text-[15px] leading-relaxed min-w-[3rem]">
        {t.content ? <Rich text={t.content} citations={t.citations} tail={t.live ? <Caret /> : null} /> : t.live ? <Dots /> : null}
      </div>
    </li>
  );
}

const Caret = () => <span aria-hidden className="inline-block w-[3px] h-4 rounded-full align-[-2px] bg-banana-deep animate-pulse ml-1" />;

const Dots = () => (
  <span className="flex gap-1 py-1" aria-label="Banana is typing">
    {[0, 150, 300].map((d) => <span key={d} className="h-1.5 w-1.5 rounded-full bg-ink-3 animate-bounce" style={{ animationDelay: `${d}ms` }} />)}
  </span>
);

const BULLET = /^\s*[-*•]\s/;

/** A small Markdown subset (paragraphs, "- " bullets, **bold**) with cited rupee figures marked. */
function Rich({ text, citations = [], tail }: { text: string; citations?: Citation[]; tail?: ReactNode }) {
  const blocks = text.trim().split(/\n{2,}/);
  // `tail` (the streaming caret) goes at the end of the very last line, not on a line of its own.
  const lastBlock = blocks.length - 1;
  return (
    <>
      {blocks.flatMap((b, i) => {
        // A block can mix a lead-in line with bullets ("Two levers:\n- …\n- …"): split it into runs.
        const runs: { bullet: boolean; lines: string[] }[] = [];
        for (const l of b.split('\n')) {
          const bullet = BULLET.test(l), last = runs[runs.length - 1];
          if (last && last.bullet === bullet) last.lines.push(l); else runs.push({ bullet, lines: [l] });
        }
        return runs.map((r, j) => {
          const end = (k: number) => (i === lastBlock && j === runs.length - 1 && k === r.lines.length - 1 ? tail : null);
          return r.bullet
            ? <ul key={`${i}-${j}`} className="list-disc marker:text-banana-deep pl-5 my-1.5 space-y-1">{r.lines.map((l, k) => <li key={k}>{inline(l.replace(BULLET, ''), citations)}{end(k)}</li>)}</ul>
            : <p key={`${i}-${j}`} className={cx((i > 0 || j > 0) && 'mt-2')}>{r.lines.map((l, k) => <Fragment key={k}>{k > 0 && <br />}{inline(l, citations)}{end(k)}</Fragment>)}</p>;
        });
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
          className="no-underline rounded-[5px] px-1 -mx-0.5 bg-card/80 font-semibold border-b border-dotted border-banana-deep cursor-help focus-visible:outline-2">{part}</abbr>
      : part;
  });
}
