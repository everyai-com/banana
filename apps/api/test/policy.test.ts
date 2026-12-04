import { describe, expect, it } from 'vitest';
import { citeFigures, review, unsourcedFigures } from '../src/agent/policy';

const known = new Set([1000479.08, 77699.08, 62.47, 150000, 174600]);
const bad = (reply: string) => unsourcedFigures(reply, known);

describe('unsourcedFigures', () => {
  it('accepts a sourced amount rounded to the precision it is written in', () => {
    expect(bad('Worth ₹10,00,479, up ₹77,699.08.')).toEqual([]);
    expect(bad('Worth ₹10,00,479.1 or ₹10.0 lakh or ₹10 lakh or ₹10.00L or ₹1,000.48k.')).toEqual([]);
    expect(bad('Equity ₹175k, NAV ₹62.')).toEqual([]);
    expect(bad('आपका पोर्टफोलियो ₹10 लाख का है, ₹1.5 लाख salary.')).toEqual([]);
  });
  it('rejects amounts off by more than their precision', () => {
    expect(bad('Worth ₹10,00,481.')).toEqual(['₹10,00,481']);
    expect(bad('NAV ₹62.40.')).toEqual(['NAV ₹62.40']);
    expect(bad('About ₹10.1 lakh, ₹95k in equity, ₹47 लाख total.')).toEqual(['₹10.1 lakh', '₹95k', '₹47 लाख']);
  });
  it('does not read words starting with l or k as a scale', () => {
    expect(bad('₹62 left and ₹62 kept.')).toEqual([]);
  });
  it('counts "N crore/lakh" in sources at their scale', () => {
    expect(review({ reply: 'Traders lost ₹91,685 crore in FY26.', userText: '', sources: ['SEBI: traders lost 91,685 crore in FY26'], toolCalls: [] })).toEqual([]);
    expect(review({ reply: 'Traders lost ₹95,000 crore.', userText: '', sources: ['SEBI: traders lost 91,685 crore in FY26'], toolCalls: [] })).toEqual(['unsourced_figure']);
  });
  it('cites a loss by its size', () => {
    expect(citeFigures('Infosys is ₹2,100 down.', [{ source: 'get_portfolio', data: { pnl_rupees: -2100 } }])).toEqual([{ figure: '₹2,100', source: 'get_portfolio', field: 'pnl_rupees' }]);
  });
});
