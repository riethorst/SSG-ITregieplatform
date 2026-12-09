import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ScrollText } from 'lucide-react';
import { useT } from '../lib/i18n';
import { api } from '../lib/api';
import { useTenant } from '../lib/session';
import { dateTime } from '../lib/format';
import { CHANNEL, lbl } from '../lib/labels';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Select, SkeletonRows } from '../components/ui';

const fmt = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));

export default function Audit() {
  const t = useT();
  const ctx = useTenant();
  const [channel, setChannel] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const q = useInfiniteQuery({
    queryKey: ['t', ctx.apiPath(''), '/audit', channel],
    queryFn: ({ pageParam }) => api.get<any[]>(ctx.apiPath(`/audit?limit=100${channel ? `&channel=${channel}` : ''}${pageParam ? `&before=${pageParam}` : ''}`)),
    initialPageParam: 0 as number,
    getNextPageParam: (last) => (last.length === 100 ? last[last.length - 1].id : undefined),
  });
  const rows = q.data?.pages.flat() ?? [];
  return (
    <div>
      <PageHeader title={t('Audit-log')} description={t('Elke wijziging, door wie en via welk kanaal: web, API, MCP of AI-assistent. Onveranderbaar vastgelegd.')}
        actions={<div className="w-48"><label htmlFor="ch" className="sr-only">{t('Kanaal')}</label><Select id="ch" value={channel} onChange={(e) => setChannel(e.target.value)} placeholder={t('Alle kanalen')} options={Object.entries(CHANNEL).map(([v, l]) => ({ value: v, label: t(l) }))} /></div>} />
      <Card padded={false}>
        {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.isLoading ? <SkeletonRows /> : !rows.length ? <EmptyState icon={<ScrollText className="h-6 w-6" />} title={t('Nog geen gebeurtenissen')} /> : (
          <>
            <table className="w-full text-sm">
              <caption className="sr-only">{t('Audit-log')}</caption>
              <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                <tr><th className="px-4 py-2.5">{t('Tijdstip')}</th><th className="px-4 py-2.5">{t('Kanaal')}</th><th className="px-4 py-2.5">{t('Wie')}</th><th className="px-4 py-2.5">{t('Wat')}</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((r) => (
                  <Fragment key={r.id}>
                    <tr className={r.diff && Object.keys(r.diff).length ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50' : ''} onClick={() => setOpen(open === r.id ? null : r.id)}>
                      <td className="whitespace-nowrap px-4 py-2.5 text-slate-500"><time dateTime={r.created_at}>{dateTime(r.created_at)}</time></td>
                      <td className="px-4 py-2.5"><Badge tone={r.channel === 'mcp' || r.channel === 'ai' ? 'violet' : r.channel === 'api' ? 'blue' : 'slate'}>{lbl(CHANNEL, r.channel)}</Badge></td>
                      <td className="px-4 py-2.5 font-medium">{r.actor_label}</td>
                      <td className="px-4 py-2.5">
                        {r.entity_type === 'application' && r.entity_id && r.action !== 'delete' ? <Link className="link" to={ctx.path(`/applications/${r.entity_id}`)} onClick={(e) => e.stopPropagation()}>{r.summary}</Link> : r.summary}
                        {r.diff && Object.keys(r.diff).length > 0 && <button className="ml-2 text-xs text-brand-700 dark:text-brand-300" aria-expanded={open === r.id}>{open === r.id ? t('verberg details') : t('details')}</button>}
                      </td>
                    </tr>
                    {open === r.id && (
                      <tr><td colSpan={4} className="bg-slate-50 px-4 py-2 dark:bg-slate-900/60">
                        <ul className="space-y-0.5 text-xs">{Object.entries(r.diff).map(([k, d]: any) => <li key={k}><span className="font-mono">{k}</span>: <s className="text-slate-400">{fmt(d.from)}</s> → {fmt(d.to)}</li>)}</ul>
                      </td></tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
            {q.hasNextPage && <div className="border-t border-slate-100 p-3 text-center dark:border-slate-800"><Button loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>{t('Meer laden')}</Button></div>}
          </>
        )}
      </Card>
    </div>
  );
}
