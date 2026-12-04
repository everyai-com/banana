import { describe, expect, it } from 'vitest';
import { runTool } from '../src/agent/tools';
import { signToolToken, verifyToolToken } from '../src/agent/routes';
import { review } from '../src/agent/policy';

describe('agent tools', () => {
  it('refuses actions without confirmation', async () => {
    let called = false;
    const r = await runTool('save_memory', { fact: 'Likes index funds' }, async () => { called = true; return {}; }, 'chat');
    expect(r).toMatchObject({ needs_confirmation: true });
    expect(called).toBe(false);
  });
  it('runs confirmed actions with the channel as source', async () => {
    let sent: any;
    await runTool('save_memory', { fact: 'Likes index funds', confirmed: true }, async (_p, i) => { sent = i?.json; return {}; }, 'voice');
    expect(sent).toMatchObject({ fact: 'Likes index funds', source: 'voice' });
  });
  it('signs and verifies tool tokens', async () => {
    const t = await signToolToken('s3cret', 'usr_1', 'cnv_1');
    expect(await verifyToolToken('s3cret', t)).toEqual({ userId: 'usr_1', convId: 'cnv_1' });
    expect(await verifyToolToken('other', t)).toBeNull();
    expect(await verifyToolToken('s3cret', t.replace('usr_1', 'usr_2'))).toBeNull();
  });
  it('does not count digits inside ids as sourced figures', () => {
    const sources = [JSON.stringify({ id: 'hld_3fa60b9c1d2e4f5a6b7c8d9e0f1a2b3c', isin: 'INF846K01DP8' })];
    expect(review({ reply: 'NAV is around Rs 60.', userText: 'NAV?', sources, toolCalls: [] })).toEqual(['unsourced_figure']);
    expect(review({ reply: 'NAV is ₹60.', userText: 'NAV?', sources: [{ nav: 60 }], toolCalls: [] })).toEqual([]);
  });
});
