import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarRange, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useT } from '../lib/i18n';
import { getLocale } from '../lib/i18n';
import { api } from '../lib/api';
import { useTenant, useInvalidateTenant } from '../lib/session';
import { eur, date } from '../lib/format';
import { INIT_STATUS, IMPACT, lbl, options } from '../lib/labels';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Select, SkeletonRows, Textarea, useConfirm, useToast, type Tone } from '../components/ui';
import { SearchSelect } from '../components/pickers';
import { fieldErrors } from '../components/ApplicationForm';

const STATUS_TONE: Record<string, Tone> = { proposed: 'slate', approved: 'blue', in_progress: 'violet', done: 'green', cancelled: 'red' };
const BAR: Record<string, string> = { proposed: 'bg-slate-400', approved: 'bg-brand-500', in_progress: 'bg-violet-500', done: 'bg-emerald-500', cancelled: 'bg-red-400' };
const ms = (d: string) => new Date(d + 'T00:00:00').getTime();

export default function Initiatives() {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidateTenant();
  const q = useQuery({ queryKey: ['t', ctx.apiPath(''), '/e/initiatives'], queryFn: () => api.get<any[]>(ctx.apiPath('/e/initiatives')) });
  const [edit, setEdit] = useState<any | null>(null);
  const items = q.data ?? [];
  const dated = items.filter((i) => i.start_date && i.end_date && i.status !== 'cancelled');

  const range = useMemo(() => {
    if (!dated.length) return null;
    const now = new Date();
    const min = new Date(Math.min(...dated.map((i) => ms(i.start_date)), now.getTime()));
    const max = new Date(Math.max(...dated.map((i) => ms(i.end_date)), now.getTime()));
    const start = new Date(min.getFullYear(), min.getMonth(), 1), end = new Date(max.getFullYear(), max.getMonth() + 1, 1);
    const months: Date[] = []; for (let d = new Date(start); d < end; d.setMonth(d.getMonth() + 1)) months.push(new Date(d));
    return { start: start.getTime(), end: end.getTime(), months };
  }, [dated]);
  const pct = (v: number) => range ? ((v - range.start) / (range.end - range.start)) * 100 : 0;

  const del = async (i: any) => {
    if (!(await confirm({ title: t('"{n}" verwijderen?', { n: i.name }), confirmLabel: t('Verwijderen'), danger: true }))) return;
    await api.del(ctx.apiPath(`/e/initiatives/${i.id}`)); await invalidate(); toast({ kind: 'success', text: t('Verwijderd') });
  };
  const fmtMonth = (d: Date) => d.toLocaleDateString(getLocale() === 'en' ? 'en-GB' : 'nl-NL', { month: 'short', year: d.getMonth() === 0 ? '2-digit' : undefined });

  return (
    <div>
      <PageHeader title={t('Initiatieven & roadmap')} description={t('Projecten, migraties en vervangingen: wanneer gebeurt wat, en welke applicaties raakt het?')}
        actions={ctx.canEdit && <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({})}>{t('Initiatief')}</Button>} />
      {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.isLoading ? <SkeletonRows /> : !items.length ? (
        <Card><EmptyState icon={<CalendarRange className="h-6 w-6" />} title={t('Nog geen initiatieven')}
          action={ctx.canEdit && <Button variant="primary" onClick={() => setEdit({})}>{t('Eerste initiatief')}</Button>}>{t('Plan vervangingen en migraties en koppel ze aan applicaties. Zo ontstaat vanzelf een roadmap.')}</EmptyState></Card>
      ) : (<>
        {range && (
          <Card title={t('Roadmap')} className="mb-6">
            <div className="overflow-x-auto">
              <div className="min-w-[720px]">
                <div className="relative ml-48 flex h-6 border-b border-slate-200 text-[11px] text-slate-500 dark:border-slate-700">
                  {range.months.map((m) => <div key={m.getTime()} className="absolute border-l border-slate-200 pl-1 dark:border-slate-700" style={{ left: `${pct(m.getTime())}%` }}>{fmtMonth(m)}</div>)}
                </div>
                <ul className="relative">
                  <div className="pointer-events-none absolute bottom-0 top-0 z-10 ml-48 w-[calc(100%-12rem)]" aria-hidden>
                    <div className="absolute bottom-0 top-0 border-l-2 border-red-500/70" style={{ left: `${pct(Date.now())}%` }}><span className="absolute -top-0.5 left-1 text-[10px] font-semibold text-red-600 dark:text-red-400">{t('vandaag')}</span></div>
                  </div>
                  {dated.map((i) => (
                    <li key={i.id} className="flex h-10 items-center border-b border-slate-100 dark:border-slate-800">
                      <button className="w-48 shrink-0 truncate pr-3 text-left text-sm font-medium hover:underline" onClick={() => ctx.canEdit && setEdit(i)}>{i.name}</button>
                      <div className="relative h-full flex-1">
                        <div className={`absolute top-2.5 h-5 rounded ${BAR[i.status]} text-[11px] leading-5 text-white`} title={`${i.name}: ${date(i.start_date)} – ${date(i.end_date)} (${lbl(INIT_STATUS, i.status)})`}
                          style={{ left: `${pct(ms(i.start_date))}%`, width: `max(${pct(ms(i.end_date)) - pct(ms(i.start_date))}%, 6px)` }}>
                          <span className="truncate px-2">{lbl(INIT_STATUS, i.status)}</span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          {items.map((i) => (
            <Card key={i.id} title={<span className="flex items-center gap-2">{i.name}<Badge tone={STATUS_TONE[i.status]}>{lbl(INIT_STATUS, i.status)}</Badge></span>}
              action={ctx.canEdit && <span className="flex gap-1"><button aria-label={t('Bewerken')} className="rounded p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => setEdit(i)}><Pencil className="h-4 w-4" /></button>
                <button aria-label={t('Verwijderen')} className="rounded p-1.5 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950" onClick={() => del(i)}><Trash2 className="h-4 w-4" /></button></span>}>
              {i.description && <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">{i.description}</p>}
              <p className="text-sm text-slate-600 dark:text-slate-400">{date(i.start_date)} – {date(i.end_date)}{i.budget ? ` · ${t('budget')} ${eur(i.budget)}` : ''}{i.owner_name ? ` · ${i.owner_name}` : ''}</p>
              {i.applications.length > 0 && <ul className="mt-3 flex flex-wrap gap-1.5">{i.applications.map((a: any) => <li key={a.application_id}><Link to={ctx.path(`/applications/${a.application_id}`)}><Badge tone="blue">{lbl(IMPACT, a.impact)}: {a.name}</Badge></Link></li>)}</ul>}
            </Card>
          ))}
        </div>
      </>)}
      {edit && <InitiativeModal row={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function InitiativeModal({ row, onClose }: { row: any; onClose: () => void }) {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const invalidate = useInvalidateTenant();
  const apps = useQuery({ queryKey: ['t', ctx.apiPath(''), '/applications', 'picker'], queryFn: () => api.get<any>(ctx.apiPath('/applications?limit=1000')) });
  const [f, setF] = useState({ name: row.name ?? '', description: row.description ?? '', status: row.status ?? 'proposed', start_date: row.start_date ?? '', end_date: row.end_date ?? '', budget: row.budget ?? '', owner_id: row.owner_id ?? null });
  const [links, setLinks] = useState<{ application_id: string; impact: string }[]>((row.applications ?? []).map((a: any) => ({ application_id: a.application_id, impact: a.impact })));
  const [pick, setPick] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const appName = (id: string) => apps.data?.items.find((a: any) => a.id === id)?.name ?? row.applications?.find((a: any) => a.application_id === id)?.name ?? '…';
  const save = async () => {
    if (!f.name.trim()) { setErrors({ name: t('Naam is verplicht') }); return; }
    if (f.start_date && f.end_date && f.end_date < f.start_date) { setErrors({ end_date: t('Einddatum ligt vóór de startdatum') }); return; }
    setBusy(true);
    const body = { ...f, name: f.name.trim(), description: f.description || null, start_date: f.start_date || null, end_date: f.end_date || null, budget: f.budget === '' ? null : Number(String(f.budget).replace(',', '.')), applications: links };
    try {
      if (row.id) await api.patch(ctx.apiPath(`/e/initiatives/${row.id}`), body); else await api.post(ctx.apiPath('/e/initiatives'), body);
      await invalidate(); toast({ kind: 'success', text: t('Opgeslagen') }); onClose();
    } catch (e: any) { setErrors(fieldErrors(e)); toast({ kind: 'error', text: e.message }); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} size="lg" title={row.id ? t('Initiatief bewerken') : t('Nieuw initiatief')}
      footer={<><Button onClick={onClose}>{t('Annuleren')}</Button><Button variant="primary" loading={busy} onClick={save}>{t('Opslaan')}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('Naam')} required error={errors.name} htmlFor="i-name" className="sm:col-span-2"><Input id="i-name" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={t('Omschrijving')} htmlFor="i-desc" className="sm:col-span-2"><Textarea id="i-desc" rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label={t('Status')} htmlFor="i-status"><Select id="i-status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} options={options(INIT_STATUS)} /></Field>
        <Field label={t('Trekker')} htmlFor="i-owner"><SearchSelect id="i-owner" options={ctx.members.map((m) => ({ value: m.id, label: m.name }))} value={f.owner_id} onChange={(v) => setF({ ...f, owner_id: v })} /></Field>
        <Field label={t('Start')} htmlFor="i-start"><Input id="i-start" type="date" value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></Field>
        <Field label={t('Einde')} error={errors.end_date} htmlFor="i-end"><Input id="i-end" type="date" value={f.end_date} onChange={(e) => setF({ ...f, end_date: e.target.value })} /></Field>
        <Field label={t('Budget (€)')} htmlFor="i-budget"><Input id="i-budget" inputMode="decimal" value={f.budget} onChange={(e) => setF({ ...f, budget: e.target.value.replace(/[^\d.,]/g, '') })} /></Field>
      </div>
      <div className="mt-6">
        <h3 className="mb-2 text-sm font-semibold">{t('Geraakte applicaties')}</h3>
        <ul className="mb-3 space-y-2">
          {links.map((l, idx) => (
            <li key={l.application_id} className="flex items-center gap-2">
              <span className="flex-1 truncate text-sm">{appName(l.application_id)}</span>
              <select aria-label={t('Impact')} className="input h-9 w-40 py-1" value={l.impact} onChange={(e) => setLinks(links.map((x, i) => (i === idx ? { ...x, impact: e.target.value } : x)))}>
                {Object.entries(IMPACT).map(([v, label]) => <option key={v} value={v}>{t(label)}</option>)}
              </select>
              <button aria-label={t('Verwijderen')} className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => setLinks(links.filter((_, i) => i !== idx))}><X className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <div className="flex-1"><SearchSelect options={(apps.data?.items ?? []).filter((a: any) => !links.some((l) => l.application_id === a.id)).map((a: any) => ({ value: a.id, label: a.name }))} value={pick} onChange={setPick} placeholder={t('Applicatie toevoegen…')} /></div>
          <Button disabled={!pick} onClick={() => { if (pick) { setLinks([...links, { application_id: pick, impact: 'change' }]); setPick(null); } }}>{t('Toevoegen')}</Button>
        </div>
      </div>
    </Modal>
  );
}
