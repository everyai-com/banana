// DEV ONLY sample data for designing the Thesis screen before the engine is deployed.
// Loaded only when import.meta.env.DEV and localStorage 'banana.fixture' is '1'; never shipped in production builds.
import type { PortfolioThesis, Thesis, ThesisListItem } from './thesis';

const src = (name: string) => ({ name, url: 'https://www.nseindia.com/get-quotes/equity?symbol=HDFCBANK' });
export const THESIS: Thesis = {
  id: 'ths_sample_hdfcbank', kind: 'stock',
  instrument: { name: 'HDFC Bank', symbol: 'HDFCBANK', exchange: 'NSE', sector: 'Private bank' },
  title: 'HDFC Bank', summary: "India's largest private bank, still digesting its 2023 merger with HDFC Ltd. Deposits and asset quality look strong; margins are under pressure.", spoken_summary: 'Sample.',
  fundamentals: [
    { label: 'Financials', points: [{ text: 'Net profit grew 18% last year', facts: ['F9'] }, { text: 'Deposits grew 16% a year', facts: ['F3'] }] },
    { label: 'Valuation', points: [{ text: 'Trades at 2.4x book value, near its 5-year low', facts: ['F5'] }] },
    { label: 'Quality', points: [{ text: 'Gross NPA at 1.3%', facts: ['F2'] }] },
  ],
  bull_case: [{ text: 'Gross NPA at 1.3%, among the cleanest books in Indian banking', facts: ['F2'] }, { text: 'Deposits growing 16% a year', facts: ['F3'] }, { text: 'Valuation near a 5-year low at 2.4x book', facts: ['F5'] }],
  bear_case: [{ text: 'Net interest margin slipped to 3.4%', facts: ['F4'] }, { text: 'Loan-to-deposit ratio still high after the merger', facts: ['F6'] }, { text: 'Share price roughly flat for 3 years', facts: ['F8'] }],
  risks: [{ text: 'A rate cut cycle could squeeze margins further', facts: ['F4'] }],
  red_flags: [{ code: 'concentration', severity: 'medium', text: 'Concentration: this one stock is 18% of your money.', facts: ['F7'] }],
  catalysts: [{ text: 'Quarterly results in January', facts: [] }, { text: 'Loan-to-deposit ratio heading back under 90%', facts: ['F6'] }],
  scenarios: { basis: 'Range of 1-year returns over the last 5 years', horizon: '1y', items: [{ label: 'Weak year', return_pct: -18 }, { label: 'Typical year', return_pct: 11 }, { label: 'Strong year', return_pct: 34 }], note: 'History is a range, not a promise.' },
  fit: { holds_already: true, weight_pct: 18.2, risk_profile: 'moderate', points: [{ text: "Already your biggest holding, so adding more raises concentration", facts: ['F7'] }, { text: 'Two of your funds also hold it, so your real exposure is higher', facts: ['F10'] }], holdings_affected: ['Parag Parikh Flexi Cap', 'UTI Nifty 50 Index'] },
  facts: [
    { id: 'F2', label: 'Gross NPA', display: '1.3%', value: 1.3, source: src('HDFC Bank Q2 FY27 results'), as_of: '2026-10-18' },
    { id: 'F3', label: 'Deposit growth (3y CAGR)', display: '16%', value: 16, source: src('HDFC Bank annual report'), as_of: '2026-03-31' },
    { id: 'F4', label: 'Net interest margin', display: '3.4%', value: 3.4, source: src('HDFC Bank Q2 FY27 results'), as_of: '2026-10-18' },
    { id: 'F5', label: 'Price to book', display: '2.4x', value: 2.4, source: src('NSE'), as_of: '2026-12-04' },
    { id: 'F6', label: 'Loan-to-deposit ratio', display: '98%', value: 98, source: src('HDFC Bank Q2 FY27 results'), as_of: '2026-10-18' },
    { id: 'F7', label: 'Your weight', display: '18.2%', value: 18.2, source: { name: 'Your Banana portfolio', url: '#/overview' }, as_of: '2026-12-04' },
    { id: 'F8', label: '3-year price return', display: '+2%', value: 2, source: src('NSE'), as_of: '2026-12-04' },
    { id: 'F9', label: 'Net profit growth', display: '18%', value: 18, source: src('HDFC Bank annual report'), as_of: '2026-03-31' },
    { id: 'F10', label: 'Held by your funds', display: '2 funds', value: 2, source: { name: 'Fund factsheets', url: '#/overview' }, as_of: '2026-11-30' },
  ],
  verification: { checked: 9, removed: 0, model: null, llm: false }, price_data_as_of: '2026-11-04', stage: 'final',
  disclaimer: 'SAMPLE DATA for design only.', legal_note: 'Research and education, not investment advice.', created_at: '2026-12-04', updated_at: '2026-12-04', cached: true,
};
export const LIST: ThesisListItem[] = [
  { id: THESIS.id, kind: 'stock', instrument: THESIS.instrument, title: THESIS.title, summary: THESIS.summary, updated_at: '2026-12-04', red_flags: 1, holds_already: true },
  { id: 'ths_sample_ppfas', kind: 'fund', instrument: { name: 'Parag Parikh Flexi Cap', symbol: null, category: 'Flexi cap' }, title: 'Parag Parikh Flexi Cap', summary: 'A value-leaning flexi cap with a slice of US tech. Low churn, direct plan costs 0.6%.', updated_at: '2026-12-02', red_flags: 0, holds_already: true },
];
export const PORTFOLIO: PortfolioThesis = {
  holdings: [
    { holding_id: 'h1', name: 'HDFC Bank', symbol: 'HDFCBANK', asset_type: 'equity', weight_pct: 18.2, reason: "India's banking leader, holding for 10 years", written_at: '2026-06-01', review_every_days: 90, next_review_at: '2026-12-01', review_due: true, drift: { status: 'review_due', signals: [{ text: 'Margins fell two quarters in a row', facts: [] }] } },
    { holding_id: 'h2', name: 'Infosys', symbol: 'INFY', asset_type: 'equity', weight_pct: 6.1, reason: null, written_at: null, review_every_days: 90, next_review_at: null, review_due: false, drift: { status: 'no_thesis', signals: [] } },
  ],
  summary: { with_thesis: 1, drifting: 0, review_due: 1, total: 2 }, facts: [], disclaimer: 'Sample.',
};
