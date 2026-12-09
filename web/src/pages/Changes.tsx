import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bot, Check, GitPullRequest, X } from 'lucide-react';
import { useT } from '../lib/i18n';
import { api } from '../lib/api';
import { useTenant, useInvalidateTenant } from '../lib/session';
import { dateTime } from '../lib/format';
import { CHANNEL, lbl } from '../lib/labels';
import { useCes } from '../components/Layout';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, SkeletonRows, Tabs, useToast } from '../components/ui';

const fmt = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : Array.isArray(v) ? (v.length ? v.join(', ') : '—') : typeof v === 'object' ? JSON.stringify(v) : String(v));

export default function Changes() {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const ces = useCes();
  const invalidate = useInvalidateTenant();
  const [status, setStatus] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const q = useQuery({ queryKey: ['t', ctx.apiPath(''), '/change-requests', status], queryFn: () => api.get<any[]>(ctx.apiPath(`/change-requests?status=${status}`)) });
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const decide = async (cr: any, decision: 'approve' | 'reject') => {
    setBusy(cr.id + decision);
    try {
      await api.post(ctx.apiPath(`/change-requests/${cr.id}/decide`), { decision, note: notes[cr.id] || undefined });
      await invalidate(); toast({ kind: 'success', text: decision === 'approve' ? t('Goedgekeurd en doorgevoerd') : t('Afgewezen') }); ces('review_change');
    } catch (e: any) { toast({ kind: 'error', text: e.message }); } finally { setBusy(null); }
  };

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={t('Wijzigingsvoorstellen')} description={t('Voorstellen van AI-assistenten (MCP) en de API. Niets wordt gewijzigd zonder akkoord van een mens.')} />
      <Tabs value={status} onChange={setStatus} tabs={[{ value: 'pending', label: t('Te beoordelen'), count: status === 'pending' ? q.data?.length : ctx.counts.pending_changes }, { value: 'approved', label: t('Goedgekeurd') }, { value: 'rejected', label: t('Afgewezen') }]} />
      {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.isLoading ? <SkeletonRows /> : !q.data?.length ? (
        <Card><EmptyState icon={<GitPullRequest className="h-6 w-6" />} title={status === 'pending' ? t('Niets te beoordelen') : t('Nog niets hier')}>
          {status === 'pending' ? t('Als Claude, ChatGPT of Copilot een wijziging voorstelt, verschijnt die hier.') : undefined}</EmptyState></Card>
      ) : (
        <ul className="space-y-4">
          {q.data.map((cr) => {
            const keys = Object.keys(cr.payload ?? {}).filter((k) => k !== 'version');
            return (
              <li key={cr.id} className="card">
                <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-3 dark:border-slate-800">
                  <Badge tone="violet"><Bot className="h-3 w-3" />{lbl(CHANNEL, cr.source)}{cr.client_name && ` · ${cr.client_name}`}</Badge>
                  <span className="font-semibold">{cr.action === 'create' ? t('Nieuwe applicatie: {n}', { n: cr.payload.name }) : <>{t('Wijziging op')} <Link className="link" to={ctx.path(`/applications/${cr.application_id}`)}>{cr.application_name}</Link></>}</span>
                  <span className="ml-auto text-xs text-slate-500">{t('door {n}', { n: cr.requested_by_name ?? '—' })} · {dateTime(cr.created_at)}</span>
                </div>
                <div className="px-5 py-4">
                  {cr.reason && <p className="mb-3 rounded-lg bg-slate-50 p-3 text-sm italic text-slate-700 dark:bg-slate-800/60 dark:text-slate-300">“{cr.reason}”</p>}
                  <table className="w-full text-sm">
                    <caption className="sr-only">{t('Voorgestelde wijzigingen')}</caption>
                    <thead className="text-left text-xs uppercase text-slate-500"><tr><th className="py-1.5 pr-4">{t('Veld')}</th>{cr.action === 'update' && <th className="py-1.5 pr-4">{t('Huidig')}</th>}<th className="py-1.5">{t('Voorstel')}</th></tr></thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {keys.map((k) => {
                        const cur = cr.current?.[k];
                        const changed = cr.action === 'create' || fmt(cur) !== fmt(cr.payload[k]);
                        return (
                          <tr key={k} className={changed ? '' : 'text-slate-400'}>
                            <td className="py-1.5 pr-4 font-mono text-xs">{k}</td>
                            {cr.action === 'update' && <td className="py-1.5 pr-4"><s className={changed ? 'text-red-700 dark:text-red-400' : 'no-underline'}>{fmt(cur)}</s></td>}
                            <td className={`py-1.5 ${changed ? 'font-medium text-emerald-700 dark:text-emerald-400' : ''}`}>{fmt(cr.payload[k])}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {status === 'pending' && ctx.canEdit ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-5 py-3 dark:border-slate-800">
                    <input className="input h-9 flex-1" placeholder={t('Toelichting (optioneel)')} aria-label={t('Toelichting')} value={notes[cr.id] ?? ''} onChange={(e) => setNotes({ ...notes, [cr.id]: e.target.value })} />
                    <Button variant="primary" icon={<Check className="h-4 w-4" />} loading={busy === cr.id + 'approve'} disabled={!!busy} onClick={() => decide(cr, 'approve')}>{t('Goedkeuren')}</Button>
                    <Button icon={<X className="h-4 w-4" />} loading={busy === cr.id + 'reject'} disabled={!!busy} onClick={() => decide(cr, 'reject')}>{t('Afwijzen')}</Button>
                  </div>
                ) : status !== 'pending' && (
                  <p className="border-t border-slate-100 px-5 py-3 text-sm text-slate-600 dark:border-slate-800 dark:text-slate-400">
                    {status === 'approved' ? t('Goedgekeurd door {n}', { n: cr.decided_by_name ?? '—' }) : t('Afgewezen door {n}', { n: cr.decided_by_name ?? '—' })} · {dateTime(cr.decided_at)}{cr.decision_note && ` — ${cr.decision_note}`}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
