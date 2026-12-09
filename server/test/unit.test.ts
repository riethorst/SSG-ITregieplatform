import { describe, expect, it } from 'vitest';
import { qualityScore, suggestTime, normaliseName, QUALITY_RULES } from '../src/domain/scoring.js';
import { redact } from '../src/ai/gateway.js';
import { totp, verifyTotp, generateTotpSecret, encrypt, decrypt, hashPassword, verifyPassword } from '../src/lib/crypto.js';
import { autoMap } from '../src/domain/importExport.js';

describe('quality score', () => {
  it('weights sum to 100', () => { expect(QUALITY_RULES.reduce((s, r) => s + r.weight, 0)).toBe(100); });
  it('empty record scores 0 and lists everything missing', () => {
    const r = qualityScore({});
    expect(r.score).toBe(0); expect(r.missing).toHaveLength(QUALITY_RULES.length);
  });
  it('complete and recently verified record scores 100', () => {
    expect(qualityScore({ business_owner_id: 'a', technical_owner_id: 'b', description: 'x', criticality: 'high', hosting: 'saas', vendor_id: 'v',
      capability_count: 1, bio_level: 'bbn1', personal_data: 'none', last_verified_at: new Date() }).score).toBe(100);
  });
  it('verification between 6 and 12 months gives half credit', () => {
    const r = qualityScore({ last_verified_at: new Date(Date.now() - 200 * 864e5) });
    expect(r.score).toBe(8); expect(r.missing).toContain('verified');
  });
  it('retired applications are not nagged', () => { expect(qualityScore({ lifecycle: 'retired' }).score).toBe(100); });
});

describe('TIME suggestion', () => {
  it.each([[5, 5, 'invest'], [4, 2, 'migrate'], [2, 4, 'tolerate'], [1, 1, 'eliminate'], [3, 3, 'invest'], [null, 3, null]] as const)('B%s T%s → %s', (b, t, out) => {
    expect(suggestTime(b as any, t as any)).toBe(out);
  });
});

describe('name normalisation for duplicate detection', () => {
  it('ignores case, accents, punctuation and filler words', () => {
    expect(normaliseName('Zaaksysteem Online')).toBe(normaliseName('zaaksysteem'));
    expect(normaliseName('Enquête-Tool SaaS')).toBe(normaliseName('enquetetool'));
    expect(normaliseName('DocuVault DMS')).not.toBe(normaliseName('DocuSign'));
  });
});

describe('AI guardrails: PII redaction', () => {
  it('redacts e-mail, IBAN, Dutch phone numbers, BSN-like numbers and secrets', () => {
    const r = redact('Mail jan@gemeente.nl, IBAN NL91ABNA0417164300, bel 06-12345678 of 0201234567, BSN 123456782, key sk-ant-abcdefghijklmnopqrstuvwxyz');
    expect(r.text).not.toMatch(/jan@|NL91|12345678|123456782|sk-ant/);
    expect(r.count).toBe(6);
  });
  it('leaves normal portfolio text alone', () => {
    const s = 'Zaaksysteem kost € 120.000 per jaar en draait op Azure sinds 2019.';
    expect(redact(s)).toEqual({ text: s, count: 0 });
  });
});

describe('crypto', () => {
  it('TOTP verifies the current and adjacent window only', () => {
    const s = generateTotpSecret(); const now = Date.now();
    expect(verifyTotp(s, totp(s, now), now)).toBe(true);
    expect(verifyTotp(s, totp(s, now - 30_000), now)).toBe(true);
    expect(verifyTotp(s, totp(s, now - 300_000), now)).toBe(false);
  });
  it('AES-GCM round-trips and detects tampering', () => {
    const e = encrypt('geheim');
    expect(decrypt(e)).toBe('geheim');
    const t = e.slice(0, -4) + (e.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    expect(() => decrypt(t)).toThrow();
  });
  it('scrypt passwords', async () => {
    const h = await hashPassword('Correct-horse-1');
    expect(await verifyPassword('Correct-horse-1', h)).toBe(true);
    expect(await verifyPassword('wrong', h)).toBe(false);
    expect(await verifyPassword('x', null)).toBe(false);
  });
});

describe('import automapping', () => {
  it('maps common Dutch and English headers', () => {
    const m = autoMap(['Naam', 'Leverancier', 'Eigenaar (e-mail)', 'Jaarkosten', 'Lifecycle', 'Hosting', 'Iets anders']);
    expect(m['Naam']).toBe('name'); expect(m['Leverancier']).toBe('vendor'); expect(m['Jaarkosten']).toBe('annual_cost');
    expect(m['Lifecycle']).toBe('lifecycle'); expect(m['Iets anders'] ?? null).toBeNull();
  });
});
