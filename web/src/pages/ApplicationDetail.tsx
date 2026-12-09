import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, BadgeCheck, CheckCircle2, CircleAlert, ExternalLink, GitPullRequest, Pencil, Plus, Trash2, Network, Zap, RefreshCw } from 'lucide-react';
import { useT } from '../lib/i18n';
import { api, ApiError } from '../lib/api';
import { useTenant, useInvalidateTenant } from '../lib/session';
import { eur, num, date, relative, dateTime } from '../lib/format';
import {
  LIFECYCLE, CRITICALITY, HOSTING, TIME, TIME_HELP, BIO, PERSONAL, DPA, AI_RISK, RELATION, COMPONENT_CAT, RADAR, INIT_STATUS, IMPACT, QUALITY_MISSING, CHANNEL, lbl, options,
} from '../lib/labels';
import { useCes } from '../components/Layout';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Modal, PageHeader, QualityRing, Select, SkeletonRows, Tabs, toneFor, useConfirm, useToast } from '../components/ui';
import { ApplicationForm, fieldErrors, fromApplication, toPayload, type AppForm } from '../components/ApplicationForm';
import { SearchSelect } from '../components/pickers';

const MISSING_SECTION: Record<string, string> = {
  business_owner: 'sec-owners', technical_owner: 'sec-owners', description: 'sec-general', criticality: 'sec-general', capability: 'sec-general',
  hosting: 'sec-tech', vendor: 'sec-tech', bio_level: 'sec-compliance', personal_data: 'sec-compliance',
};

function Dl({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0"><dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{k}</dt>
          <dd className="mt-0.5 break-words text-sm">{v ?? <span className="text-slate-400">—</span>}</dd></div>
      ))}
    </dl>
  );
}

type Tab = 'overview' | 'relations' | 'tech' | 'roadmap' | 'history';

