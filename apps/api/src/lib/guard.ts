/**
 * Banana never collects Aadhaar, PAN, bank account/card numbers, or broker/demat credentials.
 * Every write path runs user text through `findForbidden`; agents should call it too
 * (POST /v1/guard/check) before persisting anything they heard.
 */
const PATTERNS: { kind: string; re: RegExp }[] = [
  { kind: 'aadhaar', re: /\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b/ },
  { kind: 'pan', re: /\b[A-Z]{3}[ABCFGHLJPT][A-Z]\d{4}[A-Z]\b/i },
  { kind: 'card_number', re: /\b(?:\d[ -]?){15,18}\d\b/ },
  { kind: 'ifsc', re: /\b[A-Z]{4}0[A-Z0-9]{6}\b/i },
  { kind: 'demat_id', re: /\b(?:IN\d{14}|\d{16})\b/ },
  { kind: 'bank_account', re: /\b(?:a\/?c|account)\s*(?:no\.?|number|#)?\s*[:\-]?\s*\d{9,18}\b/i },
  { kind: 'credential', re: /\b(?:password|passcode|pin|otp|mpin|tpin)\b\s*(?:is|:|=)\s*\S+/i },
];

/** How each kind reads in a message to the user. */
export const KIND_LABEL: Record<string, string> = {
  aadhaar: 'Aadhaar numbers', pan: 'PAN numbers', card_number: 'card numbers', ifsc: 'IFSC codes', demat_id: 'demat IDs',
  bank_account: 'bank account numbers', credential: 'passwords, PINs or OTPs',
};
export const kindList = (kinds: string[]) => kinds.map((k) => KIND_LABEL[k] ?? k).join(', ');

export function findForbidden(text: string): string[] {
  return PATTERNS.filter((p) => p.re.test(text)).map((p) => p.kind);
}

export function scanValues(obj: unknown): string[] {
  const found = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === 'string') findForbidden(v).forEach((k) => found.add(k));
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(obj);
  return [...found];
}

/** Masks forbidden values, for transcripts that must be stored anyway. */
export function redact(text: string): string {
  return PATTERNS.reduce((t, p) => t.replace(new RegExp(p.re.source, p.re.flags + 'g'), `[redacted:${p.kind}]`), text);
}
