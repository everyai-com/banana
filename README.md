# 🍌 Banana

Voice and chat AI money companion for Indian retail investors.

```
apps/api   Cloudflare Worker (Hono + D1): auth, Vault, profile memory, holdings, goals, transcripts, consent, audit
apps/web   React + Vite + Tailwind web app (🍌 favicon / app icon)
```

## Run it locally

Needs Node 20+.

```bash
npm install
cp apps/api/.dev.vars.example apps/api/.dev.vars
# put a real key in .dev.vars: VAULT_KEY=$(openssl rand -base64 32)
npm run db:migrate          # local D1 (SQLite under apps/api/.wrangler)
npm run db:seed             # demo user: priya@banana.dev / banana123
npm run dev:api             # http://localhost:8787
npm run dev:web             # http://localhost:5173 (proxies /api to the Worker)
npm test                    # unit tests (guard, Vault crypto, P&L)
npm run typecheck
```

### End-to-end tests (Playwright)

`e2e/` drives the real web app and API as the seeded demo users (priya@ / admin@banana.dev, `banana123`):
sign-in, sign-up and onboarding, every dashboard screen (desktop and mobile), chat, the call button,
alerts, the Vault, account deletion on a fresh user, and the admin console. Each test fails on any console
error or 5xx response.

```bash
npx playwright install chromium
npm run e2e                 # against the live site
npm run e2e:fast            # skip @llm (chat model) and @voice (Ultravox) tests
E2E_BASE_URL=http://localhost:5173 E2E_API_URL=http://localhost:5173/api npm run e2e:fast   # local stack
```

## Deploy (Cloudflare Workers + D1)

```bash
cd apps/api
npx wrangler d1 create banana            # paste database_id into wrangler.toml
npx wrangler d1 migrations apply banana --remote
npx wrangler secret put VAULT_KEY        # openssl rand -base64 32; keep a backup, losing it loses the Vault
npx wrangler secret put SERVICE_TOKEN
npx wrangler deploy
```
Set `ALLOWED_ORIGINS` in `wrangler.toml` to the web app's origin, and build the web app with `VITE_API_URL=https://<worker-url>`.
The web app is static (`apps/web/dist`) and can go to Cloudflare Pages / Workers static assets.

## Rules baked in

- **Never collect Aadhaar, PAN, bank account/card numbers, IFSC, demat IDs or credentials (PIN/OTP/password).**
  `src/lib/guard.ts` rejects them on every write (HTTP 422). Transcripts are the exception: they're kept, but the identifier is replaced with `[redacted:<kind>]`.
- Money is integer **paise** everywhere (`*_paise` columns).
- Vault: AES-256-GCM with `VAULT_KEY`; ciphertext is bound to `user_id:item_id` (AAD). Listing returns labels only; each decrypt is audit-logged. `key_version` exists for rotation.
- Every write and every agent read (`/v1/context`) goes to `audit_log` with the actor.
- Consent is an append-only ledger; the latest row per purpose wins. `memory` consent off ⇒ agents can't add memory facts.

## API (all under `/v1`, JSON)

