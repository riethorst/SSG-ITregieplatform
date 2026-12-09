import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useState } from 'react';
import { AppWindow, CalendarClock, CheckCircle2, Circle, GitMerge, ListChecks, Sparkles, Upload, UserPlus, Wand2, ShieldCheck, Bot, Plus } from 'lucide-react';
import { useT } from '../lib/i18n';
import { useTenant, useTenantQuery, useInvalidateTenant, useMe } from '../lib/session';
import { api } from '../lib/api';
import { eur, num, date, relative, daysUntil } from '../lib/format';
import { LIFECYCLE, TIME, QUALITY_MISSING, CHANNEL, lbl } from '../lib/labels';
import { Badge, Button, Card, ErrorState, PageHeader, QualityRing, Skeleton, Stat, useToast } from '../components/ui';
import { Distribution } from '../components/charts';

const LC_CLASS: Record<string, string> = { idea: 'bg-slate-300 dark:bg-slate-600', planned: 'bg-sky-300 dark:bg-sky-700', development: 'bg-brand-400', production: 'bg-emerald-500', phase_out: 'bg-amber-500', unknown: 'bg-slate-200' };
const TIME_CLASS: Record<string, string> = { invest: 'bg-emerald-500', tolerate: 'bg-brand-500', migrate: 'bg-amber-500', eliminate: 'bg-red-500', unknown: 'bg-slate-300 dark:bg-slate-600' };

