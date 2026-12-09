import { useState } from 'react';
import { Megaphone, Plus } from 'lucide-react';
import { useT } from '../lib/i18n';
import { api } from '../lib/api';
import { useTenant, useTenantQuery, useInvalidateTenant } from '../lib/session';
import { date } from '../lib/format';
import { useCes } from '../components/Layout';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Modal, PageHeader, SkeletonRows, useConfirm, useToast } from '../components/ui';

export default function Campaigns() {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const confirm = useConfirm();
  const ces = useCes();
  const invalidate = useInvalidateTenant();
  const { data, isLoading, error, refetch } = useTenantQuery<any[]>('/campaigns');
  const [open, setOpen] = useState(false);
  const due = new Date(Date.now() + 21 * 864e5).toISOString().slice(0, 10);
  const [f, setF] = useState({ name: t('Verificatieronde {d}', { d: new Date().toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' }) }), due_date: due, scope: 'stale' });
  const [busy, setBusy] = useState(false);

  if (!ctx.isAdmin) return <p>{t('Alleen beheerders kunnen verificatierondes starten.')}</p>;
  const create = async () => {
    setBusy(true);
    try {
      const r = await api.post(ctx.apiPath('/campaigns'), { ...f, due_date: f.due_date || null });
      await invalidate(); setOpen(false);
      toast({ kind: 'success', text: t('{n} taken aangemaakt ({u} zonder eigenaar, die staan bij jou)', { n: r.tasks, u: r.unassigned }) });
      ces('start_campaign');
    } catch (e: any) { toast({ kind: 'error', text: e.message }); } finally { setBusy(false); }
  };
  const close = async (c: any) => {
    if (!(await confirm({ title: t('"{n}" afsluiten?', { n: c.name }), body: t('Openstaande taken worden verborgen.'), confirmLabel: t('Afsluiten') }))) return;
    await api.post(ctx.apiPath(`/campaigns/${c.id}/close`)); await invalidate(); toast({ kind: 'success', text: t('Campagne afgesloten') });
  };
  const SCOPES = [
    { value: 'stale', label: t('Niet recent geverifieerd'), desc: t('Applicaties die langer dan 6 maanden niet zijn bevestigd (aanbevolen)') },
    { value: 'critical', label: t('Kritieke applicaties'), desc: t('Hoog/kritiek of NIS2-kritiek') },
    { value: 'all', label: t('Alle applicaties'), desc: t('Volledige jaarlijkse controle') },
  ];

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t('Verificatie')} description={t('Laat eigenaren met één klik bevestigen dat hun gegevens kloppen. Zo blijft het register actueel zonder handwerk.')}
        actions={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>{t('Ronde starten')}</Button>} />
      {error ? <ErrorState error={error} onRetry={() => refetch()} /> : isLoading ? <SkeletonRows /> : !data?.length ? (
        <Card><EmptyState icon={<Megaphone className="h-6 w-6" />} title={t('Nog geen verificatierondes')} action={<Button variant="primary" onClick={() => setOpen(true)}>{t('Eerste ronde starten')}</Button>}>
          {t('Elke eigenaar krijgt een taak per applicatie. Applicaties zonder eigenaar komen bij jou terecht om een eigenaar toe te wijzen.')}</EmptyState></Card>
      ) : (
        <ul className="space-y-3">
          {data.map((c) => {
            const pct = c.total ? Math.round((c.done / c.total) * 100) : 0;
            return (
              <li key={c.id} className="card p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{c.name} {c.status === 'closed' && <Badge>{t('Afgesloten')}</Badge>}</p>
                    <p className="text-sm text-slate-500">{t('Gestart {d} door {n}', { d: date(c.created_at), n: c.created_by_name ?? '—' })}{c.due_date && ` · ${t('deadline {d}', { d: date(c.due_date) })}`}</p>
                  </div>
                  <div className="w-48">
                    <div className="flex justify-between text-xs"><span>{t('{d} van {n}', { d: c.done, n: c.total })}</span><span className="font-semibold tabular-nums">{pct}%</span></div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={c.name}>
                      <div className={`h-full rounded-full ${pct === 100 ? 'bg-emerald-500' : 'bg-brand-600'}`} style={{ width: `${pct}%` }} /></div>
                  </div>
                  {c.status !== 'closed' && <Button size="sm" variant="ghost" onClick={() => close(c)}>{t('Afsluiten')}</Button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={t('Verificatieronde starten')}
        footer={<><Button onClick={() => setOpen(false)}>{t('Annuleren')}</Button><Button variant="primary" loading={busy} disabled={!f.name.trim()} onClick={create}>{t('Starten')}</Button></>}>
        <div className="space-y-4">
          <Field label={t('Naam')} htmlFor="c-name"><Input id="c-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <fieldset>
            <legend className="label">{t('Welke applicaties?')}</legend>
            <div className="space-y-2">
              {SCOPES.map((s) => (
                <label key={s.value} className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${f.scope === s.value ? 'border-brand-500 bg-brand-50 dark:bg-brand-950' : 'border-slate-200 dark:border-slate-700'}`}>
                  <input type="radio" name="scope" value={s.value} checked={f.scope === s.value} onChange={() => setF({ ...f, scope: s.value })} className="mt-1" />
                  <span><span className="block text-sm font-medium">{s.label}</span><span className="text-xs text-slate-500">{s.desc}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          <Field label={t('Deadline')} htmlFor="c-due"><Input id="c-due" type="date" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} /></Field>
        </div>
      </Modal>
    </div>
  );
}