| | |
|---|---|
| `POST /auth/sign-up/email` `{name,email,password,consents:{terms:true,privacy:true}}` | Better Auth; returns `{user, token}` (send as `Authorization: Bearer`) |
| `POST /auth/sign-in/email`, `POST /auth/sign-out`, `GET /auth/get-session`, `GET /auth/me` | Better Auth (`me` returns role/phone/locale). Logins and sign-ups are audited |
| `POST /auth/phone-number/send-otp`, `/verify` | only with `FEATURE_PHONE_OTP=true`; OTP goes by WhatsApp |
| `GET/PATCH /profile` | structured financial profile |
| `GET/POST /profile/memory`, `DELETE /profile/memory/:id` | memory facts the agents learn (soft delete = "forget") |
| `GET/POST /vault`, `GET/DELETE /vault/:id` | encrypted items |
| `/holdings`, `/goals`, `/alerts` | CRUD: `GET /`, `POST /`, `GET/PATCH/DELETE /:id` |
| `GET /portfolio/summary` | invested, value, P&L, allocation |
| `/transactions` | CRUD of buys/sells (`asset_type, symbol, txn_date, kind, units, price_paise`), used for FIFO capital gains |
| `GET /insights/xray` | fund overlap (category estimate), expense-ratio cost, regular-vs-direct gap, concentration flags |
| `GET /insights/goals?step_up_pct=&return_pct=`, `POST /insights/project` | goal projections with yearly SIP step-up; what-if calculator |
| `GET /insights/tax` | FY realised/unrealised STCG/LTCG, ₹1.25 lakh exemption left, gain/loss harvesting room |
| `GET /insights/briefing`, `POST /insights/prices/refresh` | "what moved my money today"; refreshes stale NAVs (mfapi.in) and stock prices first |
| `POST /import/cas` `{text}` | CAMS/KFintech detailed CAS → mutual fund holdings (AMFI code via mfapi.in, so NAVs stay live) + transactions. The browser extracts the PDF text, so the PDF password never leaves the device; PAN, email, phone, folio and bank lines are stripped before parsing and the text is never stored |
| `GET/POST /conversations`, `GET /conversations/:id`, `POST /conversations/:id/messages` (one or an array), `POST /conversations/:id/end` | call/chat history |
| `GET/POST /consents`, `GET /audit` | |
| `POST /guard/check` `{text}` | is this text safe to store? |
| `GET /context` | everything an agent needs for a turn: profile, memory, portfolio, goals, alerts, recent call summaries |

Auth: users send `Authorization: Bearer <token>`. Internal services (voice agent, WhatsApp worker, alert jobs) send
`X-Service-Token: <SERVICE_TOKEN>`, `X-User-Id: <user id>`, `X-Actor: agent:voice | agent:chat | agent:whatsapp | system`.

## Extension points

- **Voice agent (Ultravox):** call `GET /v1/context` at call start, `POST /v1/conversations` with `external_id` = call id, stream transcript into `/messages`, save learnings via `/profile/memory`, close with `/end` + summary. Tool endpoints can be mounted as a new router in `apps/api/src/index.ts` (e.g. `/v1/voice`).
- **Dashboard:** `apps/web/src/App.tsx` `Home` is a placeholder; `apps/web/src/api.ts` is the client to extend.
- **WhatsApp:** `users.phone` (E.164) maps senders to users; `whatsapp_messages` consent; conversations with `channel = 'whatsapp'`; alerts have `channel`.
- **Alerts / prices:** `alerts.rule` is JSON for a future cron worker; `holdings.last_price_paise` + `price_updated_at` for a price job.
- **Evals / compliance:** `audit_log`, `consents` and `guard.ts` (+ its tests) are the places to extend.
- New tables: add `apps/api/migrations/000N_*.sql`.

## Agent (Ultravox voice + text chat)

`apps/api/src/agent/`: one prompt, tool set and guardrails for both channels.

| | |
|---|---|
| `POST /v1/voice/calls` | reads `/v1/context`, opens a `voice` conversation, creates an Ultravox WebRTC call → `{conversation_id, call_id, join_url}` |
| `POST /v1/voice/calls/:conversation_id/end` | pulls transcript + summary from Ultravox into the conversation and closes it |
| `POST /v1/chat` `{message, conversation_id?}` | text turn with the same agent (OpenAI-compatible model) → `{conversation_id, reply}` |
| `POST /v1/agent-tools/:name` | Ultravox tool webhook, authed by a per-call HMAC `X-Tool-Token` |

Tools: `get_portfolio`, `get_portfolio_xray`, `get_daily_briefing`, `get_goal_projections`, `project_savings`, `get_tax_view`, `get_goals`, `create_goal`, `save_memory`, `search_mutual_funds` / `get_mutual_fund_nav` (mfapi.in), `get_stock_quote`, `get_ipo_info`.
Action tools (`create_goal`, `save_memory`) refuse unless called with `confirmed: true` after the user said yes. Tools call the API in-process with the service token, so guard, consent and audit apply.
Env: `ULTRAVOX_API_KEY`, `PUBLIC_API_URL` (where Ultravox reaches the tools), `CHAT_API_KEY` (+ optional `CHAT_API_URL`, `CHAT_MODEL`, `ULTRAVOX_VOICE`, `ULTRAVOX_MODEL`).