function Onboarding({ empty }: { empty: boolean }) {
  const t = useT();
  const ctx = useTenant();
  const nav = useNavigate();
  const toast = useToast();
  const inv = useInvalidateTenant();
  const [busy, setBusy] = useState(false);
  const steps = [
    { done: !empty, label: t('Breng je applicaties binnen'), desc: t('Upload je bestaande Excel- of CSV-lijst; kolommen worden automatisch herkend.'), to: ctx.path('/import'), icon: <Upload className="h-4 w-4" />, cta: t('Importeren') },
    { done: ctx.members.length > 1, label: t('Nodig collega\'s uit'), desc: t('Applicatie-eigenaren houden hun eigen gegevens actueel.'), to: ctx.path('/settings?tab=members'), icon: <UserPlus className="h-4 w-4" />, cta: t('Uitnodigen'), admin: true },
    { done: ctx.counts.ai_connections > 0, label: t('Koppel je AI-assistent'), desc: t('Stel vragen vanuit Claude, ChatGPT of Copilot via MCP.'), to: ctx.path('/settings?tab=integrations'), icon: <Bot className="h-4 w-4" />, cta: t('Koppelen'), admin: true },
    { done: ctx.tenant.require_mfa, label: t('Beveilig toegang'), desc: t('Verplicht MFA of stel single sign-on (SSO) in.'), to: ctx.path('/settings?tab=security'), icon: <ShieldCheck className="h-4 w-4" />, cta: t('Instellen'), admin: true },
  ].filter((s) => !s.admin || ctx.isAdmin);
  const doneCount = steps.filter((s) => s.done).length;
  const loadDemo = async () => {
    setBusy(true);
    try { await api.post(ctx.apiPath('/demo-data')); await inv(); toast({ kind: 'success', text: t('Voorbeelddata geladen') }); nav(ctx.path('')); }
    catch (e: any) { toast({ kind: 'error', text: e.message }); } finally { setBusy(false); }
  };
  return (
    <Card className="mb-6" title={<span className="flex items-center gap-2"><Wand2 className="h-4 w-4 text-brand-600" />{t('Aan de slag — {d} van {n} klaar', { d: doneCount, n: steps.length })}</span>}>
      <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="progressbar" aria-valuenow={doneCount} aria-valuemin={0} aria-valuemax={steps.length} aria-label={t('Voortgang')}>
        <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ol className="grid gap-3 md:grid-cols-2">
        {steps.map((s, i) => (
          <li key={i} className="flex items-start gap-3 rounded-lg border border-slate-100 p-3 dark:border-slate-800">
            {s.done ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-label={t('Klaar')} /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-300" aria-label={t('Nog te doen')} />}
            <div className="min-w-0 flex-1">
              <p className={s.done ? 'font-medium text-slate-500 line-through' : 'font-medium'}>{s.label}</p>
              <p className="text-sm text-slate-600 dark:text-slate-400">{s.desc}</p>
            </div>
            {!s.done && <Link to={s.to} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-brand-50 px-3 text-sm font-medium text-brand-800 hover:bg-brand-100 dark:bg-brand-950 dark:text-brand-200">{s.icon}{s.cta}</Link>}
          </li>
        ))}
      </ol>
      {empty && ctx.isAdmin && (
        <p className="mt-4 text-sm text-slate-600 dark:text-slate-400">
          {t('Eerst rondkijken?')} <button className="link" onClick={loadDemo} disabled={busy}>{busy ? t('Bezig…') : t('Laad voorbeelddata van een fictieve gemeente')}</button>
        </p>
      )}
    </Card>
  );
}

export default function Dashboard() {
  const t = useT();
  const ctx = useTenant();
  const { data: me } = useMe();
  const [sp] = useSearchParams();
  const { data: d, isLoading, error, refetch } = useTenantQuery<any>('/dashboard');
  const p = ctx.path;
  const empty = ctx.counts.applications === 0;
  const showOnboarding = empty || sp.get('welcome') === '1' || (ctx.isAdmin && (ctx.members.length < 2 || ctx.counts.ai_connections === 0) && ctx.counts.applications < 15);
  const first = me?.user.name?.split(' ')[0];

  return (
    <div>
      <PageHeader title={first ? t('Goedendag, {n}', { n: first }) : t('Overzicht')} description={t('De stand van je applicatielandschap in één oogopslag.')}
        actions={ctx.canEdit && <Link to={p('/applications/new')} className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-brand-700"><Plus className="h-4 w-4" />{t('Applicatie toevoegen')}</Link>} />
      {showOnboarding && <Onboarding empty={empty} />}
      {error ? <ErrorState error={error} onRetry={() => refetch()} /> : isLoading || !d ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label={t('Applicaties')} value={num(d.totals.applications)} hint={d.totals.retired ? t('+ {n} uitgefaseerd', { n: d.totals.retired }) : undefined} icon={<AppWindow className="h-4 w-4" />} to={p('/applications')} />
            <Stat label={t('Gem. datakwaliteit')} value={`${d.totals.avgQuality}%`} tone={d.totals.avgQuality >= 80 ? 'good' : d.totals.avgQuality >= 50 ? 'warn' : 'bad'} hint={t('Doel: 80% of hoger')} to={p('/applications?sort=quality')} />
            <Stat label={t('Mijn open taken')} value={num(d.totals.myOpenTasks)} icon={<ListChecks className="h-4 w-4" />} tone={d.totals.myOpenTasks ? 'warn' : 'default'} to={p('/tasks')} />
            <Stat label={t('Jaarkosten')} value={eur(d.totals.totalCost, true)} hint={t('Bekende licentie- en beheerkosten')} to={p('/costs')} />
            <Stat label={t('Niet recent geverifieerd')} value={num(d.totals.stale)} hint={t('Langer dan 6 maanden')} tone={d.totals.stale ? 'warn' : 'good'} to={p('/applications?stale=true')} />
            <Stat label={t('Zonder eigenaar')} value={num(d.totals.noOwner)} tone={d.totals.noOwner ? 'bad' : 'good'} to={p('/applications?owner=none')} />
            <Stat label={t('Mogelijke dubbelingen')} value={num(d.totals.duplicateCandidates)} icon={<GitMerge className="h-4 w-4" />} to={p('/harmonisation')} />
            <Stat label={t('Wijzigingsvoorstellen')} value={num(d.totals.pendingChanges)} hint={t('Wachten op beoordeling')} icon={<Sparkles className="h-4 w-4" />} to={p('/changes')} />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-3">
            <Card title={t('Levenscyclus')}>
              <Distribution total={d.totals.applications}
                items={['production', 'development', 'planned', 'idea', 'phase_out'].map((k) => ({ key: k, label: lbl(LIFECYCLE, k), value: d.byLifecycle[k] ?? 0, className: LC_CLASS[k] }))} />
            </Card>
            <Card title={t('TIME-classificatie')} action={<Link to={p('/time')} className="text-sm link">{t('Analyse')}</Link>}>
              <Distribution total={d.totals.applications}
                items={[...['invest', 'tolerate', 'migrate', 'eliminate'].map((k) => ({ key: k, label: lbl(TIME, k), value: d.byTime[k] ?? 0, className: TIME_CLASS[k] })),
                  { key: 'unknown', label: t('Nog niet beoordeeld'), value: d.byTime.unknown ?? 0, className: TIME_CLASS.unknown }]} />
            </Card>
            <Card title={t('Datakwaliteit')}>
              <Distribution total={d.totals.applications} items={[
                { key: 'high', label: t('Goed (≥ 80%)'), value: d.qualityBuckets.high, className: 'bg-emerald-500' },
                { key: 'mid', label: t('Matig (50–79%)'), value: d.qualityBuckets.mid, className: 'bg-amber-500' },
                { key: 'low', label: t('Onvoldoende (< 50%)'), value: d.qualityBuckets.low, className: 'bg-red-500' },
              ]} />
            </Card>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card title={t('Laagste datakwaliteit')} padded={false} action={<Link to={p('/applications?sort=quality')} className="text-sm link">{t('Alles')}</Link>}>
              {d.worstQuality.length ? (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {d.worstQuality.map((a: any) => (
                    <li key={a.id}>
                      <Link to={p(`/applications/${a.id}`)} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <QualityRing value={a.quality} />
                        <div className="min-w-0 flex-1"><p className="truncate font-medium">{a.name}</p>
                          <p className="truncate text-xs text-slate-500">{t('Ontbreekt')}: {a.missing.slice(0, 4).map((m: string) => lbl(QUALITY_MISSING, m)).join(', ')}</p></div>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="p-5 text-sm text-slate-500">{t('Nog geen applicaties.')}</p>}
            </Card>
            <Card title={<span className="flex items-center gap-2"><CalendarClock className="h-4 w-4" />{t('Opzegtermijnen binnen 120 dagen')}</span>} padded={false} action={<Link to={p('/contracts')} className="text-sm link">{t('Contracten')}</Link>}>
              {d.upcomingNotices.length ? (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {d.upcomingNotices.map((c: any) => {
                    const days = daysUntil(c.notice_date) ?? 0;
                    return (
                      <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-3">
                        <div className="min-w-0"><p className="truncate font-medium">{c.name}</p><p className="text-xs text-slate-500">{c.vendor_name ?? '—'} · {t('einddatum')} {date(c.end_date)}</p></div>
                        <Badge tone={days < 0 ? 'red' : days < 30 ? 'red' : days < 60 ? 'amber' : 'blue'}>
                          {days < 0 ? t('Opzegdatum verstreken') : t('Opzeggen vóór {d}', { d: date(c.notice_date) })}
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="p-5 text-sm text-slate-500">{t('Geen contracten met een opzegtermijn in de komende 120 dagen.')}</p>}
            </Card>
          </div>

          <Card className="mt-6" title={t('Recente activiteit')} padded={false} action={<Link to={p('/audit')} className="text-sm link">{t('Audit-log')}</Link>}>
            {d.recentActivity.length ? (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {d.recentActivity.map((a: any) => (
                  <li key={a.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                    <Badge tone={a.channel === 'mcp' || a.channel === 'ai' ? 'violet' : 'slate'}>{lbl(CHANNEL, a.channel)}</Badge>
                    <span className="min-w-0 flex-1 truncate"><strong className="font-medium">{a.actor_label}</strong> · {a.summary}</span>
                    <time className="shrink-0 text-xs text-slate-500" dateTime={a.created_at}>{relative(a.created_at)}</time>
                  </li>
                ))}
              </ul>
            ) : <p className="p-5 text-sm text-slate-500">{t('Nog geen activiteit.')}</p>}
          </Card>
        </>
      )}
    </div>
  );
}
