import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, CheckCircle2, ListChecks, Pencil, PartyPopper, UserCheck, UserPlus, X } from 'lucide-react';
import { useT } from '../lib/i18n';
import { api } from '../lib/api';
import { useTenant, useInvalidateTenant, useMe } from '../lib/session';
import { date, relative } from '../lib/format';
import { LIFECYCLE, CRITICALITY, lbl } from '../lib/labels';
import { useCes } from '../components/Layout';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, SkeletonRows, Tabs, toneFor, useToast } from '../components/ui';
import { SearchSelect } from '../components/pickers';

export default function Tasks() {
  const t = useT();
  const ctx = useTenant();
  const { data: me } = useMe();
  const toast = useToast();
  const ces = useCes();
  const invalidate = useInvalidateTenant();
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [status, setStatus] = useState<'open' | 'done'>('open');
  const q = useQuery({ queryKey: ['t', ctx.apiPath(''), '/tasks', scope, status], queryFn: () => api.get<any[]>(ctx.apiPath(`/tasks?status=${status}${scope === 'all' ? '&all=true' : ''}`)) });
  const [busy, setBusy] = useState<string | null>(null);
  const [owner, setOwner] = useState<Record<string, string | null>>({});
  const tasks = q.data ?? [];
  const openCount = status === 'open' ? tasks.length : undefined;

  const act = async (task: any, kind: 'verify' | 'dismiss' | 'assign' | 'claim') => {
    setBusy(task.id + kind);
    try {
      if (kind === 'verify') await api.post(ctx.apiPath(`/applications/${task.application_id}/verify`));
      else if (kind === 'assign' || kind === 'claim') {
        await api.patch(ctx.apiPath(`/applications/${task.application_id}`), { business_owner_id: kind === 'claim' ? me?.user.id : owner[task.id] });
        await api.post(ctx.apiPath(`/tasks/${task.id}/status`), { status: 'done' });
      } else await api.post(ctx.apiPath(`/tasks/${task.id}/status`), { status: 'dismissed' });
      await invalidate();
      if (kind !== 'dismiss') {
        const left = tasks.filter((x) => x.id !== task.id).length;
        toast({ kind: 'success', text: left ? t('Gedaan. Nog {n} te gaan.', { n: left }) : t('Alle taken afgerond!') });
        if (left === 0 || tasks.length > 2) ces('complete_task');
      } else toast({ kind: 'info', text: t('Taak verborgen'), action: { label: t('Ongedaan maken'), onClick: async () => { await api.post(ctx.apiPath(`/tasks/${task.id}/status`), { status: 'open' }); invalidate(); } } });
    } catch (e: any) { toast({ kind: 'error', text: e.message }); } finally { setBusy(null); }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t('Mijn taken')} description={t('Bevestig of je applicaties nog kloppen. Eén klik per applicatie; aanpassen kan altijd.')} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs value={status} onChange={setStatus} tabs={[{ value: 'open', label: t('Open'), count: openCount }, { value: 'done', label: t('Afgerond') }]} />
        {ctx.isAdmin && (
          <div className="mb-5 inline-flex rounded-lg border border-slate-200 p-0.5 text-sm dark:border-slate-700" role="group" aria-label={t('Weergave')}>
            {(['mine', 'all'] as const).map((s) => <button key={s} aria-pressed={scope === s} onClick={() => setScope(s)} className={`rounded-md px-3 py-1.5 ${scope === s ? 'bg-brand-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>{s === 'mine' ? t('Van mij') : t('Iedereen')}</button>)}
          </div>
        )}
      </div>
      {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.isLoading ? <SkeletonRows /> : !tasks.length ? (
        <Card><EmptyState icon={status === 'open' ? <PartyPopper className="h-6 w-6" /> : <ListChecks className="h-6 w-6" />} title={status === 'open' ? t('Je bent helemaal bij!') : t('Nog niets afgerond')}>
          {status === 'open' ? t('Er staan geen taken voor je open. Nieuwe taken verschijnen hier als een verificatieronde start.') : undefined}
        </EmptyState></Card>
      ) : (
        <ul className="space-y-3">
          {tasks.map((task) => (
            <li key={task.id} className="card p-4">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={ctx.path(`/applications/${task.application_id}`)} className="font-semibold hover:text-brand-700 dark:hover:text-brand-300">{task.application_name}</Link>
                    {task.lifecycle && <Badge tone={toneFor.lifecycle(task.lifecycle)}>{lbl(LIFECYCLE, task.lifecycle)}</Badge>}
                    {task.criticality && <Badge tone={toneFor.criticality(task.criticality)}>{lbl(CRITICALITY, task.criticality)}</Badge>}
                  </div>
                  <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">{task.type === 'assign_owner' ? t('Deze applicatie heeft nog geen eigenaar. Wie is verantwoordelijk?') : task.short_description || task.title}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {task.campaign_name && <>{task.campaign_name} · </>}
                    {task.due_date && <>{t('Uiterlijk {d}', { d: date(task.due_date) })} · </>}
                    {task.last_verified_at ? t('Laatst geverifieerd {x}', { x: relative(task.last_verified_at) }) : t('Nog nooit geverifieerd')}
                    {scope === 'all' && <> · {task.assignee_name}</>}
                  </p>
                </div>
                {status === 'open' && (task.type === 'assign_owner' ? (
                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    {me?.user && <Button variant="primary" icon={<UserCheck className="h-4 w-4" />} loading={busy === task.id + 'claim'} onClick={() => act(task, 'claim')}>{t('Ik ben eigenaar')}</Button>}
                    <span className="text-xs text-slate-500">{t('of')}</span>
                    <div className="w-56"><SearchSelect options={ctx.members.map((m) => ({ value: m.id, label: m.name, hint: m.email }))} value={owner[task.id] ?? null} onChange={(v) => setOwner({ ...owner, [task.id]: v })} placeholder={t('Kies eigenaar…')} /></div>
                    <Button icon={<UserPlus className="h-4 w-4" />} disabled={!owner[task.id]} loading={busy === task.id + 'assign'} onClick={() => act(task, 'assign')}>{t('Toewijzen')}</Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="primary" icon={<BadgeCheck className="h-4 w-4" />} loading={busy === task.id + 'verify'} onClick={() => act(task, 'verify')}>{t('Klopt nog')}</Button>
                    <Link to={ctx.path(`/applications/${task.application_id}`)} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"><Pencil className="h-4 w-4" />{t('Aanpassen')}</Link>
                    <Button variant="ghost" aria-label={t('Niet voor mij')} title={t('Niet voor mij')} onClick={() => act(task, 'dismiss')}><X className="h-4 w-4" /></Button>
                  </div>
                ))}
                {status === 'done' && <span className="flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-4 w-4" />{relative(task.completed_at)}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
