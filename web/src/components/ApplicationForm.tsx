import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../lib/i18n';
import { api } from '../lib/api';
import { useTenant } from '../lib/session';
import { LIFECYCLE, CRITICALITY, HOSTING, TIME, TIME_HELP, BIO, PERSONAL, DPA, AI_RISK, options } from '../lib/labels';
import { Field, Input, Select, Textarea, Toggle } from './ui';
import { SearchSelect, treeOptions } from './pickers';

export type AppForm = Record<string, any>;

export const EMPTY_APP: AppForm = {
  name: '', short_description: '', description: '', lifecycle: 'production', criticality: '', hosting: '', vendor_id: null, contract_id: null, org_unit_id: null,
  business_owner_id: null, technical_owner_id: null, user_count: '', annual_cost: '', url: '', version_label: '', go_live_date: '', end_of_life_date: '',
  bio_level: '', nis2_critical: false, personal_data: '', dpa_status: '', is_ai_system: false, ai_risk_class: '', ai_purpose: '',
  time_class: '', business_fit: '', technical_fit: '', time_rationale: '', tags: [], custom: {}, capability_ids: [], component_ids: [],
};

export function fromApplication(a: any): AppForm {
  const f: AppForm = { ...EMPTY_APP };
  for (const k of Object.keys(EMPTY_APP)) if (a[k] !== undefined && a[k] !== null) f[k] = a[k];
  f.capability_ids = (a.capabilities ?? []).map((c: any) => c.id);
  f.component_ids = (a.components ?? []).map((c: any) => c.id);
  for (const k of ['user_count', 'annual_cost', 'business_fit', 'technical_fit']) f[k] = a[k] ?? '';
  f.custom = a.custom ?? {};
  return f;
}

/** Normalise form state into the API payload ('' → null, numeric strings → numbers). */
export function toPayload(f: AppForm, only?: string[]): AppForm {
  const out: AppForm = {};
  for (const [k, v] of Object.entries(f)) {
    if (only && !only.includes(k)) continue;
    if (['user_count', 'annual_cost', 'business_fit', 'technical_fit'].includes(k)) out[k] = v === '' || v === null ? null : Number(String(v).replace(',', '.'));
    else if (typeof v === 'string' && k !== 'name') out[k] = v.trim() === '' ? (k === 'lifecycle' ? undefined : null) : v.trim();
    else out[k] = v;
  }
  if (typeof out.name === 'string') out.name = out.name.trim();
  return out;
}

