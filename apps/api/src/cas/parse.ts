/**
 * Parser for CAMS / KFintech consolidated account statements (detailed CAS), working on the text of the PDF.
 * The PDF is opened in the browser (its password never leaves the device); the API receives the text,
 * removes identifiers first (see redactStatement) and keeps only scheme-level numbers and transactions.
 */

export interface CasTransaction {
  date: string;              // YYYY-MM-DD
  kind: 'buy' | 'sell';
  units: number;             // always positive
  price_paise: number;       // NAV per unit
  amount_paise: number;      // always positive
  description: string;
}

export interface CasScheme {
  name: string;
  isin: string | null;
  amfi_code: string | null;  // when the statement prints it ("AMFI: 120503")
  fund_house: string | null;
  registrar: 'CAMS' | 'KFINTECH' | null;
  units: number;             // closing balance
  nav_paise: number | null;
  nav_date: string | null;
  cost_paise: number | null; // total cost value
  value_paise: number | null; // market value
  transactions: CasTransaction[];
}

export interface CasStatement {
  period: { from: string; to: string } | null;
  registrar: 'CAMS' | 'KFINTECH' | 'MIXED' | null;
  schemes: CasScheme[];
  warnings: string[];
}

const MONTHS: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
export function casDate(s: string): string | null {
  const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(s.trim());
  if (!m || !MONTHS[m[2].toLowerCase()]) return null;
  return `${m[3]}-${MONTHS[m[2].toLowerCase()]}-${m[1].padStart(2, '0')}`;
}
/** "1,23,456.78" → 123456.78; "(1,000.00)" → -1000. */
export function casNum(s: string): number {
  const neg = /^\(.*\)$/.test(s.trim()) || s.trim().startsWith('-');
  const n = parseFloat(s.replace(/[(),\s-]/g, '').replace(/^INR/i, ''));
  return neg ? -n : n;
}
const paise = (rupees: number) => Math.round(rupees * 100);

