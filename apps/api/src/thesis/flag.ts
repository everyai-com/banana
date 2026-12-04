/**
 * FEATURE_THESIS: theses stay hidden until the legal line is settled (SEBI RA Regulations question, see LEGAL_NOTE).
 * Unset: on for admins, the demo account and THESIS_BETA_EMAILS; "true": on for everyone; "false": off for everyone.
 */
import type { Env } from '../types';

export const DEMO_EMAILS = ['priya@banana.dev'];
/** Routes under /v1/thesis and the agent tools that reach them. */
export const THESIS_TOOLS = ['get_investment_thesis', 'get_portfolio_thesis', 'save_holding_thesis'];

export async function thesisEnabled(env: Env, userId: string): Promise<boolean> {
  if (env.FEATURE_THESIS === 'true') return true;
  if (env.FEATURE_THESIS === 'false') return false;
  const u = await env.DB.prepare('SELECT role, email FROM users WHERE id = ?').bind(userId).first<{ role: string | null; email: string | null }>();
  if (!u) return false;
  const email = (u.email ?? '').toLowerCase();
  const beta = (env.THESIS_BETA_EMAILS ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  return u.role === 'admin' || DEMO_EMAILS.includes(email) || beta.includes(email);
}