function Section({ id, title, desc, children }: { id: string; title: string; desc?: string; children: ReactNode }) {
  return (
    <fieldset id={id} className="scroll-mt-20 border-t border-slate-100 pt-5 first:border-0 first:pt-0 dark:border-slate-800">
      <legend className="sr-only">{title}</legend>
      <div className="mb-4"><h3 className="text-sm font-semibold">{title}</h3>{desc && <p className="text-xs text-slate-500">{desc}</p>}</div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

export function ApplicationForm({ value: f, onChange, errors = {}, autoFocusName }: { value: AppForm; onChange: (f: AppForm) => void; errors?: Record<string, string>; autoFocusName?: boolean }) {
  const t = useT();
  const ctx = useTenant();
  const set = (k: string, v: any) => onChange({ ...f, [k]: v });
  const members = ctx.members.map((m) => ({ value: m.id, label: m.name, hint: m.email }));
  const comps = useQuery({ queryKey: ['t', ctx.apiPath(''), '/e/components'], queryFn: () => api.get<any[]>(ctx.apiPath('/e/components')) });
  const err = (k: string) => errors[k];
  const createVendor = async (name: string) => { try { const v = await api.post(ctx.apiPath('/e/vendors'), { name }); ctx.vendors.push({ id: v.id, name: v.name }); return v.id; } catch { return null; } };
  const suggestion = f.business_fit && f.technical_fit ? (Number(f.business_fit) >= 3 ? (Number(f.technical_fit) >= 3 ? 'invest' : 'migrate') : (Number(f.technical_fit) >= 3 ? 'tolerate' : 'eliminate')) : null;
  const fit = [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} — ${t(['Zeer laag', 'Laag', 'Redelijk', 'Goed', 'Uitstekend'][n - 1])}` }));

  return (
    <div className="space-y-6">
      <Section id="sec-general" title={t('Algemeen')}>
        <Field label={t('Naam')} required error={err('name')} htmlFor="name" className="sm:col-span-2">
          <Input id="name" value={f.name} onChange={(e) => set('name', e.target.value)} invalid={!!err('name')} autoFocus={autoFocusName} maxLength={200} />
        </Field>
        <Field label={t('Korte omschrijving')} help={t('Eén zin: wat doet deze applicatie?')} htmlFor="short" className="sm:col-span-2" error={err('short_description')}>
          <Input id="short" value={f.short_description} onChange={(e) => set('short_description', e.target.value)} maxLength={300} />
        </Field>
        <Field label={t('Uitgebreide omschrijving')} htmlFor="desc" className="sm:col-span-2" error={err('description')}>
          <Textarea id="desc" value={f.description} onChange={(e) => set('description', e.target.value)} rows={3} />
        </Field>
        <Field label={t('Levenscyclus')} htmlFor="lifecycle"><Select id="lifecycle" value={f.lifecycle} onChange={(e) => set('lifecycle', e.target.value)} options={options(LIFECYCLE)} /></Field>
        <Field label={t('Kritikaliteit')} help={t('Hoe erg is uitval voor de organisatie?')} htmlFor="criticality"><Select id="criticality" placeholder={t('Onbekend')} value={f.criticality} onChange={(e) => set('criticality', e.target.value)} options={options(CRITICALITY)} /></Field>
        <Field label={t('Capabilities')} help={t('Welke bedrijfsfuncties ondersteunt deze applicatie?')} htmlFor="caps" className="sm:col-span-2">
          <SearchSelect id="caps" multiple options={treeOptions(ctx.capabilities)} value={f.capability_ids} onChange={(v) => set('capability_ids', v)} placeholder={t('Kies één of meer capabilities…')} />
        </Field>
        <Field label={t('Tags')} help={t('Scheid met komma\'s')} htmlFor="tags" className="sm:col-span-2">
          <Input id="tags" value={(f.tags ?? []).join(', ')} onChange={(e) => set('tags', e.target.value.split(',').map((s: string) => s.trim()).filter(Boolean))} />
        </Field>
      </Section>

      <Section id="sec-owners" title={t('Eigenaarschap')} desc={t('Eigenaren krijgen verificatietaken en zien hun applicaties onder "Mijn taken".')}>
        <Field label={t('Eigenaar (business)')} htmlFor="bo"><SearchSelect id="bo" options={members} value={f.business_owner_id} onChange={(v) => set('business_owner_id', v)} placeholder={t('Kies een collega…')} /></Field>
        <Field label={t('Technisch eigenaar')} htmlFor="to"><SearchSelect id="to" options={members} value={f.technical_owner_id} onChange={(v) => set('technical_owner_id', v)} placeholder={t('Kies een collega…')} /></Field>
        <Field label={t('Afdeling')} htmlFor="org"><SearchSelect id="org" options={treeOptions(ctx.org_units)} value={f.org_unit_id} onChange={(v) => set('org_unit_id', v)} /></Field>
        <Field label={t('Aantal gebruikers')} htmlFor="users" error={err('user_count')}><Input id="users" inputMode="numeric" value={f.user_count} onChange={(e) => set('user_count', e.target.value.replace(/[^\d]/g, ''))} /></Field>
      </Section>

      <Section id="sec-tech" title={t('Leverancier & techniek')}>
        <Field label={t('Leverancier')} help={t('Typ een nieuwe naam om direct toe te voegen')} htmlFor="vendor">
          <SearchSelect id="vendor" options={ctx.vendors.map((v) => ({ value: v.id, label: v.name }))} value={f.vendor_id} onChange={(v) => set('vendor_id', v)} onCreate={ctx.canEdit ? createVendor : undefined} />
        </Field>
        <Field label={t('Contract')} htmlFor="contract">
          <SearchSelect id="contract" options={ctx.contracts.filter((c) => !f.vendor_id || !c.vendor_id || c.vendor_id === f.vendor_id).map((c) => ({ value: c.id, label: c.name }))} value={f.contract_id} onChange={(v) => set('contract_id', v)} />
        </Field>
        <Field label={t('Hosting')} htmlFor="hosting"><Select id="hosting" placeholder={t('Onbekend')} value={f.hosting} onChange={(e) => set('hosting', e.target.value)} options={options(HOSTING)} /></Field>
        <Field label={t('Versie')} htmlFor="version"><Input id="version" value={f.version_label} onChange={(e) => set('version_label', e.target.value)} /></Field>
        <Field label={t('Technologiecomponenten')} htmlFor="comps" className="sm:col-span-2">
          <SearchSelect id="comps" multiple options={(comps.data ?? []).map((c) => ({ value: c.id, label: c.version_label ? `${c.name} ${c.version_label}` : c.name }))} value={f.component_ids} onChange={(v) => set('component_ids', v)} />
        </Field>
        <Field label="URL" htmlFor="url"><Input id="url" type="url" value={f.url} onChange={(e) => set('url', e.target.value)} placeholder="https://" /></Field>
        <Field label={t('Jaarkosten (€)')} htmlFor="cost" error={err('annual_cost')}><Input id="cost" inputMode="decimal" value={f.annual_cost} onChange={(e) => set('annual_cost', e.target.value.replace(/[^\d.,]/g, ''))} /></Field>
        <Field label={t('In gebruik sinds')} htmlFor="golive" error={err('go_live_date')}><Input id="golive" type="date" value={f.go_live_date} onChange={(e) => set('go_live_date', e.target.value)} /></Field>
        <Field label={t('Einddatum / end-of-life')} htmlFor="eol" error={err('end_of_life_date')}><Input id="eol" type="date" value={f.end_of_life_date} onChange={(e) => set('end_of_life_date', e.target.value)} /></Field>
      </Section>

      <Section id="sec-compliance" title={t('Informatiebeveiliging & compliance')} desc={t('Basis voor BIO-, NIS2-, AVG- en AI Act-rapportages.')}>
        <Field label={t('BIO-classificatie')} htmlFor="bio"><Select id="bio" placeholder={t('Nog niet geclassificeerd')} value={f.bio_level} onChange={(e) => set('bio_level', e.target.value)} options={options(BIO)} /></Field>
        <div className="flex items-end pb-1"><Toggle checked={!!f.nis2_critical} onChange={(v) => set('nis2_critical', v)} label={t('Kritiek onder NIS2 / Cyberbeveiligingswet')} /></div>
        <Field label={t('Persoonsgegevens')} htmlFor="pd"><Select id="pd" placeholder={t('Onbekend')} value={f.personal_data} onChange={(e) => set('personal_data', e.target.value)} options={options(PERSONAL)} /></Field>
        <Field label={t('Verwerkersovereenkomst')} htmlFor="dpa"><Select id="dpa" placeholder={t('Onbekend')} value={f.dpa_status} onChange={(e) => set('dpa_status', e.target.value)} options={options(DPA)} /></Field>
        <div className="sm:col-span-2"><Toggle checked={!!f.is_ai_system} onChange={(v) => set('is_ai_system', v)} label={t('Dit is (of bevat) een AI-systeem of algoritme')} description={t('Nodig voor het Algoritmeregister en de AI Act.')} /></div>
        {f.is_ai_system && (<>
          <Field label={t('AI Act-risicoklasse')} htmlFor="airisk"><Select id="airisk" placeholder={t('Nog niet bepaald')} value={f.ai_risk_class} onChange={(e) => set('ai_risk_class', e.target.value)} options={options(AI_RISK)} /></Field>
          <Field label={t('Doel van het algoritme')} htmlFor="aipurpose" className="sm:col-span-2"><Textarea id="aipurpose" rows={2} value={f.ai_purpose} onChange={(e) => set('ai_purpose', e.target.value)} /></Field>
        </>)}
      </Section>

      <Section id="sec-portfolio" title={t('Portfolio (TIME)')} desc={t('Beoordeel bedrijfswaarde en technische staat; wij stellen een TIME-classificatie voor.')}>
        <Field label={t('Bedrijfswaarde')} htmlFor="bf"><Select id="bf" placeholder="—" value={String(f.business_fit ?? '')} onChange={(e) => set('business_fit', e.target.value)} options={fit} /></Field>
        <Field label={t('Technische staat')} htmlFor="tf"><Select id="tf" placeholder="—" value={String(f.technical_fit ?? '')} onChange={(e) => set('technical_fit', e.target.value)} options={fit} /></Field>
        <Field label={t('TIME-classificatie')} htmlFor="time" className="sm:col-span-2"
          help={suggestion && suggestion !== f.time_class ? <span>{t('Voorstel op basis van scores')}: <button type="button" className="link" onClick={() => set('time_class', suggestion)}>{t((TIME as any)[suggestion])}</button></span> : f.time_class ? t((TIME_HELP as any)[f.time_class]) : undefined}>
          <Select id="time" placeholder={t('Nog niet beoordeeld')} value={f.time_class} onChange={(e) => set('time_class', e.target.value)} options={options(TIME)} />
        </Field>
        <Field label={t('Onderbouwing')} htmlFor="rationale" className="sm:col-span-2"><Textarea id="rationale" rows={2} value={f.time_rationale} onChange={(e) => set('time_rationale', e.target.value)} /></Field>
      </Section>

      {ctx.custom_fields.length > 0 && (
        <Section id="sec-custom" title={t('Aanvullende velden')}>
          {ctx.custom_fields.map((cf) => {
            const v = f.custom?.[cf.key] ?? '';
            const setC = (x: any) => set('custom', { ...f.custom, [cf.key]: x });
            const id = `cf-${cf.key}`;
            return cf.type === 'boolean' ? <div key={cf.key} className="flex items-end pb-1"><Toggle checked={!!v} onChange={setC} label={cf.label} /></div>
              : <Field key={cf.key} label={cf.label} htmlFor={id}>
                {cf.type === 'select' ? <Select id={id} placeholder="—" value={v} onChange={(e) => setC(e.target.value || null)} options={cf.options.map((o) => ({ value: o, label: o }))} />
                  : <Input id={id} type={cf.type === 'number' ? 'number' : cf.type === 'date' ? 'date' : 'text'} value={v} onChange={(e) => setC(cf.type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)} />}
              </Field>;
          })}
        </Section>
      )}
    </div>
  );
}

/** Map ApiError fields (zod paths) to form keys. */
export function fieldErrors(e: any): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(e?.fields ?? {})) out[k.split('.')[0]] = String(v);
  return out;
}
