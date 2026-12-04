import { describe, expect, it } from 'vitest';
import { harness } from './helpers/app';

describe('CRUD PATCH works on every table', () => {
  const cases: [string, Record<string, unknown>, Record<string, unknown>][] = [
    ['/v1/holdings', { asset_type: 'equity', name: 'Infosys', symbol: 'INFY', quantity: 10, avg_cost_paise: 150000 }, { quantity: 12 }],
    ['/v1/goals', { name: 'Holiday', category: 'travel', target_paise: 20000000 }, { monthly_sip_paise: 500000 }],
    // alerts has no updated_at column: dismissing used to 500.
    ['/v1/alerts', { kind: 'price', title: 'INFY below ₹1,500' }, { status: 'dismissed' }],
  ];
  for (const [path, create, patch] of cases) {
    it(`PATCH ${path}/:id`, async () => {
      const h = harness();
      const { token } = await h.signup();
      const made = await h.call('POST', path, { token, body: create });
      expect(made.status, JSON.stringify(made.json)).toBe(201);
      const r = await h.call('PATCH', `${path}/${made.json.id}`, { token, body: patch });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(r.json).toMatchObject(patch);
    });
  }
});

describe('POST /v1/voice/calls', () => {
  it('accepts a request with no body (the call button posted none and got "Invalid JSON")', async () => {
    const h = harness();
    const { token } = await h.signup();
    const r = await h.call('POST', '/v1/voice/calls', { token });
    // No ULTRAVOX_API_KEY in tests, so it stops at configuration, past body parsing.
    expect(r.json?.error).not.toBe('Invalid JSON');
  });
});

describe('guard message', () => {
  it('names what was refused in plain words', async () => {
    const h = harness();
    const { token } = await h.signup();
    const r = await h.call('POST', '/v1/vault', { token, body: { kind: 'note', label: 'Tax', value: 'My PAN is ABCPE1234F' } });
    expect(r.status).toBe(422);
    expect(r.json.error).toBe('Banana never stores PAN numbers. Please remove it and try again.');
  });
});
