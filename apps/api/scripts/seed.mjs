// Prints seed SQL for a demo user. Usage: npm run db:seed (local D1).
// Passwords live in Better Auth's accounts table (provider 'credential').
// Demo login: priya@banana.dev / banana123 (fictional person, no real personal data).
import { webcrypto as crypto } from 'node:crypto';

const b64 = (b) => Buffer.from(b).toString('base64');
async function hash(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
  return `pbkdf2$100000$${b64(salt)}$${b64(bits)}`;
}
const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const ins = (t, row) => `INSERT INTO ${t} (${Object.keys(row).join(',')}) VALUES (${Object.values(row).map(q).join(',')});`;
const R = (rupees) => Math.round(rupees * 100);
const U = 'usr_demo_priya';

// Re-runnable: removing the demo user cascades to all their rows.
const out = ['PRAGMA foreign_keys = ON;', `DELETE FROM users WHERE id = '${U}';`, `DELETE FROM audit_log WHERE user_id = '${U}';`];
out.push(ins('users', { id: U, email: 'priya@banana.dev', phone: '+919800000001', name: 'Priya Sharma', email_verified: 1 }));
out.push(ins('accounts', { id: `acc_${U}`, user_id: U, account_id: U, provider_id: 'credential', password: await hash('banana123') }));
out.push(ins('financial_profiles', { user_id: U, age: 29, city: 'Bengaluru', occupation: 'Software engineer',
  monthly_income_paise: R(150000), monthly_expense_paise: R(70000), dependents: 1, risk_profile: 'moderate',
  investment_horizon: 'long', tax_regime: 'new', experience: 'intermediate' }));
[
  ['preference', 'Prefers explanations in Hinglish, short and simple'],
  ['goal', 'Wants to buy a flat in Bengaluru in about 5 years'],
  ['life_event', 'Supports her mother financially'],
  ['risk', 'Got nervous and sold during the 2022 dip; reassure during drawdowns'],
].forEach(([category, fact], i) => out.push(ins('memory_facts', { id: `mem_demo_${i}`, user_id: U, category, fact, source: 'voice' })));
[
  ['equity', 'RELIANCE', 'Reliance Industries', 'NSE', 40, 1225, 1445], // post 1:1 bonus (Oct 2024)
  ['equity', 'HDFCBANK', 'HDFC Bank', 'NSE', 80, 760, 867.5], // post 1:1 bonus (Aug 2025)
  ['equity', 'INFY', 'Infosys', 'NSE', 30, 1650, 1580],
  ['mutual_fund', '122639', 'Parag Parikh Flexi Cap Fund - Direct Growth', null, 812.4, 62.5, 84.2],
  ['mutual_fund', '120716', 'UTI Nifty 50 Index Fund - Direct Growth', null, 1050, 140.1, 165.7],
  ['etf', 'GOLDBEES', 'Nippon India Gold BeES', 'NSE', 300, 52, 64.3],
  ['fd', null, 'SBI Fixed Deposit 7.1%', null, 1, 200000, 214200],
  ['ppf', null, 'PPF account', null, 1, 350000, 350000],
].forEach(([asset_type, symbol, name, exchange, quantity, cost, price], i) => out.push(ins('holdings', {
  id: `hld_demo_${i}`, user_id: U, asset_type, symbol, name, exchange, quantity, avg_cost_paise: R(cost), last_price_paise: R(price), price_updated_at: '2026-12-04 10:00:00' })));
[
  ['Emergency fund', 'emergency', 450000, 300000, 15000, '2027-06-30', 1],
  ['Flat down payment', 'house', 2500000, 600000, 30000, '2031-12-31', 1],
  ['Retirement', 'retirement', 30000000, 1200000, 20000, '2057-04-01', 2],
  ['Japan trip', 'travel', 300000, 80000, 10000, '2027-10-01', 3],
].forEach(([name, category, t, c, sip, date, priority], i) => out.push(ins('goals', {
  id: `gol_demo_${i}`, user_id: U, name, category, target_paise: R(t), current_paise: R(c), monthly_sip_paise: R(sip), target_date: date, priority })));
out.push(ins('alerts', { id: 'alr_demo_0', user_id: U, kind: 'price', title: 'INFY below ₹1,500', rule: JSON.stringify({ symbol: 'INFY', op: '<', price_paise: R(1500) }), channel: 'whatsapp' }));
out.push(ins('alerts', { id: 'alr_demo_1', user_id: U, kind: 'sip_reminder', title: 'SIP due on the 5th', rule: JSON.stringify({ day_of_month: 5 }) }));
out.push(ins('conversations', { id: 'cnv_demo_0', user_id: U, channel: 'voice', external_id: 'demo-call-1', status: 'ended',
  summary: 'Asked whether to stop SIPs after market fall; agreed to continue and review in 3 months.', started_at: '2026-12-01 19:30:00', ended_at: '2026-12-01 19:36:10', duration_sec: 370 }));
