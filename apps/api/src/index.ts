import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import type { AppEnv } from './types';
import { requireAuth } from './lib/auth';
import { auth } from './routes/auth';
import { vault } from './routes/vault';
import { alerts, goals, holdings, portfolio, profile, transactions } from './routes/finance';
import { insights } from './insights/routes';
import { thesis } from './thesis/routes';
import { casImport } from './cas/routes';
import { refreshHoldingPrices } from './insights/prices';
import { prewarmResearch } from './thesis/prewarm';
import { conversations } from './routes/conversations';
import { account } from './routes/account';
import { auditRoutes, consents, context, guard } from './routes/misc';
import { agent, agentTools, setApiApp } from './agent/routes';
import { whatsappRoutes } from './whatsapp/routes';
import { brokers } from './brokers/routes';
import { runAlerts } from './alerts/engine';
import { refreshQuotes } from './alerts/prices';
import { admin, connections, waitlistJoin } from './routes/admin';
import { streak } from './routes/streak';
import { nudges, pushDevices } from './nudges/routes';
import { nudgePhase, runNudges } from './nudges/engine';

const app = new Hono<AppEnv>();

app.use('*', (c, next) =>
  cors({ origin: (o) => (c.env.ALLOWED_ORIGINS ?? '').split(',').includes(o) ? o : null, credentials: true })(c, next));

app.get('/', (c) => c.json({ name: 'banana-api', ok: true, emoji: '🍌' }));
app.route('/v1/auth', auth);
app.route('/v1/agent-tools', agentTools); // Ultravox tool calls, authed by a per-call token
app.route('/v1/whatsapp', whatsappRoutes()); // public; Meta-signed
app.route('/v1/waitlist', waitlistJoin);

// Everything below needs a user session or a service token acting for a user.
const v1 = new Hono<AppEnv>();
v1.use('*', requireAuth);
v1.route('/profile', profile);
v1.route('/vault', vault);
v1.route('/holdings', holdings);
v1.route('/portfolio', portfolio);
v1.route('/transactions', transactions);
v1.route('/insights', insights);
v1.route('/thesis', thesis);
v1.route('/import', casImport);
v1.route('/goals', goals);
v1.route('/streak', streak);
v1.route('/alerts', alerts);
v1.route('/conversations', conversations);
v1.route('/consents', consents);
v1.route('/audit', auditRoutes);
v1.route('/guard', guard);
v1.route('/context', context);
v1.route('/account', account);
v1.route('/', agent); // /v1/voice/calls, /v1/chat
v1.route('/brokers', brokers);
v1.route('/connections', connections);
v1.route('/admin', admin);
v1.route('/nudges', nudges);
v1.route('/push', pushDevices);
// Extension point: mount new feature routers here (e.g. /v1/voice for Ultravox tools, /v1/whatsapp).
app.route('/v1', v1);

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  console.error(err);
  return c.json({ error: 'Internal error' }, 500);
});

setApiApp(app);

export default {
  fetch: app.fetch,
  async scheduled(event: ScheduledController, env: AppEnv['Bindings'], ctx: ExecutionContext) {
    // Refresh prices first so market/NAV rules see fresh quotes, then run alerts.
    ctx.waitUntil((async () => {
      console.log('quotes', JSON.stringify(await refreshQuotes(env).catch((e) => ({ error: String(e) }))));
      // Holdings: NAVs (published overnight) on the morning run, stock/ETF prices during market hours.
      const types = event.cron === '30 2 * * *' ? ['mutual_fund', 'equity', 'etf'] : ['equity', 'etf'];
      console.log('holding prices', JSON.stringify(await refreshHoldingPrices(env, { types }).catch((e) => ({ error: String(e) }))));
      console.log('alerts', JSON.stringify(await runAlerts(env)));
      // Proactive nudges (at most one per user per IST day): calendar ones at 8:00, market ones through the session.
      const phase = nudgePhase(event.cron, event.scheduledTime);
      if (phase) console.log('nudges', JSON.stringify(await runNudges(env, new Date(event.scheduledTime), phase).catch((e) => ({ error: String(e) }))));
    })());
    // Morning: warm the thesis engine's research cache (holdings and popular names), so theses start fast all day.
    if (event.cron === '30 2 * * *')
      ctx.waitUntil(prewarmResearch(env).then((r) => console.log('thesis prewarm', JSON.stringify(r)), (e) => console.error('thesis prewarm', e)));
  },
};
export { app };
