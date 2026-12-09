import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertOctagon, AlertTriangle, Bot, Download, Lock, ShieldCheck, UserX } from 'lucide-react';
import { useT } from '../lib/i18n';
import { useTenant, useTenantQuery } from '../lib/session';
import { BIO, PERSONAL, DPA, AI_RISK, CRITICALITY, HOSTING, lbl } from '../lib/labels';
import { Badge, Card, EmptyState, ErrorState, PageHeader, SkeletonRows, Stat, Tabs, toneFor, type Tone } from '../components/ui';
import { DataTable, type Column } from '../components/DataTable';

type Tab = 'issues' | 'bio' | 'privacy' | 'ai';
const SEV: Record<string, { tone: Tone; label: string }> = { critical: { tone: 'red', label: 'Kritiek' }, high: { tone: 'red', label: 'Hoog' }, medium: { tone: 'amber', label: 'Middel' } };
const ISSUE: Record<string, string> = {
  dpa_missing: 'Persoonsgegevens zonder verwerkersovereenkomst', nis2_unclassified: 'NIS2-kritiek zonder BIO-classificatie',
  ai_unclassified: 'AI-systeem zonder risicoklasse', ai_prohibited: 'AI-systeem in verboden risicoklasse', critical_no_owner: 'Kritieke applicatie zonder eigenaar',
};

