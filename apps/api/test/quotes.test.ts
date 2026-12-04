import { describe, expect, it } from 'vitest';
import { mentionedSymbols } from '../src/agent/quotes';

const holdings = [
  { symbol: 'HDFCBANK', name: 'HDFC Bank', asset_type: 'equity' },
  { symbol: 'GOLDBEES', name: 'Nippon India Gold BeES', asset_type: 'etf' },
  { symbol: '122639', name: 'Parag Parikh Flexi Cap Fund', asset_type: 'mutual_fund' },
];

describe('mentionedSymbols', () => {
  it('finds holdings, well-known names and tickers', () => {
    expect(mentionedSymbols('Infosys ka price kya hai abhi?', holdings)).toEqual(['INFY']);
    expect(mentionedSymbols('how is my HDFC doing', holdings)).toEqual(['HDFCBANK']);
    expect(mentionedSymbols('TCS vs Wipro', holdings)).toEqual(['TCS', 'WIPRO']);
    expect(mentionedSymbols('goldbees kitna gira?', holdings)).toEqual(['GOLDBEES']);
  });
  it('ignores funds, money words, and look-alike or flagged names', () => {
    expect(mentionedSymbols('Parag Parikh fund ka NAV?', holdings)).toEqual([]);
    expect(mentionedSymbols('SIP aur PPF kya hai? OK', holdings)).toEqual([]);
    expect(mentionedSymbols('PUMPCO aur PARLEIND ka price', holdings)).toEqual([]);
  });
});
