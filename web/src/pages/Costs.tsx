import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Euro, PiggyBank, TrendingDown } from 'lucide-react';
import { useT } from '../lib/i18n';
import { useTenant, useTenantQuery } from '../lib/session';
import { eur } from '../lib/format';
import { TIME, lbl } from '../lib/labels';
import { Card, ErrorState, PageHeader, SkeletonRows, Stat, Tabs } from '../components/ui';
import { HBarChart } from '../components/charts';

type View = 'byVendor' | 'byCapability' | 'byOrgUnit' | 'byTime';

export default function Costs() {
  const t = useT();
  const ctx = useTenant();
  const { data, isLoading, error, refetch } = useTenantQuery<any>('/costs');
  const [view, setView] = useState<View>('byVendor');
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  const rows = (data?.[view] ?? []).map((r: any) => ({ ...r, label: view === 'byTime' ? (r.label === 'unassessed' ? t('Nog niet beoordeeld') : lbl(TIME, r.label)) : r.label, cost: Number(r.cost) }));
  return (
    <div>
      <PageHeader title={t('Kosten')} description={t('Waar gaat het IT-budget naartoe, en waar zit ruimte om te besparen?')} />
      {isLoading || !data ? <SkeletonRows /> : (<>
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <Stat label={t('Totale jaarkosten')} value={eur(Number(data.total), true)} icon={<Euro className="h-4 w-4" />} hint={t('Van applicaties met bekende kosten')} />
          <Stat label={t('In "Migreren" en "Elimineren"')} value={eur(Number(data.migrate) + Number(data.eliminate), true)} icon={<TrendingDown className="h-4 w-4" />} to={ctx.path('/applications?time_class=eliminate')}
            hint={t('Elimineren: {e} · Migreren: {m}', { e: eur(Number(data.eliminate), true), m: eur(Number(data.migrate), true) })} />
          <Stat label={t('Besparingspotentieel overlap')} value={eur(Number(data.overlapSavings), true)} icon={<PiggyBank className="h-4 w-4" />} tone={data.overlapSavings > 0 ? 'good' : 'default'} to={ctx.path('/harmonisation')} hint={t('Indicatief; bij consolidatie per capability')} />
        </div>
        <Card>
          <Tabs value={view} onChange={setView} tabs={[{ value: 'byVendor', label: t('Per leverancier') }, { value: 'byCapability', label: t('Per capability') }, { value: 'byOrgUnit', label: t('Per afdeling') }, { value: 'byTime', label: t('Per TIME-klasse') }]} />
          {rows.length ? (
            <HBarChart data={rows} labelKey="label" valueKey="cost" format={(n) => eur(n, true)} caption={t('Jaarkosten')}
              extraCol={{ header: t('Applicaties'), cell: (r: any) => t('{n} applicaties', { n: r.n }) }} />
          ) : <p className="py-8 text-center text-sm text-slate-500">{t('Nog geen kosten vastgelegd. Vul jaarkosten in bij applicaties of importeer ze.')} <Link className="link" to={ctx.path('/import')}>{t('Importeren')}</Link></p>}
          {view !== 'byTime' && rows.length === 15 && <p className="mt-2 text-xs text-slate-500">{t('Top 15 weergegeven.')}</p>}
        </Card>
      </>)}
    </div>
  );
}
