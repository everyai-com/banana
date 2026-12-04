/**
 * /v1/thesis: investment theses for stocks, funds and IPOs, and the portfolio-level "why I hold this".
 * Research and education only (see THESIS_DISCLAIMER and LEGAL_NOTE in ./engine.ts).
 *
 *   GET    /v1/thesis                         the user's theses, newest first
 *   POST   /v1/thesis {query, kind?, refresh?, fast?}   build one and wait for the final, verified version
 *   POST   /v1/thesis/stream {query, kind?, refresh?}   the same as server-sent events: status, draft, summary…, thesis
 *   GET    /v1/thesis/portfolio               every holding: its reason, drift and review date
 *   PUT    /v1/thesis/holdings/:id {reason, review_every_days?}
 *   POST   /v1/thesis/holdings/:id/reviewed
 *   DELETE /v1/thesis/holdings/:id
 *   GET    /v1/thesis/:id
 */
import { Hono, type Context } from 'hono';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { audit } from '../lib/audit';
import { body, fail } from '../lib/http';
import { buildThesis, getThesis, listTheses, NotFound, type ThesisEvent } from './engine';
import { thesisEnabled } from './flag';
import { deleteHoldingThesis, markReviewed, portfolioThesis, writeHoldingThesis } from './portfolio';

const ask = z.object({
  query: z.string().trim().min(1).max(120),
  kind: z.enum(['stock', 'fund', 'ipo']).optional(),
  refresh: z.boolean().optional(),
  fast: z.boolean().optional(),
  /** Return the best verified version so far after this long; the rest finishes in the background (agent tools). */
  deadline_ms: z.number().int().min(1000).max(60000).optional(),
});

const waitUntilOf = (c: Context<AppEnv>) => {
  try { const ctx = c.executionCtx; return (p: Promise<unknown>) => ctx.waitUntil(p); } catch { return undefined; }
};
const auditAgent = (c: Context<AppEnv>, what: string, detail: Record<string, unknown> = {}) =>
  (c.get('auth').actor === 'user' ? Promise.resolve() : audit(c, 'thesis.read', undefined, { view: what, ...detail }));

const notFound = (e: unknown) => {
  if (e instanceof NotFound) throw fail(404, e.message);
  throw e;
};

export const thesis = new Hono<AppEnv>()
  // Hidden (404, which the screens read as "nothing yet") unless FEATURE_THESIS lets this user in.
  .use('*', async (c, next) => {
    if (!(await thesisEnabled(c.env, c.get('auth').userId))) throw fail(404, 'Not found');
    await next();
  })
  .get('/', async (c) => c.json({ items: await listTheses(c.env, c.get('auth').userId) }))
  .post('/', async (c) => {
    const b = await body(c, ask);
    const t = await buildThesis(c.env, { userId: c.get('auth').userId, query: b.query, kind: b.kind, refresh: b.refresh, skipCritique: b.fast, deadlineMs: b.deadline_ms, waitUntil: waitUntilOf(c) }).catch(notFound);
    await auditAgent(c, 'thesis', { query: b.query, id: t.id });
    return c.json(t);
  })
  .post('/stream', async (c) => {
    const b = await body(c, ask);
    const userId = c.get('auth').userId;
    await auditAgent(c, 'thesis.stream', { query: b.query });
    return streamSSE(c, async (s) => {
      const queue: ThesisEvent[] = [];
      let wake: (() => void) | null = null;
      let done = false;
      const emit = (e: ThesisEvent) => { queue.push(e); wake?.(); };
      const run = buildThesis(c.env, { userId, query: b.query, kind: b.kind, refresh: b.refresh, emit, waitUntil: waitUntilOf(c) })
        .catch((e) => { s.writeSSE({ event: 'error', data: JSON.stringify({ error: e instanceof NotFound ? e.message : "Couldn't build that thesis just now." }) }); if (!(e instanceof NotFound)) console.error('thesis stream', e); })
        .finally(() => { done = true; wake?.(); });
      while (!done || queue.length) {
        if (!queue.length) await new Promise<void>((r) => { wake = r; });
        wake = null;
        for (const e of queue.splice(0)) await s.writeSSE({ event: e.type, data: JSON.stringify(e) });
      }
      await run;
    });
  })
  .get('/portfolio', async (c) => {
    const out = await portfolioThesis(c.env, c.get('auth').userId);
    await auditAgent(c, 'portfolio');
    return c.json(out);
  })
  .put('/holdings/:id', async (c) => {
    const b = await body(c, z.object({ reason: z.string().trim().min(3).max(1000), review_every_days: z.number().int().min(7).max(730).optional() }));
    const h = await writeHoldingThesis(c.env, c.get('auth').userId, c.req.param('id'), b.reason, b.review_every_days);
    if (!h) throw fail(404, 'Not found');
    await audit(c, 'holding_thesis.write', { type: 'holding', id: c.req.param('id') });
    return c.json(h);
  })
  .post('/holdings/:id/reviewed', async (c) => {
    const h = await markReviewed(c.env, c.get('auth').userId, c.req.param('id'));
    if (!h) throw fail(404, 'No reason saved for this holding yet');
    await audit(c, 'holding_thesis.reviewed', { type: 'holding', id: c.req.param('id') });
    return c.json(h);
  })
  .delete('/holdings/:id', async (c) => {
    const n = await deleteHoldingThesis(c.env, c.get('auth').userId, c.req.param('id'));
    if (!n) throw fail(404, 'Not found');
    await audit(c, 'holding_thesis.delete', { type: 'holding', id: c.req.param('id') });
    return c.json({ ok: true });
  })
  .get('/:id', async (c) => {
    const t = await getThesis(c.env, c.get('auth').userId, c.req.param('id'));
    if (!t) throw fail(404, 'Not found');
    return c.json(t);
  });
