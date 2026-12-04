import type { BrokerAdapter, ImportedHolding } from './types';

const toPaise = (s: string) => Math.round(parseFloat(s.replace(/[₹,\s]/g, '')) * 100);

function splitCsvLine(line: string): string[] {
  const out: string[] = []; let cur = ''; let q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === ',' && !q) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function parseCsv(content: string): Record<string, string>[] {
  const lines = content.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const head = splitCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
  return lines.slice(1).map((l) => Object.fromEntries(splitCsvLine(l).map((v, i) => [head[i], v])));
}

/** Broker holdings export: Symbol,Name,Exchange,Quantity,Avg Price,LTP (Type optional: equity|etf). */
export const mockCsvBroker: BrokerAdapter = {
  provider: 'mock_csv',
  importHoldings(content) {
    return parseCsv(content).flatMap((r): ImportedHolding[] => {
      const quantity = parseFloat(r.quantity ?? r.qty ?? '');
      const avg = toPaise(r.avgprice ?? r.averageprice ?? r.avgcost ?? '');
      if (!r.symbol || !Number.isFinite(quantity) || !Number.isFinite(avg)) return [];
      const ltp = toPaise(r.ltp ?? '');
      const ex = (r.exchange ?? 'NSE').toUpperCase();
      return [{
        asset_type: r.type?.toLowerCase() === 'etf' ? 'etf' : 'equity',
        symbol: r.symbol.toUpperCase(), name: r.name || r.symbol,
        exchange: ex === 'BSE' ? 'BSE' : 'NSE', quantity, avg_cost_paise: avg,
        ...(Number.isFinite(ltp) ? { last_price_paise: ltp } : {}),
      }];
    });
  },
};

/** Simplified CAS (consolidated account statement) export: Scheme Code,Scheme Name,Units,Cost Value,NAV. */
export const mockCasBroker: BrokerAdapter = {
  provider: 'mock_cas',
  importHoldings(content) {
    return parseCsv(content).flatMap((r): ImportedHolding[] => {
      const units = parseFloat(r.units ?? '');
      const cost = toPaise(r.costvalue ?? r.invested ?? '');
      if (!r.schemecode || !Number.isFinite(units) || units <= 0 || !Number.isFinite(cost)) return [];
      const nav = toPaise(r.nav ?? '');
      return [{
        asset_type: 'mutual_fund', symbol: r.schemecode, name: r.schemename || r.schemecode,
        quantity: units, avg_cost_paise: Math.round(cost / units),
        ...(Number.isFinite(nav) ? { last_price_paise: nav } : {}),
      }];
    });
  },
};

export const ADAPTERS: Record<string, BrokerAdapter> = { mock_csv: mockCsvBroker, mock_cas: mockCasBroker };