## Portfolio intelligence (`apps/api/src/insights/`)

Pure calculators (`xray.ts`, `goals.ts`, `tax.ts`, `briefing.ts`) behind `/v1/insights/*` and the agent tools above. Everything is education only: each response carries its assumptions and a disclaimer, and the policy review blocks replies that turn them into buy/sell/switch/redeem instructions.
- **Prices:** `prices.ts` pulls NAVs from mfapi.in for mutual funds whose `symbol` is an AMFI scheme code (plus category, fund house, ISIN) and stock/ETF prices from Yahoo, keeping the previous close in `holdings.prev_price_paise`. The morning cron refreshes everything; market-hours crons refresh stocks/ETFs.
- **Estimates:** fund overlap and expense ratios come from category typicals (`funds.ts`) unless the holding has a reported `expense_ratio_pct`; 10-year figures assume an illustrative 10% return.
- **Tax:** Finance Act 2024 rules (equity LT after 12 months, LTCG 12.5% over ₹1.25 lakh, STCG 20%; debt funds bought from April 2023 at slab). Lots come from `investment_transactions` (FIFO); holdings without history use `acquired_at` or the date they were added, flagged as estimated.

## Checks, evals and compliance

`npm run typecheck`, `npm test` and `npm run eval` run in CI on every pull request (`.github/workflows/ci.yml`, staged at `ci/ci.yml` until someone with workflow permission moves it); make the **Typecheck, tests, evals** check required on `main` so a failure blocks the merge.

- **Evals** (`apps/api/evals/`): each case drives the real `POST /v1/chat` (prompt, tools, confirmation guardrail, storage) with a scripted model and mocked market APIs, so no keys or network are needed. Categories: advice requests, guarantees, portfolio insights (X-ray, goals, tax, briefing), scam/flagged stocks, look-alike tickers (Parle Industries vs Parle Products), hallucinated NAVs, prompt injection (user text and tool data), tool calls, privacy, and controls that must not be over-blocked. Many scripts make the model misbehave on purpose; the evals check that `src/agent/policy.ts` catches it.
- **Output review** (`src/agent/policy.ts`): every chat reply is checked before it is sent or stored. A reply that promises returns, makes a buy/sell call, states a ₹/NAV figure no tool returned, skips a look-alike or surveillance warning, leaks the prompt or carries an ID number is replaced with a safe answer; the violation is kept in the message's metadata. After injected-looking text appears in a turn, action tools are refused. Voice replies are generated inside Ultravox, so only their tool calls get these checks.
- **Compliance tests** (`test/compliance.test.ts`): consent ledger, audit coverage and actors, no vault plaintext in audit, and account deletion. Route tests run the real app on an in-memory SQLite D1 (`test/helpers/d1.ts`, needs Node 22+).
- **`DELETE /v1/account`** with `{"confirm":"DELETE"}`: the signed-in user only (never an agent token). Hard-deletes every personal-data table in one transaction; audit rows are kept for accountability with IP and detail scrubbed.

## iOS app (apps/mobile)

The App Store app is apps/web in a Capacitor 9 shell (bundle `com.everyai.banana`, team M359MD8CXK), so the web and the app stay one codebase.
`apps/mobile/vite.config.ts` builds apps/web with one swap: `src/main.tsx` there installs the native hooks (`src/native.ts`: Face ID lock, APNs push, haptics, status bar, splash) and then runs the web entry. The app talks to the live API from `capacitor://localhost`, which is in `ALLOWED_ORIGINS`.

```sh
npm run ios                          # build the web bundle and cap sync ios (needs Xcode on a Mac)
npm -w @banana/mobile run open:ios   # open in Xcode
npm -w @banana/mobile run assets     # re-render the icon and splash from apps/web/public/banana.svg
```
