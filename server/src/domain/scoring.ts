/** Pure scoring functions: data quality, TIME suggestion. Shared by UI, API, MCP. */

export interface QualityInput {
  description?: string | null; short_description?: string | null; business_owner_id?: string | null; technical_owner_id?: string | null;
  criticality?: string | null; hosting?: string | null; vendor_id?: string | null; capability_count?: number;
  bio_level?: string | null; personal_data?: string | null; last_verified_at?: string | Date | null; lifecycle?: string;
}

export const QUALITY_RULES: { key: string; weight: number; test: (a: QualityInput) => boolean }[] = [
  { key: 'business_owner', weight: 15, test: (a) => !!a.business_owner_id },
  { key: 'technical_owner', weight: 10, test: (a) => !!a.technical_owner_id },
  { key: 'description', weight: 10, test: (a) => !!(a.description?.trim() || a.short_description?.trim()) },
  { key: 'criticality', weight: 10, test: (a) => !!a.criticality },
  { key: 'hosting', weight: 5, test: (a) => !!a.hosting },
  { key: 'vendor', weight: 5, test: (a) => !!a.vendor_id },
  { key: 'capability', weight: 10, test: (a) => (a.capability_count ?? 0) > 0 },
  { key: 'bio_level', weight: 10, test: (a) => !!a.bio_level },
  { key: 'personal_data', weight: 10, test: (a) => !!a.personal_data },
  { key: 'verified', weight: 15, test: (a) => !!a.last_verified_at && Date.now() - new Date(a.last_verified_at).getTime() < 180 * 864e5 },
];

export function qualityScore(a: QualityInput): { score: number; missing: string[] } {
  if (a.lifecycle === 'retired') return { score: 100, missing: [] };
  let score = 0; const missing: string[] = [];
  for (const r of QUALITY_RULES) {
    if (r.test(a)) score += r.weight;
    else if (r.key === 'verified' && a.last_verified_at && Date.now() - new Date(a.last_verified_at).getTime() < 365 * 864e5) {
      score += Math.round(r.weight / 2); missing.push(r.key);
    } else missing.push(r.key);
  }
  return { score, missing };
}

export type TimeClass = 'tolerate' | 'invest' | 'migrate' | 'eliminate';
/** Gartner TIME: business fit (value) x technical fit (quality), 1..5 each, midpoint 3. */
export function suggestTime(businessFit?: number | null, technicalFit?: number | null): TimeClass | null {
  if (!businessFit || !technicalFit) return null;
  const hiB = businessFit >= 3, hiT = technicalFit >= 3;
  if (hiB && hiT) return 'invest';
  if (hiB && !hiT) return 'migrate';
  if (!hiB && hiT) return 'tolerate';
  return 'eliminate';
}

/** Normalise an application name for duplicate detection. */
export function normaliseName(n: string) {
  return n.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/\b(saas|cloud|on[- ]?prem(ise)?|app|applicatie|application|systeem|system|online|suite)\b/g, '')
    .replace(/[^a-z0-9]+/g, '').trim();
}
