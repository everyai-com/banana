import { HTTPException } from 'hono/http-exception';
import type { Context } from 'hono';
import type { ZodSchema } from 'zod';
import { kindList, scanValues } from './guard';

export const fail = (status: 400 | 401 | 403 | 404 | 409 | 422, message: string) =>
  new HTTPException(status, { message });

/** Parse JSON body with zod and reject anything containing forbidden identifiers. */
export async function body<T>(c: Context, schema: ZodSchema<T>, input?: unknown): Promise<T> {
  const json = input !== undefined ? input : await c.req.json().catch(() => {
    throw fail(400, 'Invalid JSON');
  });
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw fail(400, parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  const forbidden = scanValues(parsed.data);
  if (forbidden.length)
    throw fail(422, `Banana never stores ${kindList(forbidden)}. Please remove it and try again.`);
  return parsed.data;
}
