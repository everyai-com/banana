import { afterEach, describe, expect, it, vi } from 'vitest';
import { metricsReport } from '../src/routes/admin';
import { installMocks, say } from '../evals/mock';
import { harness } from './helpers/app';

afterEach(() => vi.unstubAllGlobals());

const row = (o: Partial<Parameters<typeof metricsReport>[0][number]>) => ({
  channel: 'chat', model: 'claude-haiku-5-5', first_shown_ms: 800, first_token_ms: 500, total_ms: 1500, model_calls: 1, tool_calls: 0,
  input_tokens: 100, output_tokens: 50, cache_read_tokens: 9000, cost_usd: 0.001, violations: null, repaired: 0, created_at: '2026-12-04 10:00:00', ...o,
});

describe('turn metrics', () => {
  it('reports p50/p95 latency and cost per channel', () => {
    const rows = [
      ...[600, 700, 800, 900, 4000].map((ms) => row({ first_shown_ms: ms })),
      row({ channel: 'voice', first_shown_ms: null, total_ms: 46_000, cost_usd: 0.038, model: 'ultravox-v0.7' }),
      row({ violations: 'unsourced_figure', created_at: '2026-12-05 09:00:00' }),
    ];
    const r = metricsReport(rows, 7);
    const chat = r.by_channel.find((c) => c.channel === 'chat')!;
    expect(chat.turns).toBe(6);
    expect(chat.first_shown_ms).toEqual({ p50: 800, p95: 4000 });
    expect(chat.fallbacks).toBe(1);
    expect(r.by_channel.find((c) => c.channel === 'voice')!.cost_usd).toBe(0.038);
    expect(r.all.cost_usd).toBe(0.044);
    expect(r.daily.map((d) => d.day)).toEqual(['2026-12-04', '2026-12-05']);
  });

  it('records a row for every chat turn', async () => {
    const h = harness();
    const { token, userId } = await h.signup();
    installMocks({ steps: [say('Hi! Ask me anything about your money.')] });
    const r = await h.call('POST', '/v1/chat', { token, body: { message: 'hi' } });
    expect(r.status).toBe(200);
    expect(r.json.metrics).toMatchObject({ model: 'claude-haiku-5-5', model_calls: 1 });
    const rows = h.rows('SELECT * FROM turn_metrics WHERE user_id = ?', userId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ channel: 'chat', conversation_id: r.json.conversation_id, input_tokens: 1200, output_tokens: 80 });
    expect(rows[0].cost_usd).toBeGreaterThan(0);
  });
});
