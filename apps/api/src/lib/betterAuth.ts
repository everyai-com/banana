import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { bearer } from 'better-auth/plugins/bearer';
import { phoneNumber } from 'better-auth/plugins/phone-number';
import { D1Dialect } from 'kysely-d1';
import type { Env } from '../types';
import { hashPassword, newId, verifyPassword } from './crypto';

const PREFIX: Record<string, string> = { user: 'usr', users: 'usr', session: 'ses', sessions: 'ses', account: 'acc', accounts: 'acc', verification: 'ver', verifications: 'ver' };
const snake = (s: string) => s.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
const fields = (...names: string[]) => Object.fromEntries(names.map((n) => [n, snake(n)]));

async function auditRow(env: Env, action: string, userId: string, ip: string | null) {
  await env.DB.prepare('INSERT INTO audit_log (id, user_id, actor, action, target_type, target_id, ip) VALUES (?,?,?,?,?,?,?)')
    .bind(newId('aud'), userId, 'user', action, 'user', userId, ip).run();
}

/**
 * Better Auth on D1 (Kysely + kysely-d1), built per request since Worker bindings are per request.
 * Tables: users / sessions / accounts / verifications (migration 0004). Sessions travel as
 * `Authorization: Bearer <token>` (bearer plugin), so the web app and tests need no cookies.
 */
export function createAuth(env: Env, baseURL = 'http://localhost') {
  // One instance per isolate (and origin): building Better Auth is not free, and env is stable per isolate.
  const key = env.DB as object;
  let byOrigin = cache.get(key);
  if (!byOrigin) cache.set(key, (byOrigin = new Map()));
  let a = byOrigin.get(baseURL);
  if (!a) byOrigin.set(baseURL, (a = build(env, baseURL)));
  return a;
}
const cache = new WeakMap<object, Map<string, ReturnType<typeof build>>>();

function build(env: Env, baseURL: string) {
  const phoneOtp = env.FEATURE_PHONE_OTP === 'true';
  return betterAuth({
    appName: 'Banana',
    baseURL: env.BETTER_AUTH_URL ?? baseURL,
    basePath: '/v1/auth',
    secret: env.BETTER_AUTH_SECRET ?? (env.SERVICE_TOKEN ? `dev-only:${env.SERVICE_TOKEN}` : undefined),
    trustedOrigins: (env.ALLOWED_ORIGINS ?? '').split(',').filter(Boolean),
    database: { dialect: new D1Dialect({ database: env.DB }), type: 'sqlite' },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 200,
      // Keep the existing PBKDF2 format: Workers-friendly, and migrated hashes keep working.
      password: { hash: hashPassword, verify: ({ hash, password }) => verifyPassword(password, hash) },
    },
    session: { modelName: 'sessions', expiresIn: 30 * 86400, fields: fields('userId', 'expiresAt', 'ipAddress', 'userAgent', 'createdAt', 'updatedAt') },
    account: { modelName: 'accounts', fields: fields('userId', 'accountId', 'providerId', 'accessToken', 'refreshToken', 'idToken', 'accessTokenExpiresAt', 'refreshTokenExpiresAt', 'createdAt', 'updatedAt') },
    verification: { modelName: 'verifications', fields: fields('expiresAt', 'createdAt', 'updatedAt') },
    user: {
      modelName: 'users',
      fields: fields('emailVerified', 'createdAt', 'updatedAt'),
      additionalFields: {
        role: { type: 'string', defaultValue: 'user', input: false },
        locale: { type: 'string', defaultValue: 'en-IN', input: false },
      },
    },
    advanced: {
      database: {
        generateId: ({ model }) => newId(PREFIX[model] ?? 'id'),
        // The schema is ours (migrations/0004); a runtime check introspects sqlite_master on every new
        // instance, which on D1 cost two extra round-trips (~0.7s) per request.
        validateSchema: false,
        // Session + user in one query instead of two sequential round-trips.
        joins: true,
      },
    },
    databaseHooks: {
      user: {
        create: {
          // Every new user gets a profile row and the terms/privacy consents the signup screen collected.
          after: async (user, ctx) => {
            const ip = ctx?.request?.headers.get('CF-Connecting-IP') ?? null;
            await env.DB.batch([
              env.DB.prepare('INSERT OR IGNORE INTO financial_profiles (user_id) VALUES (?)').bind(user.id),
              ...(['terms', 'privacy'] as const).map((p) =>
                env.DB.prepare('INSERT INTO consents (id, user_id, purpose, granted, ip) VALUES (?,?,?,1,?)').bind(newId('con'), user.id, p, ip)),
            ]);
            await auditRow(env, 'auth.signup', user.id, ip);
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== '/sign-up/email') return;
        const consents = (ctx.body as { consents?: { terms?: unknown; privacy?: unknown } } | undefined)?.consents;
        if (consents?.terms !== true || consents?.privacy !== true) {
          throw new APIError('BAD_REQUEST', { message: 'consents: terms and privacy must be accepted' });
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        const s = ctx.context.newSession;
        if (!s || !ctx.path.startsWith('/sign-in')) return;
        await auditRow(env, 'auth.login', s.user.id, ctx.request?.headers.get('CF-Connecting-IP') ?? null);
      }),
    },
    plugins: [
      bearer(),
      ...(phoneOtp
        ? [phoneNumber({
            schema: { user: { fields: { phoneNumber: 'phone', phoneNumberVerified: 'phone_verified' } } },
            sendOTP: async ({ phoneNumber: to, code }) => {
              const { CloudApiSender } = await import('../whatsapp/client');
              await new CloudApiSender(env).sendText(to, `Your Banana code is ${code}. It expires in 5 minutes.`);
            },
          })]
        : []),
    ],
  });
}

export type Auth = ReturnType<typeof build>;
