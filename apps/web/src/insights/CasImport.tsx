import { useRef, useState } from 'react';
import { FileUp, Lock, ShieldCheck } from 'lucide-react';
import { Insights, rs, type CasImportResult } from '../api';
import { Button, Card, CardHead, ErrorNote, Pill } from '../ui';
import { NeedsPassword, casText } from './casPdf';

/** Import a CAMS / KFintech CAS PDF: opened here, only its text (minus identifiers) is sent. */
export function CasImport({ onImported }: { onImported: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [needPw, setNeedPw] = useState<false | 'ask' | 'wrong'>(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [res, setRes] = useState<CasImportResult>();

  async function run(f: File, pw?: string) {
    setBusy(true); setErr(undefined);
    try {
      const text = await casText(f, pw);
      const r = await Insights.importCas(text);
      setRes(r); setNeedPw(false); setPassword(''); setFile(null);
      onImported();
    } catch (e) {
      if (e instanceof NeedsPassword) setNeedPw(e.wrong ? 'wrong' : 'ask');
      else setErr((e as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <Card className="flex flex-col min-w-0">
      <CardHead title="Import your mutual funds" sub="CAS statement from CAMS or KFintech" />
      {res ? (
        <div className="space-y-3">
          <p className="text-sm"><Pill tone="gain">Imported</Pill> <span className="ml-1">{res.imported} funds, {res.transactions} transactions{res.period ? ` (${res.period.from} to ${res.period.to})` : ''}.</span></p>
          <ul className="text-xs space-y-1.5">
            {res.holdings.slice(0, 6).map((h) => (
              <li key={h.symbol} className="flex gap-2"><span className="flex-1 truncate">{h.name}</span>{h.value_rupees != null && <span className="num text-ink-3">{rs(h.value_rupees)}</span>}{!h.live_nav && <Pill>no live NAV</Pill>}</li>
            ))}
          </ul>
          {res.warnings.map((w) => <p key={w} className="text-2xs text-ink-3">{w}</p>)}
          <Button variant="outline" onClick={() => setRes(undefined)}>Import another</Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3 flex-1">
          <p className="text-sm text-ink-2">Get a <span className="font-medium text-ink">detailed</span> CAS from camsonline.com or kfintech.com (it arrives by email as a PDF), then add it here for exact purchase dates, tax lots and live NAVs.</p>
          <input ref={input} type="file" accept="application/pdf,.pdf" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { setFile(f); setNeedPw(false); void run(f); } }} />
          {needPw && file ? (
            <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void run(file, password); }}>
              <label className="block text-sm font-medium text-ink-2"><Lock className="inline h-3.5 w-3.5 mr-1 -mt-0.5" />PDF password{needPw === 'wrong' && <span className="text-loss font-normal"> (that didn't work)</span>}</label>
              <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off"
                className="w-full h-11 rounded-xl border border-line-strong bg-card px-3.5 text-base outline-none focus:border-ink focus:ring-4 focus:ring-banana/35" />
              <p className="text-2xs text-ink-3">The password you set when requesting the CAS. It's used on this device only and never sent to Banana.</p>
              <Button type="submit" disabled={busy || !password} className="w-full">{busy ? 'Reading…' : 'Open and import'}</Button>
            </form>
          ) : (
            <Button onClick={() => input.current?.click()} disabled={busy} className="w-full"><FileUp className="h-4 w-4" />{busy ? 'Reading statement…' : 'Choose CAS PDF'}</Button>
          )}
          <ErrorNote msg={err} />
          <p className="text-2xs text-ink-3 flex gap-1.5"><ShieldCheck className="h-3.5 w-3.5 shrink-0 text-gain" />The PDF is opened in your browser. PAN, email, phone, folio and bank details are removed before anything is sent, and the statement itself is never stored.</p>
        </div>
      )}
    </Card>
  );
}
