import { describe, expect, it } from 'vitest';
import { b64, decrypt, encrypt, hashPassword, importVaultKey, verifyPassword } from '../src/lib/crypto';
import { summarize } from '../src/routes/finance';

describe('vault crypto', () => {
  it('round-trips and binds ciphertext to its owner', async () => {
    const key = await importVaultKey(b64(crypto.getRandomValues(new Uint8Array(32))));
    const e = await encrypt(key, 'Nominee: Mother', 'usr_1:vlt_1');
    expect(e.ciphertext).not.toContain('Mother');
    expect(await decrypt(key, e.ciphertext, e.iv, 'usr_1:vlt_1')).toBe('Nominee: Mother');
    await expect(decrypt(key, e.ciphertext, e.iv, 'usr_2:vlt_1')).rejects.toThrow();
  });
  it('rejects keys that are not 256-bit', async () => {
    await expect(importVaultKey(b64(new Uint8Array(16)))).rejects.toThrow();
  });
  it('hashes passwords', async () => {
    const h = await hashPassword('banana123');
    expect(await verifyPassword('banana123', h)).toBe(true);
    expect(await verifyPassword('nope', h)).toBe(false);
  });
});

describe('portfolio summary', () => {
  it('computes P&L in paise', () => {
    const s = summarize([
      { asset_type: 'equity', quantity: 10, avg_cost_paise: 10000, last_price_paise: 12000 },
      { asset_type: 'fd', quantity: 1, avg_cost_paise: 100000, last_price_paise: null },
    ]);
    expect(s).toMatchObject({ invested_paise: 200000, value_paise: 220000, pnl_paise: 20000, pnl_pct: 10 });
  });
});
