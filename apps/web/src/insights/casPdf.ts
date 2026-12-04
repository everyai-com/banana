/**
 * Reads a CAS PDF in the browser with pdf.js and returns its text, one line per visual row.
 * The PDF and its password stay on this device; only the text goes to the API, which strips identifiers again.
 */
export class NeedsPassword extends Error { constructor(public wrong: boolean) { super(wrong ? 'Wrong password' : 'Password needed'); } }

export async function casText(file: File, password?: string): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), password });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    if ((e as { name?: string }).name === 'PasswordException') throw new NeedsPassword(!!password);
    throw e;
  }
  const lines: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const rows = new Map<number, { x: number; s: string }[]>();
    for (const it of content.items as { str?: string; transform?: number[] }[]) {
      if (!it.str?.trim() || !it.transform) continue;
      const yKey = Math.round(it.transform[5] / 2) * 2; // items on the same baseline (±1pt) form a line
      rows.set(yKey, [...(rows.get(yKey) ?? []), { x: it.transform[4], s: it.str }]);
    }
    for (const y of [...rows.keys()].sort((a, b) => b - a)) lines.push(rows.get(y)!.sort((a, b) => a.x - b.x).map((r) => r.s.trim()).join(' '));
  }
  await task.destroy();
  // Belt and braces: drop PAN, email and phone here too, before anything leaves the device.
  return lines.join('\n')
    .replace(/\b[A-Z]{3}[ABCFGHLJPT][A-Z]\d{4}[A-Z]\b/gi, '[pan]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/(?:\+91[\s-]?)?\b[6-9]\d{9}\b/g, '[phone]');
}
