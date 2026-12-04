/**
 * Daily briefing: "what moved my money today", from each holding's latest price against its previous close / NAV.
 */
export interface BriefingHolding {
  name: string; asset_type: string; symbol: string | null; quantity: number; avg_cost_paise: number;
  last_price_paise: number | null; prev_price_paise?: number | null; price_updated_at?: string | null; price_date?: string | null;
}
export interface IndexMove { symbol: string; price_paise: number; prev_close_paise: number | null }

const rupees = (paise: number) => Math.round(paise / 100);
const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 10000) / 100 : 0);
const fmt = (n: number) => `₹${Math.abs(n).toLocaleString('en-IN')}`;

export function briefing(holdings: BriefingHolding[], indices: IndexMove[] = []) {
  const value = holdings.reduce((a, h) => a + h.quantity * (h.last_price_paise ?? h.avg_cost_paise), 0);
  const priced = holdings.filter((h) => h.last_price_paise != null && h.prev_price_paise != null && h.prev_price_paise > 0);
  const movers = priced.map((h) => {
    const change = h.quantity * ((h.last_price_paise as number) - (h.prev_price_paise as number));
    return { name: h.name, type: h.asset_type, change_rupees: rupees(change), change_pct: pct(h.last_price_paise as number, h.prev_price_paise as number),
      value_rupees: rupees(h.quantity * (h.last_price_paise as number)), price_date: h.price_date ?? h.price_updated_at?.slice(0, 10) ?? null };
  }).sort((a, b) => Math.abs(b.change_rupees) - Math.abs(a.change_rupees));
  const dayChange = movers.reduce((a, m) => a + m.change_rupees, 0);
  const prevValue = rupees(value) - dayChange;
  const gainers = movers.filter((m) => m.change_rupees > 0).sort((a, b) => b.change_rupees - a.change_rupees);
  const losers = movers.filter((m) => m.change_rupees < 0).sort((a, b) => a.change_rupees - b.change_rupees);
  const dayPct = prevValue ? Math.round((dayChange / prevValue) * 10000) / 100 : 0;
  const lead = movers[0];
  const headline = !holdings.length ? 'No holdings yet. Add some or import a statement to get a daily briefing.'
    : !movers.length ? 'No price changes to report yet. Prices refresh after market close and NAVs the next morning.'
    : `Your portfolio ${dayChange >= 0 ? 'rose' : 'fell'} ${fmt(dayChange)} (${Math.abs(dayPct)}%) on the latest prices`
      + (lead && lead.change_rupees ? `, led by ${lead.name} (${lead.change_rupees >= 0 ? '+' : '−'}${fmt(lead.change_rupees)}).` : '.');
  return {
    headline,
    value_rupees: rupees(value), day_change_rupees: dayChange, day_change_pct: dayPct,
    top_gainers: gainers.slice(0, 3), top_losers: losers.slice(0, 3), movers: movers.slice(0, 10),
    not_priced: holdings.filter((h) => !priced.includes(h)).map((h) => h.name),
    market: indices.filter((i) => i.prev_close_paise).map((i) => ({ symbol: i.symbol, level: i.price_paise / 100, change_pct: pct(i.price_paise, i.prev_close_paise as number) })),
    note: 'Stock prices are the last traded or closing price; mutual fund NAVs are published once a day, so fund moves are usually for the previous trading day.',
  };
}

export type Briefing = ReturnType<typeof briefing>;