[
  ['user', 'Market gir gaya hai, kya main SIP band kar doon?'],
  ['assistant', 'Samajh sakti hoon ki girawat dekh ke tension hoti hai. Aapka flat goal 5 saal door hai, toh SIP chalu rakhna usually behtar hota hai: gire hue bhaav par zyada units milte hain.'],
  ['user', 'Theek hai, 3 mahine baad phir dekhte hain.'],
].forEach(([role, content], i) => out.push(ins('messages', { id: `msg_demo_${i}`, conversation_id: 'cnv_demo_0', role, content, created_at: `2026-12-01 19:3${i}:00` })));
['terms', 'privacy', 'call_recording', 'memory', 'whatsapp_messages'].forEach((purpose, i) =>
  out.push(ins('consents', { id: `con_demo_${i}`, user_id: U, purpose, granted: 1 })));
out.push(ins('audit_log', { id: 'aud_demo_0', user_id: U, actor: 'system', action: 'seed.load' }));
// Dashboard demo data: connected apps, more calls, an admin, and a waitlist.
[['whatsapp', '+91 98•• ••0001', '2026-12-04 09:10:00'], ['google_calendar', 'priya@…', '2026-12-03 18:00:00'], ['cams', 'CAS statement', '2026-11-30 08:00:00']]
  .forEach(([provider, detail, sync], i) => out.push(ins('connected_apps', { id: `app_demo_${i}`, user_id: U, provider, detail, last_sync_at: sync })));
[
  ['whatsapp', 'Set a WhatsApp alert for INFY below ₹1,500.', '2026-11-28 08:12:00', 95],
  ['voice', 'Reviewed emergency fund progress; increased SIP to ₹15,000.', '2026-11-20 20:05:00', 512],
  ['chat', 'Asked how new tax regime affects ELSS; explained 80C does not apply.', '2026-11-12 13:40:00', 240],
].forEach(([channel, summary, at, dur], i) => out.push(ins('conversations', { id: `cnv_demo_${i + 1}`, user_id: U, channel, status: 'ended', summary, started_at: at, duration_sec: dur })));
// The seeded chat (cnv_demo_3) carries the turns its summary describes, so the thread isn't empty in the app.
[
  ['user', 'New tax regime mein hoon. Kya ELSS se ab bhi tax bachega?'],
  ['assistant', "Seedha jawab: nahi. ELSS ka tax benefit Section 80C se aata hai, aur new regime mein 80C deduction milta hi nahi. Your profile says you're on the new regime, so putting money in ELSS won't lower this year's tax."],
  ['user', 'Toh ELSS mere liye bekaar hai?'],
  ['assistant', "Bekaar nahi, bas tax-saver nahi raha. It's still an equity mutual fund, just with a 3-year lock-in.\n\nSo without the 80C angle:\n- Compare it with any other equity fund on costs and how it fits your goals.\n- The lock-in only makes sense if you're fine not touching that money for 3 years.\n\nWant me to explain how the old and new regimes differ for you?"],
].forEach(([role, content], i) => out.push(ins('messages', { id: `msg_demo_c3_${i}`, conversation_id: 'cnv_demo_3', role, content, created_at: `2026-11-12 13:4${i}:00` })));
const A = 'usr_demo_admin';
out.push(`DELETE FROM users WHERE id = '${A}';`, `DELETE FROM waitlist WHERE id LIKE 'wl_demo_%';`);
out.push(ins('users', { id: A, email: 'admin@banana.dev', name: 'Banana Admin', role: 'admin', email_verified: 1 }));
out.push(ins('accounts', { id: `acc_${A}`, user_id: A, account_id: A, provider_id: 'credential', password: await hash('banana123') }));
[['arjun@example.com', 'Arjun', 'landing', 'waiting'], ['meera@example.com', 'Meera', 'referral', 'invited'], ['kabir@example.com', 'Kabir', 'landing', 'waiting'], ['zoya@example.com', 'Zoya', 'twitter', 'joined']]
  .forEach(([email, name, source, status], i) => out.push(ins('waitlist', { id: `wl_demo_${i}`, email, name, source, status })));
console.log(out.join('\n'));
