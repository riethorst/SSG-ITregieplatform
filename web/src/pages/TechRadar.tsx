import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Cpu, Plus } from 'lucide-react';
import { useT } from '../lib/i18n';
import { api } from '../lib/api';
import { useTenant, useTenantQuery, useInvalidateTenant } from '../lib/session';
import { date, daysUntil } from '../lib/format';
import { COMPONENT_CAT, RADAR, RADAR_HELP, lbl } from '../lib/labels';
import { Badge, Card, EmptyState, ErrorState, PageHeader, SkeletonRows, toneFor, useToast } from '../components/ui';

const RINGS = ['adopt', 'trial', 'assess', 'hold', 'retire'] as const;

export default function TechRadar() {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const invalidate = useInvalidateTenant();
  const comps = useQuery({ queryKey: ['t', ctx.apiPath(''), '/e/components'], queryFn: () => api.get<any[]>(ctx.apiPath('/e/components')) });
  const risks = useTenantQuery<any>('/lifecycle');
  const move = async (c: any, radar: string) => {
    try { await api.patch(ctx.apiPath(`/e/components/${c.id}`), { radar }); await invalidate(); toast({ kind: 'success', text: t('"{n}" verplaatst naar {r}', { n: c.name, r: lbl(RADAR, radar) }) }); }
    catch (e: any) { toast({ kind: 'error', text: e.message }); }
  };
  if (comps.error) return <ErrorState error={comps.error} onRetry={() => comps.refetch()} />;
  const list = comps.data ?? [];
  return (
    <div>
      <PageHeader title={t('Tech-radar')} description={t('Welke technologie is standaard, welke onderzoeken we en wat bouwen we af? Inclusief end-of-life-risico\'s.')}
        actions={ctx.canEdit && <Link to={ctx.path('/components')} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"><Plus className="h-4 w-4" />{t('Technologie beheren')}</Link>} />
      {comps.isLoading ? <SkeletonRows /> : !list.length ? (
        <Card><EmptyState icon={<Cpu className="h-6 w-6" />} title={t('Nog geen technologie vastgelegd')}
          action={ctx.canEdit && <Link to={ctx.path('/components')} className="inline-flex h-10 items-center rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700">{t('Technologie toevoegen')}</Link>}>
          {t('Leg databases, platforms en frameworks vast en geef aan of ze standaard zijn of worden uitgefaseerd.')}</EmptyState></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-5">
          {RINGS.map((ring) => {
            const items = list.filter((c) => c.radar === ring);
            return (
              <section key={ring} aria-labelledby={`ring-${ring}`} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/40">
                <header className="mb-3"><h2 id={`ring-${ring}`} className="flex items-center gap-2 font-semibold"><Badge tone={toneFor.radar(ring)}>{lbl(RADAR, ring)}</Badge><span className="text-sm font-normal text-slate-500">{items.length}</span></h2>
                  <p className="mt-1 text-xs text-slate-500">{t(RADAR_HELP[ring])}</p></header>
                <ul className="space-y-2">
                  {items.map((c) => {
                    const d = daysUntil(c.end_of_life_date);
                    return (
                      <li key={c.id} className="rounded-lg border border-slate-200 bg-white p-2.5 text-sm dark:border-slate-700 dark:bg-slate-900">
                        <p className="font-medium">{c.name} <span className="font-normal text-slate-500">{c.version_label}</span></p>
                        <p className="text-xs text-slate-500">{lbl(COMPONENT_CAT, c.category)} · {t('{n} applicaties', { n: c.application_count })}</p>
                        {c.end_of_life_date && <p className={`mt-1 text-xs ${d !== null && d < 365 ? 'font-medium text-red-700 dark:text-red-400' : 'text-slate-500'}`}>EOL {date(c.end_of_life_date)}</p>}
                        {ctx.canEdit && (
                          <select aria-label={t('Radarstatus van {n}', { n: c.name })} value={c.radar} onChange={(e) => move(c, e.target.value)} className="mt-2 w-full rounded border border-slate-200 bg-transparent px-1.5 py-1 text-xs dark:border-slate-700">
                            {RINGS.map((r) => <option key={r} value={r}>{lbl(RADAR, r)}</option>)}
                          </select>
                        )}
                      </li>
                    );
                  })}
                  {!items.length && <li className="py-4 text-center text-xs text-slate-400">{t('Leeg')}</li>}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      <Card className="mt-6" padded={false} title={<span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-500" />{t('Levenscyclusrisico\'s (komende 12 maanden)')}</span>}>
        {risks.isLoading ? <SkeletonRows rows={3} /> : !risks.data || (!risks.data.applications.length && !risks.data.components.length) ? <p className="p-5 text-sm text-slate-500">{t('Geen end-of-life binnen 12 maanden. Goed bezig.')}</p> : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {risks.data.applications.map((a: any) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm"><Badge tone="blue">{t('Applicatie')}</Badge>
                <Link className="link font-medium" to={ctx.path(`/applications/${a.id}`)}>{a.name}</Link><span className="ml-auto text-slate-600 dark:text-slate-400">EOL {date(a.end_of_life_date)}</span></li>
            ))}
            {risks.data.components.map((c: any) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm"><Badge tone={toneFor.radar(c.radar)}>{lbl(RADAR, c.radar)}</Badge>
                <span className="font-medium">{c.name} {c.version_label}</span>
                <span className="text-slate-500">{t('gebruikt door')} {c.applications.length ? c.applications.map((a: any, i: number) => <span key={a.id}>{i > 0 && ', '}<Link className="link" to={ctx.path(`/applications/${a.id}`)}>{a.name}</Link></span>) : t('geen applicaties')}</span>
                {c.end_of_life_date && <span className="ml-auto text-slate-600 dark:text-slate-400">EOL {date(c.end_of_life_date)}</span>}</li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