export default function ApplicationDetail() {
  const t = useT();
  const { id } = useParams();
  const ctx = useTenant();
  const nav = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const ces = useCes();
  const invalidate = useInvalidateTenant();
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') as Tab) ?? 'overview';
  const setTab = (v: Tab) => { const n = new URLSearchParams(sp); v === 'overview' ? n.delete('tab') : n.set('tab', v); setSp(n, { replace: true }); };
  const q = useQuery({ queryKey: ['t', ctx.apiPath(''), `/applications/${id}`], queryFn: () => api.get<any>(ctx.apiPath(`/applications/${id}`)) });
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<AppForm | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const a = q.data;

  useEffect(() => { if (a && !editing) setForm(fromApplication(a)); }, [a, editing]);
  useEffect(() => { setEditing(false); setConflict(false); }, [id]);

  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (q.isLoading || !a || !form) return <SkeletonRows rows={8} />;

  const startEdit = (section?: string) => {
    setEditing(true); setTab('overview');
    if (section) setTimeout(() => { const el = document.getElementById(section); el?.scrollIntoView({ behavior: 'smooth', block: 'start' }); el?.querySelector<HTMLElement>('input,select,textarea')?.focus(); }, 60);
  };
  const save = async () => {
    if (!form.name.trim()) { setErrors({ name: t('Naam is verplicht') }); return; }
    setBusy('save'); setErrors({});
    try {
      await api.patch(ctx.apiPath(`/applications/${id}`), { ...toPayload(form), version: a.version });
      await invalidate(); setEditing(false);
      toast({ kind: 'success', text: t('Wijzigingen opgeslagen') });
      ces('edit_application');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'VERSION_CONFLICT') setConflict(true);
      else { setErrors(fieldErrors(e)); toast({ kind: 'error', text: (e as Error).message }); }
    } finally { setBusy(null); }
  };
  const verify = async () => {
    setBusy('verify');
    try { await api.post(ctx.apiPath(`/applications/${id}/verify`)); await invalidate(); toast({ kind: 'success', text: t('Gemarkeerd als actueel. Bedankt!') }); ces('verify_application'); }
    catch (e: any) { toast({ kind: 'error', text: e.message }); } finally { setBusy(null); }
  };
  const remove = async () => {
    if (!(await confirm({ title: t('"{n}" verwijderen?', { n: a.name }), body: t('De applicatie gaat naar de prullenbak en kan worden hersteld.'), confirmLabel: t('Verwijderen'), danger: true }))) return;
    await api.del(ctx.apiPath(`/applications/${id}`));
    await invalidate();
    nav(ctx.path('/applications'));
    toast({ kind: 'success', text: t('"{n}" verwijderd', { n: a.name }), action: { label: t('Ongedaan maken'), onClick: async () => { await api.post(ctx.apiPath(`/applications/${id}/restore`)); await invalidate(); nav(ctx.path(`/applications/${id}`)); } } });
  };

  const verifiedAgo = a.last_verified_at ? relative(a.last_verified_at) : null;
  const stale = !a.last_verified_at || Date.now() - new Date(a.last_verified_at).getTime() > 180 * 864e5;
  const member = (uid?: string | null) => ctx.members.find((m) => m.id === uid);

  return (
    <div>
      <PageHeader
        breadcrumb={<Link className="link inline-flex items-center gap-1" to={ctx.path('/applications')}><ArrowLeft className="h-3.5 w-3.5" />{t('Applicaties')}</Link>}
        title={<span className="flex items-center gap-3"><QualityRing value={a.quality} size={40} /><span className="truncate">{a.name}</span></span>}
        description={a.short_description}
        actions={ctx.canEdit && !editing && (<>
          <Button icon={<BadgeCheck className="h-4 w-4" />} variant={stale ? 'primary' : 'secondary'} loading={busy === 'verify'} onClick={verify}>{t('Klopt nog')}</Button>
          <Button icon={<Pencil className="h-4 w-4" />} onClick={() => startEdit()}>{t('Bewerken')}</Button>
          <Button variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={remove} aria-label={t('Verwijderen')} />
        </>)} />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Badge tone={toneFor.lifecycle(a.lifecycle)}>{lbl(LIFECYCLE, a.lifecycle)}</Badge>
        {a.criticality && <Badge tone={toneFor.criticality(a.criticality)}>{t('Kritikaliteit')}: {lbl(CRITICALITY, a.criticality)}</Badge>}
        {a.time_class && <Badge tone={toneFor.time(a.time_class)} title={lbl(TIME_HELP, a.time_class)}>TIME: {lbl(TIME, a.time_class)}</Badge>}
        {a.nis2_critical && <Badge tone="red">NIS2</Badge>}
        {a.is_ai_system && <Badge tone="violet">{t('AI-systeem')}</Badge>}
        {(a.tags ?? []).map((tag: string) => <Link key={tag} to={ctx.path(`/applications?tag=${encodeURIComponent(tag)}`)}><Badge>#{tag}</Badge></Link>)}
        <span className={`ml-auto text-sm ${stale ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500'}`}>
          {verifiedAgo ? t('Geverifieerd {x}', { x: verifiedAgo }) : t('Nog nooit geverifieerd')}
        </span>
      </div>

      {a.pending_changes.length > 0 && (
        <Link to={ctx.path('/changes')} className="mb-5 flex items-center gap-3 rounded-xl border border-violet-200 bg-violet-50 p-3 text-sm hover:bg-violet-100 dark:border-violet-900 dark:bg-violet-950">
          <GitPullRequest className="h-5 w-5 text-violet-600" />
          <span className="flex-1">{t('{n} wijzigingsvoorstel(len) wachten op beoordeling', { n: a.pending_changes.length })}</span><ArrowRight className="h-4 w-4" />
        </Link>
      )}

      {conflict && (
        <div role="alert" className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-900 dark:bg-amber-950">
          <CircleAlert className="h-5 w-5 text-amber-600" />
          <span className="flex-1">{t('Iemand anders heeft deze applicatie intussen gewijzigd. Je wijzigingen zijn nog niet opgeslagen.')}</span>
          <Button size="sm" icon={<RefreshCw className="h-4 w-4" />} onClick={async () => { setConflict(false); setEditing(false); await q.refetch(); }}>{t('Laatste versie laden')}</Button>
        </div>
      )}

      {editing ? (
        <div>
          <Card><ApplicationForm value={form} onChange={setForm} errors={errors} /></Card>
          <div className="sticky bottom-0 mt-4 flex justify-end gap-2 border-t border-slate-200 bg-slate-50/95 py-3 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
            <Button onClick={() => { setEditing(false); setErrors({}); }}>{t('Annuleren')}</Button>
            <Button variant="primary" loading={busy === 'save'} onClick={save}>{t('Opslaan')}</Button>
          </div>
        </div>
      ) : (
        <>
          <Tabs<Tab> value={tab} onChange={setTab} tabs={[
            { value: 'overview', label: t('Overzicht') },
            { value: 'relations', label: t('Koppelingen'), count: a.relations.length },
            { value: 'tech', label: t('Technologie'), count: a.components.length },
            { value: 'roadmap', label: t('Roadmap'), count: a.initiatives.length },
            { value: 'history', label: t('Historie') },
          ]} />
          {tab === 'overview' && (
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="space-y-6 lg:col-span-2">
                <Card title={t('Algemeen')}>
                  {a.description && <p className="mb-4 whitespace-pre-line text-sm text-slate-700 dark:text-slate-300">{a.description}</p>}
                  <Dl items={[
                    [t('Capabilities'), a.capabilities.length ? <span className="flex flex-wrap gap-1">{a.capabilities.map((c: any) => <Link key={c.id} to={ctx.path(`/applications?capability_id=${c.id}`)}><Badge tone="blue">{c.name}</Badge></Link>)}</span> : null],
                    [t('Afdeling'), a.org_unit_name],
                    [t('Eigenaar (business)'), a.business_owner_name ? <span>{a.business_owner_name} <a className="link text-xs" href={`mailto:${a.business_owner_email}`}>{a.business_owner_email}</a></span> : null],
                    [t('Technisch eigenaar'), a.technical_owner_name ? <span>{a.technical_owner_name} <a className="link text-xs" href={`mailto:${a.technical_owner_email}`}>{a.technical_owner_email}</a></span> : null],
                    [t('Aantal gebruikers'), a.user_count != null ? num(a.user_count) : null],
                    ...Object.entries(a.custom ?? {}).filter(([, v]) => v !== null && v !== '').map(([k, v]) => [ctx.custom_fields.find((f) => f.key === k)?.label ?? k, typeof v === 'boolean' ? (v ? t('Ja') : t('Nee')) : String(v)] as [string, ReactNode]),
                  ]} />
                </Card>
                <Card title={t('Leverancier & techniek')}>
                  <Dl items={[
                    [t('Leverancier'), a.vendor_name ? <Link className="link" to={ctx.path(`/applications?vendor_id=${a.vendor_id}`)}>{a.vendor_name}</Link> : null],
                    [t('Contract'), a.contract_name ? <span>{a.contract_name}{a.contract_end_date && <span className="text-slate-500"> · {t('t/m')} {date(a.contract_end_date)}</span>}</span> : null],
                    [t('Hosting'), a.hosting ? lbl(HOSTING, a.hosting) : null],
                    [t('Versie'), a.version_label],
                    [t('Jaarkosten'), a.annual_cost != null ? eur(a.annual_cost) : null],
                    ['URL', a.url ? <a className="link inline-flex items-center gap-1" href={a.url} target="_blank" rel="noreferrer">{a.url.replace(/^https?:\/\//, '')}<ExternalLink className="h-3 w-3" /></a> : null],
                    [t('In gebruik sinds'), a.go_live_date ? date(a.go_live_date) : null],
                    [t('Einddatum / end-of-life'), a.end_of_life_date ? date(a.end_of_life_date) : null],
                  ]} />
                </Card>
                <Card title={t('Informatiebeveiliging & compliance')}>
                  <Dl items={[
                    [t('BIO-classificatie'), a.bio_level ? lbl(BIO, a.bio_level) : null],
                    ['NIS2', a.nis2_critical ? t('Kritiek') : t('Niet kritiek')],
                    [t('Persoonsgegevens'), a.personal_data ? lbl(PERSONAL, a.personal_data) : null],
                    [t('Verwerkersovereenkomst'), a.dpa_status ? lbl(DPA, a.dpa_status) : null],
                    [t('AI-systeem'), a.is_ai_system ? (a.ai_risk_class ? `${t('Ja')} · ${lbl(AI_RISK, a.ai_risk_class)}` : t('Ja, risicoklasse onbekend')) : t('Nee')],
                    ...(a.is_ai_system && a.ai_purpose ? [[t('Doel van het algoritme'), a.ai_purpose] as [string, ReactNode]] : []),
                  ]} />
                </Card>
                <Card title={t('Portfolio (TIME)')}>
                  <Dl items={[
                    [t('Bedrijfswaarde'), a.business_fit ? `${a.business_fit} / 5` : null],
                    [t('Technische staat'), a.technical_fit ? `${a.technical_fit} / 5` : null],
                    [t('TIME-classificatie'), a.time_class ? <span><Badge tone={toneFor.time(a.time_class)}>{lbl(TIME, a.time_class)}</Badge> <span className="text-xs text-slate-500">{lbl(TIME_HELP, a.time_class)}</span></span> : a.time_suggestion ? <span className="text-slate-500">{t('Voorstel')}: {lbl(TIME, a.time_suggestion)}</span> : null],
                    [t('Onderbouwing'), a.time_rationale],
                  ]} />
                </Card>
              </div>
              <div className="space-y-6">
                <Card title={t('Datakwaliteit {v}%', { v: a.quality })}>
                  {a.quality_missing.length ? (
                    <>
                      <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">{t('Vul aan om de score te verhogen:')}</p>
                      <ul className="space-y-1">
                        {a.quality_missing.map((m: string) => (
                          <li key={m}>
                            {m === 'verified' ? (
                              <button disabled={!ctx.canEdit} onClick={verify} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm enabled:hover:bg-slate-50 dark:enabled:hover:bg-slate-800">
                                <CircleAlert className="h-4 w-4 text-amber-500" /><span className="flex-1">{lbl(QUALITY_MISSING, m)}</span>{ctx.canEdit && <span className="text-xs text-brand-700 dark:text-brand-300">{t('Nu bevestigen')}</span>}
                              </button>
                            ) : (
                              <button disabled={!ctx.canEdit} onClick={() => startEdit(MISSING_SECTION[m])} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm enabled:hover:bg-slate-50 dark:enabled:hover:bg-slate-800">
                                <CircleAlert className="h-4 w-4 text-amber-500" /><span className="flex-1">{lbl(QUALITY_MISSING, m)}</span>{ctx.canEdit && <span className="text-xs text-brand-700 dark:text-brand-300">{t('Aanvullen')}</span>}
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-4 w-4" />{t('Volledig en actueel. Top!')}</p>}
                </Card>
                <ImpactCard id={a.id} />
                <Card title={t('Gegevens')}>
                  <Dl items={[[t('Laatst gewijzigd'), dateTime(a.updated_at)], [t('Aangemaakt'), date(a.created_at)]]} />
                </Card>
              </div>
            </div>
          )}
          {tab === 'relations' && <RelationsTab app={a} />}
          {tab === 'tech' && (
            <Card padded={false} title={t('Technologiecomponenten')} action={ctx.canEdit && <Button size="sm" onClick={() => startEdit('sec-tech')}>{t('Wijzigen')}</Button>}>
              {a.components.length ? (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {a.components.map((c: any) => (
                    <li key={c.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                      <span className="flex-1 font-medium">{c.name} {c.version_label}</span>
                      <span className="text-slate-500">{lbl(COMPONENT_CAT, c.category)}</span>
                      <Badge tone={toneFor.radar(c.radar)}>{lbl(RADAR, c.radar)}</Badge>
                      {c.end_of_life_date && <span className="text-xs text-slate-500">EOL {date(c.end_of_life_date)}</span>}
                    </li>
                  ))}
                </ul>
              ) : <EmptyState title={t('Geen componenten gekoppeld')}>{t('Koppel databases, platforms en frameworks om end-of-life-risico\'s te zien.')}</EmptyState>}
            </Card>
          )}
          {tab === 'roadmap' && (
            <Card padded={false} title={t('Initiatieven')} action={<Link className="text-sm link" to={ctx.path('/initiatives')}>{t('Alle initiatieven')}</Link>}>
              {a.initiatives.length ? (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {a.initiatives.map((i: any) => (
                    <li key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                      <span className="flex-1 font-medium">{i.name}</span><Badge tone="violet">{lbl(IMPACT, i.impact)}</Badge>
                      <Badge>{lbl(INIT_STATUS, i.status)}</Badge><span className="text-xs text-slate-500">{date(i.start_date)} – {date(i.end_date)}</span>
                    </li>
                  ))}
                </ul>
              ) : <EmptyState title={t('Geen initiatieven')}>{t('Deze applicatie zit (nog) niet in een project of migratie.')}</EmptyState>}
            </Card>
          )}
          {tab === 'history' && <HistoryTab id={a.id} />}
        </>
      )}
    </div>
  );
}

function ImpactCard({ id }: { id: string }) {
  const t = useT();
  const ctx = useTenant();
  const q = useQuery({ queryKey: ['t', ctx.apiPath(''), `/applications/${id}/impact`], queryFn: () => api.get<any>(ctx.apiPath(`/applications/${id}/impact`)) });
  return (
    <Card title={<span className="flex items-center gap-2"><Zap className="h-4 w-4 text-amber-500" />{t('Impact bij uitval')}</span>}>
      {q.isLoading ? <SkeletonRows rows={2} /> : !q.data?.affected.length ? <p className="text-sm text-slate-500">{t('Geen afhankelijke applicaties bekend.')}</p> : (
        <>
          <p className="mb-2 text-sm">{t('{n} applicaties geraakt, waarvan {c} (zeer) kritiek.', { n: q.data.affected.length, c: q.data.critical })}</p>
          <ul className="space-y-1 text-sm">
            {q.data.affected.slice(0, 8).map((x: any) => (
              <li key={x.id} className="flex items-center gap-2"><span className="w-12 text-xs text-slate-500">{t('stap {d}', { d: x.depth })}</span>
                <Link className="link flex-1 truncate" to={ctx.path(`/applications/${x.id}`)}>{x.name}</Link>
                {x.criticality && <Badge tone={toneFor.criticality(x.criticality)}>{lbl(CRITICALITY, x.criticality)}</Badge>}</li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function RelationsTab({ app }: { app: any }) {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidateTenant();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ other: null as string | null, direction: 'out', type: 'interface', protocol: '', data_objects: '' });
  const [busy, setBusy] = useState(false);
  const apps = useQuery({ queryKey: ['t', ctx.apiPath(''), '/applications', 'picker'], queryFn: () => api.get<any>(ctx.apiPath('/applications?limit=1000')), enabled: open });
  const add = async () => {
    if (!f.other) return;
    setBusy(true);
    try {
      const [source_id, target_id] = f.direction === 'out' ? [app.id, f.other] : [f.other, app.id];
      await api.post(ctx.apiPath('/e/relations'), { source_id, target_id, type: f.type, protocol: f.protocol || null, data_objects: f.data_objects || null });
      await invalidate(); setOpen(false); setF({ other: null, direction: 'out', type: 'interface', protocol: '', data_objects: '' });
      toast({ kind: 'success', text: t('Koppeling toegevoegd') });
    } catch (e: any) { toast({ kind: 'error', text: e.message }); } finally { setBusy(false); }
  };
  const del = async (r: any) => {
    if (!(await confirm({ title: t('Koppeling verwijderen?'), body: `${r.source_name} → ${r.target_name}`, confirmLabel: t('Verwijderen'), danger: true }))) return;
    await api.del(ctx.apiPath(`/e/relations/${r.id}`)); await invalidate(); toast({ kind: 'success', text: t('Koppeling verwijderd') });
  };
  return (
    <Card padded={false} title={<span className="flex items-center gap-2"><Network className="h-4 w-4" />{t('Koppelingen en afhankelijkheden')}</span>}
      action={ctx.canEdit && <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>{t('Koppeling')}</Button>}>
      {app.relations.length ? (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {app.relations.map((r: any) => {
            const out = r.source_id === app.id;
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <Badge tone={out ? 'blue' : 'slate'}>{out ? t('levert aan') : t('ontvangt van')}</Badge>
                <Link className="link font-medium" to={ctx.path(`/applications/${out ? r.target_id : r.source_id}`)}>{out ? r.target_name : r.source_name}</Link>
                <span className="text-slate-500">{lbl(RELATION, r.type)}{r.protocol && ` · ${r.protocol}`}{r.data_objects && ` · ${r.data_objects}`}</span>
                {ctx.canEdit && <button className="ml-auto text-slate-400 hover:text-red-600" aria-label={t('Koppeling verwijderen')} onClick={() => del(r)}><Trash2 className="h-4 w-4" /></button>}
              </li>
            );
          })}
        </ul>
      ) : <EmptyState icon={<Network className="h-6 w-6" />} title={t('Nog geen koppelingen')}>{t('Leg vast met welke applicaties gegevens worden uitgewisseld. Zo zie je direct de impact bij uitval of vervanging.')}</EmptyState>}
      <Modal open={open} onClose={() => setOpen(false)} title={t('Koppeling toevoegen')}
        footer={<><Button onClick={() => setOpen(false)}>{t('Annuleren')}</Button><Button variant="primary" disabled={!f.other} loading={busy} onClick={add}>{t('Toevoegen')}</Button></>}>
        <div className="grid gap-4">
          <Field label={t('Richting')} htmlFor="dir"><Select id="dir" value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value })}
            options={[{ value: 'out', label: t('{n} levert gegevens aan…', { n: app.name }) }, { value: 'in', label: t('{n} ontvangt gegevens van…', { n: app.name }) }]} /></Field>
          <Field label={t('Applicatie')} htmlFor="other"><SearchSelect id="other" options={(apps.data?.items ?? []).filter((x: any) => x.id !== app.id).map((x: any) => ({ value: x.id, label: x.name, hint: x.vendor_name }))} value={f.other} onChange={(v) => setF({ ...f, other: v })} /></Field>
          <Field label={t('Soort')} htmlFor="rtype"><Select id="rtype" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} options={options(RELATION)} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Protocol')} help={t('Bijv. StUF, REST, SFTP')} htmlFor="proto"><Input id="proto" value={f.protocol} onChange={(e) => setF({ ...f, protocol: e.target.value })} /></Field>
            <Field label={t('Gegevens')} help={t('Bijv. zaken, personen')} htmlFor="dobj"><Input id="dobj" value={f.data_objects} onChange={(e) => setF({ ...f, data_objects: e.target.value })} /></Field>
          </div>
        </div>
      </Modal>
    </Card>
  );
}

function HistoryTab({ id }: { id: string }) {
  const t = useT();
  const ctx = useTenant();
  const q = useQuery({ queryKey: ['t', ctx.apiPath(''), `/applications/${id}/audit`], queryFn: () => api.get<any[]>(ctx.apiPath(`/applications/${id}/audit`)) });
  if (q.isLoading) return <SkeletonRows />;
  return (
    <Card padded={false} title={t('Wijzigingshistorie')}>
      {!q.data?.length ? <EmptyState title={t('Nog geen historie')} /> : (
        <ol className="divide-y divide-slate-100 dark:divide-slate-800">
          {q.data.map((e) => (
            <li key={e.id} className="px-5 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2"><Badge tone={e.channel === 'mcp' || e.channel === 'ai' ? 'violet' : 'slate'}>{lbl(CHANNEL, e.channel)}</Badge>
                <strong className="font-medium">{e.actor_label}</strong><span className="text-slate-600 dark:text-slate-400">{e.summary}</span>
                <time className="ml-auto text-xs text-slate-500" dateTime={e.created_at}>{dateTime(e.created_at)}</time></div>
              {e.diff && Object.keys(e.diff).length > 0 && (
                <ul className="mt-1.5 space-y-0.5 pl-1 text-xs text-slate-600 dark:text-slate-400">
                  {Object.entries(e.diff).map(([k, d]: any) => <li key={k}><span className="font-mono">{k}</span>: <s className="text-slate-400">{fmt(d.from)}</s> → <span>{fmt(d.to)}</span></li>)}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
const fmt = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));