const DATE = String.raw`\d{1,2}-[A-Za-z]{3}-\d{4}`;
const NUM = String.raw`\(?-?[\d,]+\.\d+\)?`;
const TXN = new RegExp(String.raw`^(${DATE})\s+(.+?)\s+(${NUM})\s+(${NUM})\s+(${NUM})\s+(${NUM})\s*$`);
const SCHEME = /^(?:[A-Z0-9]{2,8}-)?\s*(.+?)\s*-?\s*ISIN\s*:\s*(IN[A-Z0-9]{10})(.*)$/i;
const CLOSING = /Closing\s+Unit\s+Balance\s*:?\s*([\d,]+\.\d+)/i;
const NAV = new RegExp(String.raw`NAV\s+on\s+(${DATE})\s*:?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+\.\d+)`, 'i');
const COST = /(?:Total\s+)?Cost\s+Value\s*:?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+\.\d+)/i;
const VALUE = new RegExp(String.raw`(?:Market\s+)?Value\s+on\s+(?:${DATE})\s*:?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+\.\d+)`, 'i');
const PERIOD = new RegExp(String.raw`(${DATE})\s+(?:To|-)\s+(${DATE})`, 'i');
const AMC = /^([A-Z][A-Za-z0-9&.' ]+?(?:Mutual\s+Fund|MF))\s*$/;
const SELL_WORDS = /redemption|redeem|switch[\s-]*out|transfer[\s-]*out|stp\s*out|swp|sale/i;

/** Removes PAN, email, phone, address-ish and bank lines before anything else looks at the text. */
export function redactStatement(text: string): string {
  return text
    .replace(/\b[A-Z]{3}[ABCFGHLJPT][A-Z]\d{4}[A-Z]\b/gi, '[pan]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/(?:\+91[\s-]?)?\b[6-9]\d{9}\b/g, '[phone]')
    .replace(/\b(?:folio\s*(?:no\.?|number)?\s*:?\s*)[\w/ -]{3,30}/gi, 'Folio: [folio]')
    .replace(/^\s*(?:bank(?:\s*(?:name|details|a\/c))?\s*:|address\s*:|mobile|phone|e-?mail|nominee|guardian|joint\s*holder).*$/gim, '')
    .replace(/^.*\b(?:ifsc|micr|a\/c\s*no|account\s*(?:no|number))\b.*$/gim, '')
    .replace(/\b\d{9,18}\b/g, '[number]');
}

export function parseCas(raw: string): CasStatement {
  const lines = raw.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const schemes: CasScheme[] = [];
  const warnings: string[] = [];
  let house: string | null = null;
  let cur: CasScheme | null = null;
  let period: CasStatement['period'] = null;
  const regs = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!period) {
      const p = PERIOD.exec(line);
      if (p && casDate(p[1]) && casDate(p[2])) period = { from: casDate(p[1])!, to: casDate(p[2])! };
    }
    const amc = AMC.exec(line);
    if (amc && !/ISIN/i.test(line)) { house = amc[1].replace(/\s+MF$/, ' Mutual Fund'); continue; }

    let sm = SCHEME.exec(line);
    // A long scheme name can wrap onto the next line before "ISIN:".
    if (!sm && i + 1 < lines.length && /^ISIN\s*:/i.test(lines[i + 1]) && !TXN.test(line)) { sm = SCHEME.exec(`${line} - ${lines[i + 1]}`); if (sm) i++; }
    if (sm) {
      const rest = sm[3] ?? '';
      const registrar = /KFIN|KARVY/i.test(rest) ? 'KFINTECH' : /CAMS/i.test(rest) ? 'CAMS' : null;
      if (registrar) regs.add(registrar);
      const amfi = /AMFI\s*(?:code)?\s*:?\s*(\d{5,7})/i.exec(rest);
      cur = {
        name: sm[1].replace(/\((?:non[- ]demat|demat)\)/gi, '').replace(/\s*-\s*$/, '').replace(/\s+/g, ' ').trim(),
        isin: sm[2].toUpperCase(), amfi_code: amfi?.[1] ?? null, fund_house: house, registrar,
        units: 0, nav_paise: null, nav_date: null, cost_paise: null, value_paise: null, transactions: [],
      };
      schemes.push(cur);
      continue;
    }
    if (!cur) continue;

    const t = TXN.exec(line);
    if (t) {
      const date = casDate(t[1]);
      const amount = casNum(t[3]), units = casNum(t[4]), price = casNum(t[5]);
      if (!date || !Number.isFinite(units) || !Number.isFinite(price) || units === 0 || price <= 0) continue;
      const sell = units < 0 || (amount < 0 && SELL_WORDS.test(t[2])) || (SELL_WORDS.test(t[2]) && !/purchase|switch[\s-]*in/i.test(t[2]));
      cur.transactions.push({ date, kind: sell ? 'sell' : 'buy', units: Math.abs(units), price_paise: paise(price), amount_paise: paise(Math.abs(amount)), description: t[2].slice(0, 80) });
      continue;
    }
    const closing = CLOSING.exec(line);
    if (closing) {
      // Closing balance, NAV, cost and value may share the line or spill onto the next one or two.
      const block = [line, lines[i + 1] ?? '', lines[i + 2] ?? ''].join(' ');
      cur.units = casNum(closing[1]);
      const nav = NAV.exec(block);
      if (nav) { cur.nav_date = casDate(nav[1]); cur.nav_paise = paise(casNum(nav[2])); }
      const cost = COST.exec(block); if (cost) cur.cost_paise = paise(casNum(cost[1]));
      const val = VALUE.exec(block); if (val) cur.value_paise = paise(casNum(val[1]));
      cur = null;
    }
  }

  for (const s of schemes) {
    const net = s.transactions.reduce((a, t) => a + (t.kind === 'buy' ? t.units : -t.units), 0);
    if (s.transactions.length && Math.abs(net - s.units) > 0.01 && s.units > 0)
      warnings.push(`${s.name}: the statement period starts after the first purchase, so older units use the average cost.`);
  }
  if (!schemes.length) warnings.push('No schemes found. Upload a detailed CAS from CAMS or KFintech (not the summary version).');
  return { period, registrar: regs.size > 1 ? 'MIXED' : ([...regs][0] as 'CAMS' | 'KFINTECH' | undefined) ?? null, schemes, warnings };
}
