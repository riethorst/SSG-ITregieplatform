import { useState } from 'react';
import { Link } from 'react-router-dom';
import { GitMerge, Layers, PiggyBank, ThumbsDown } from 'lucide-react';
import { useT } from '../lib/i18n';
import { api } from '../lib/api';
import { useTenant, useTenantQuery, useInvalidateTenant } from '../lib/session';
import { eur, num } from '../lib/format';
import { LIFECYCLE, TIME, lbl } from '../lib/labels';
import { useCes } from '../components/Layout';
import { Badge, Button, Card, EmptyState, ErrorState, Modal, PageHeader, SkeletonRows, Stat, Tabs, toneFor, useToast } from '../components/ui';

export default function Harmonisation() {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const ces = useCes();
  const invalidate = useInvalidateTenant();
  const { data, isLoading, error, refetch } = useTenantQuery<any>('/harmonisation');
  const [tab, setTab] = useState<'overlap' | 'duplicates'>('overlap');
  const dismissKey = `rp-dup-dismissed-${ctx.tenant.id}`;
  const [dismissed, setDismissed] = useState<string[]>(() => JSON.parse(localStorage.getItem(dismissKey) ?? '[]'));
  const [merge, setMerge] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  const dups = (data?.duplicates ?? []).filter((d: any) => !dismissed.includes(`${d.a.id}:${d.b.id}`));
  const overlap = data?.overlap ?? [];
  const savings = overlap.reduce((s: number, o: any) => s + Number(o.savings_potential), 0);
  const dismiss = (d: any) => { const n = [...dismissed, `${d.a.id}:${d.b.id}`]; setDismissed(n); localStorage.setItem(dismissKey, JSON.stringify(n)); toast({ kind: 'info', text: t('Gemarkeerd als geen dubbeling') }); };
  const phaseOut = async (keep: any, drop: any) => {
    setBusy(true);
    try {
      await api.patch(ctx.apiPath(`/applications/${drop.id}`), { lifecycle: 'phase_out', time_class: 'eliminate', time_rationale: t('Dubbel met {n}; harmonisatie', { n: keep.name }) });
      await invalidate(); setMerge(null); toast({ kind: 'success', text: t('"{n}" gemarkeerd om uit te faseren', { n: drop.name }) }); ces('harmonise');
    } catch (e: any) { toast({ kind: 'error', text: e.message }); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader title={t('Overlap & dubbelingen')} description={t('Vind applicaties die hetzelfde doen en bepaal welke blijft. Hier zit doorgaans de grootste besparing.')} />
      {isLoading ? <SkeletonRows /> : (<>
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Stat label={t('Capabilities met overlap')} value={num(overlap.length)} icon={<Layers className="h-4 w-4" />} />
          <Stat label={t('Mogelijke dubbelingen')} value={num(dups.length)} icon={<GitMerge className="h-4 w-4" />} />
          <Stat label={t('Indicatief besparingspotentieel')} value={eur(savings, true)} hint={t('Kosten van overlappende applicaties naast de duurste per capability')} icon={<PiggyBank className="h-4 w-4" />} tone={savings > 0 ? 'good' : 'default'} />
        </div>
        <Tabs value={tab} onChange={setTab} tabs={[{ value: 'overlap', label: t('Overlap per capability'), count: overlap.length }, { value: 'duplicates', label: t('Dubbele namen'), count: dups.length }]} />
        {tab === 'overlap' && (overlap.length ? (
          <div className="space-y-4">
            {overlap.map((o: any) => (
              <Card key={o.id} title={<span>{o.name} <span className="font-normal text-slate-500">· {t('{n} applicaties', { n: o.n })}</span></span>}
                action={Number(o.savings_potential) > 0 && <Badge tone="green">{t('tot {x} per jaar', { x: eur(Number(o.savings_potential), true) })}</Badge>} padded={false}>
                <table className="w-full text-sm">
                  <caption className="sr-only">{o.name}</caption>
                  <thead className="text-left text-xs uppercase text-slate-500"><tr><th className="px-5 py-2">{t('Applicatie')}</th><th className="px-5 py-2">{t('Levenscyclus')}</th><th className="hidden px-5 py-2 md:table-cell">TIME</th><th className="hidden px-5 py-2 md:table-cell">{t('Leverancier')}</th><th className="px-5 py-2 text-right">{t('Gebruikers')}</th><th className="px-5 py-2 text-right">{t('Jaarkosten')}</th></tr></thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {o.applications.map((a: any) => (
                      <tr key={a.id}>
                        <td className="px-5 py-2"><Link className="link" to={ctx.path(`/applications/${a.id}`)}>{a.name}</Link></td>
                        <td className="px-5 py-2"><Badge tone={toneFor.lifecycle(a.lifecycle)}>{lbl(LIFECYCLE, a.lifecycle)}</Badge></td>
                        <td className="hidden px-5 py-2 md:table-cell">{a.time_class ? <Badge tone={toneFor.time(a.time_class)}>{lbl(TIME, a.time_class)}</Badge> : <span className="text-slate-400">—</span>}</td>
                        <td className="hidden px-5 py-2 md:table-cell">{a.vendor_name ?? '—'}</td>
                        <td className="px-5 py-2 text-right tabular-nums">{num(a.user_count)}</td>
                        <td className="px-5 py-2 text-right tabular-nums">{eur(a.annual_cost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            ))}
          </div>
        ) : <Card><EmptyState icon={<Layers className="h-6 w-6" />} title={t('Geen overlap gevonden')}>{t('Koppel applicaties aan capabilities om overlap zichtbaar te maken.')}</EmptyState></Card>)}
        {tab === 'duplicates' && (dups.length ? (
          <ul className="space-y-3">
            {dups.map((d: any) => (
              <li key={`${d.a.id}:${d.b.id}`} className="card flex flex-wrap items-center gap-3 p-4">
                <Link className="link font-medium" to={ctx.path(`/applications/${d.a.id}`)}>{d.a.name}</Link>
                <span className="text-slate-400">≈</span>
                <Link className="link font-medium" to={ctx.path(`/applications/${d.b.id}`)}>{d.b.name}</Link>
                <Badge tone={d.score >= 90 ? 'red' : 'amber'}>{d.reason === 'same_normalised_name' ? t('Zelfde naam') : t('{s}% gelijk', { s: d.score })}</Badge>
                {ctx.canEdit && <div className="ml-auto flex gap-2">
                  <Button size="sm" variant="primary" icon={<GitMerge className="h-4 w-4" />} onClick={() => setMerge(d)}>{t('Harmoniseren')}</Button>
                  <Button size="sm" variant="ghost" icon={<ThumbsDown className="h-4 w-4" />} onClick={() => dismiss(d)}>{t('Geen dubbeling')}</Button></div>}
              </li>
            ))}
          </ul>
        ) : <Card><EmptyState icon={<GitMerge className="h-6 w-6" />} title={t('Geen dubbele namen gevonden')}>{t('Mooi! Het register lijkt schoon.')}</EmptyState></Card>)}
      </>)}
      <Modal open={!!merge} onClose={() => setMerge(null)} title={t('Welke applicatie blijft?')}>
        {merge && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">{t('De andere wordt gemarkeerd als "Uitfaseren" met TIME-classificatie "Elimineren". Je kunt dit later altijd aanpassen.')}</p>
            {[[merge.a, merge.b], [merge.b, merge.a]].map(([keep, drop]) => (
              <button key={keep.id} disabled={busy} onClick={() => phaseOut(keep, drop)}
                className="flex w-full items-center justify-between rounded-lg border border-slate-200 p-3 text-left hover:border-brand-400 hover:bg-brand-50 dark:border-slate-700 dark:hover:bg-brand-950">
                <span><span className="font-medium">{t('Behoud {n}', { n: keep.name })}</span><span className="block text-xs text-slate-500">{t('{n} uitfaseren', { n: drop.name })}</span></span>
              </button>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
