import { describe, expect, it } from 'vitest';
import { findForbidden, redact } from '../src/lib/guard';

describe('guard', () => {
  it('catches Indian identifiers and credentials', () => {
    expect(findForbidden('my aadhaar is 2345 6789 0123')).toContain('aadhaar');
    expect(findForbidden('PAN ABCPE1234F')).toContain('pan');
    expect(findForbidden('card 4111 1111 1111 1111')).toContain('card_number');
    expect(findForbidden('IFSC HDFC0001234')).toContain('ifsc');
    expect(findForbidden('account no 123456789012')).toContain('bank_account');
    expect(findForbidden('my mpin is 4455')).toContain('credential');
    expect(findForbidden('demat IN30012345678901')).toContain('demat_id');
  });
  it('lets normal money talk through', () => {
    for (const t of ['I invest ₹15000 a month in Nifty 50', 'Buy 20 RELIANCE at 2450', 'Goal: 25,00,000 by 2031', 'Scheme code 120503'])
      expect(findForbidden(t)).toEqual([]);
  });
  it('redacts', () => {
    expect(redact('PAN is ABCPE1234F ok')).toBe('PAN is [redacted:pan] ok');
  });
});
