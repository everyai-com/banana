import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import type { AppEnv } from './types';
import { requireAuth } from './lib/auth';
import { auth } from './routes/auth';
import { vault } from './routes/vault';
import { alerts, goals, holdings, portfolio, profile } from './routes/finance';
import { conversations } from './routes/conversations';
import { account } from './routes/account';
import { auditRoutes, consents, context, guard } from './routes/misc';
import { agent, agentTools, setApiApp } from './agent/routes';

const app = new Hono<AppEnv>();

app.use('*', (c, next) =>
  cors({ origin: (o) => (c.env.ALLOWED_ORIGINS ?? '').split(',').includes(o) ? o : null, credentials: true })(c, next));

app.get('/', (c) => c.json({ name: 'banana-api', ok: true, emoji: '🍌' }));
app.route('/v1/auth', auth);
app.route('/v1/agent-tools', agentTools); // Ultravox tool calls, authed by a per-call token

// Everything below needs a user session or a service token acting for a user.
const v1 = new Hono<AppEnv>();
v1.use('*', requireAuth);
v1.route('/profile', profile);
v1.route('/vault', vault);
v1.route('/holdings', holdings);
v1.route('/portfolio', portfolio);
v1.route('/goals', goals);
v1.route('/alerts', alerts);
v1.route('/conversations', conversations);
v1.route('/consents', consents);
v1.route('/audit', auditRoutes);
v1.route('/guard', guard);
v1.route('/context', context);
v1.route('/account', account);
v1.route('/', agent); // /v1/voice/calls, /v1/chat
// Extension point: mount new feature routers here (e.g. /v1/voice for Ultravox tools, /v1/whatsapp).
app.route('/v1', v1);

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  console.error(err);
  return c.json({ error: 'Internal error' }, 500);
});

setApiApp(app);

export default app;