export default function Compliance() {
  const t = useT();
  const ctx = useTenant();
  const { data, isLoading, error, refetch } = useTenantQuery<any>('/compliance');
  const [tab, setTab] = useState<Tab>('issues');
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  const s = data?.summary;
  const name: Column<any> = { key: 'name', header: t('Applicatie'), sortValue: (a) => a.name.toLowerCase(), cell: (a) => <Link className="link font-medium" to={ctx.path(`/applications/${a.id}`)}>{a.name}</Link> };
  const owner: Column<any> = { key: 'owner', header: t('Eigenaar'), hideOnMobile: true, sortValue: (a) => a.business_owner_name, cell: (a) => a.business_owner_name ?? <Badge tone="amber">{t('Geen')}</Badge> };
  const cols: Record<Exclude<Tab, 'issues'>, Column<any>[]> = {
    bio: [name,
      { key: 'bio', header: 'BIO', sortValue: (a) => a.bio_level ?? 'z', cell: (a) => a.bio_level ? <Badge tone="blue">{lbl(BIO, a.bio_level)}</Badge> : <Badge tone="amber">{t('Niet geclassificeerd')}</Badge> },
      { key: 'nis2', header: 'NIS2', sortValue: (a) => (a.nis2_critical ? 0 : 1), cell: (a) => a.nis2_critical ? <Badge tone="red">{t('Kritiek')}</Badge> : '—' },
      { key: 'crit', header: t('Kritikaliteit'), hideOnMobile: true, sortValue: (a) => a.criticality, cell: (a) => a.criticality ? <Badge tone={toneFor.criticality(a.criticality)}>{lbl(CRITICALITY, a.criticality)}</Badge> : '—' }, owner],
    privacy: [name,
      { key: 'pd', header: t('Persoonsgegevens'), sortValue: (a) => a.personal_data, cell: (a) => <Badge tone={a.personal_data === 'special' ? 'red' : 'amber'}>{lbl(PERSONAL, a.personal_data)}</Badge> },
      { key: 'dpa', header: t('Verwerkersovereenkomst'), sortValue: (a) => a.dpa_status ?? 'z', cell: (a) => <Badge tone={a.dpa_status === 'yes' ? 'green' : a.dpa_status === 'na' ? 'slate' : 'red'}>{a.dpa_status ? lbl(DPA, a.dpa_status) : t('Onbekend')}</Badge> },
      { key: 'host', header: t('Hosting'), hideOnMobile: true, cell: (a) => lbl(HOSTING, a.hosting) },
      { key: 'vendor', header: t('Leverancier'), hideOnMobile: true, cell: (a) => a.vendor_name ?? '—' }, owner],
    ai: [name,
      { key: 'risk', header: t('Risicoklasse (AI Act)'), sortValue: (a) => a.ai_risk_class ?? 'z', cell: (a) => a.ai_risk_class ? <Badge tone={a.ai_risk_class === 'high' || a.ai_risk_class === 'prohibited' ? 'red' : a.ai_risk_class === 'limited' ? 'amber' : 'green'}>{lbl(AI_RISK, a.ai_risk_class)}</Badge> : <Badge tone="amber">{t('Nog niet bepaald')}</Badge> },
      { key: 'purpose', header: t('Doel'), hideOnMobile: true, cell: (a) => <span className="line-clamp-2 text-slate-600 dark:text-slate-400">{a.ai_purpose ?? '—'}</span> }, owner],
  };

  return (
    <div>
      <PageHeader title={t('Compliance')} description={t('BIO, NIS2/Cyberbeveiligingswet, AVG en AI Act: wat is op orde en wat vraagt actie?')}
        actions={<>
          <a href={ctx.apiPath('/export?format=csv&kind=algoritmeregister')} download className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"><Download className="h-4 w-4" />{t('Algoritmeregister (CSV)')}</a>
          <a href={ctx.apiPath('/export?format=csv')} download className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"><Download className="h-4 w-4" />{t('Volledig register')}</a>
        </>} />
      {isLoading || !s ? <SkeletonRows /> : (<>
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label={t('Openstaande bevindingen')} value={data.issues.length} tone={data.issues.length ? 'bad' : 'good'} icon={<AlertTriangle className="h-4 w-4" />} />
          <Stat label={t('Zonder BIO-classificatie')} value={s.bioUnclassified} hint={t('{n} NIS2-kritiek', { n: s.nis2Critical })} tone={s.bioUnclassified ? 'warn' : 'good'} icon={<Lock className="h-4 w-4" />} />
          <Stat label={t('Persoonsgegevens zonder VWO')} value={s.personalDataNoDpa} hint={t('{n} met persoonsgegevens · {u} onbekend', { n: s.personalData, u: s.personalDataUnknown })} tone={s.personalDataNoDpa ? 'bad' : 'good'} icon={<UserX className="h-4 w-4" />} />
          <Stat label={t('AI-systemen')} value={s.aiSystems} hint={t('{h} hoog risico · {u} niet bepaald', { h: s.aiHighRisk, u: s.aiUnclassified })} tone={s.aiUnclassified ? 'warn' : 'default'} icon={<Bot className="h-4 w-4" />} />
        </div>
        <Tabs value={tab} onChange={setTab} tabs={[
          { value: 'issues', label: t('Bevindingen'), count: data.issues.length }, { value: 'bio', label: 'BIO & NIS2', count: data.bio.length },
          { value: 'privacy', label: t('Privacy (AVG)'), count: data.privacy.length }, { value: 'ai', label: t('AI & algoritmen'), count: data.ai.length }]} />
        {tab === 'issues' ? (
          <Card padded={false}>
            {data.issues.length ? (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.issues.sort((a: any, b: any) => ['critical', 'high', 'medium'].indexOf(a.severity) - ['critical', 'high', 'medium'].indexOf(b.severity)).map((i: any, idx: number) => (
                  <li key={idx}>
                    <Link to={ctx.path(`/applications/${i.application.id}`)} className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      {i.severity === 'critical' ? <AlertOctagon className="h-5 w-5 text-red-600" aria-hidden /> : <AlertTriangle className={`h-5 w-5 ${i.severity === 'high' ? 'text-red-500' : 'text-amber-500'}`} aria-hidden />}
                      <Badge tone={SEV[i.severity].tone}>{t(SEV[i.severity].label)}</Badge>
                      <span className="font-medium">{i.application.name}</span>
                      <span className="text-sm text-slate-600 dark:text-slate-400">{t(ISSUE[i.type] ?? i.type)}</span>
                      <span className="ml-auto text-sm text-brand-700 dark:text-brand-300">{t('Oplossen')} →</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <EmptyState icon={<ShieldCheck className="h-6 w-6" />} title={t('Geen openstaande bevindingen')}>{t('Alle gecontroleerde regels zijn op orde.')}</EmptyState>}
          </Card>
        ) : (
          <Card padded={false}><DataTable rows={data[tab]} columns={cols[tab]} caption={tab} rowHref={(a) => ctx.path(`/applications/${a.id}`)}
            empty={<EmptyState title={tab === 'ai' ? t('Geen AI-systemen geregistreerd') : tab === 'privacy' ? t('Geen applicaties met persoonsgegevens') : t('Geen applicaties')}>
              {tab === 'ai' ? t('Markeer applicaties als AI-systeem om ze hier en in het Algoritmeregister-export te zien.') : undefined}</EmptyState>} /></Card>
        )}
      </>)}
    </div>
  );
}
