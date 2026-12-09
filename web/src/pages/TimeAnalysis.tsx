import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Table2, ScatterChart, Target } from 'lucide-react';
import { useT } from '../lib/i18n';
import { api } from '../lib/api';
import { useTenant, useInvalidateTenant } from '../lib/session';
import { eur } from '../lib/format';
import { TIME, TIME_HELP, lbl } from '../lib/labels';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, SkeletonRows, toneFor, useToast } from '../components/ui';
import { useCes } from '../components/Layout';

const W = 560, H = 420, PAD = 44;
const sx = (v: number) => PAD + ((v - 0.5) / 5) * (W - PAD - 12);
const sy = (v: number) => H - PAD - ((v - 0.5) / 5) * (H - PAD - 12);
const QUADS = [
  { key: 'migrate', x0: 0.5, x1: 2.5, y0: 2.5, y1: 5.5 }, { key: 'invest', x0: 2.5, x1: 5.5, y0: 2.5, y1: 5.5 },
  { key: 'eliminate', x0: 0.5, x1: 2.5, y0: 0.5, y1: 2.5 }, { key: 'tolerate', x0: 2.5, x1: 5.5, y0: 0.5, y1: 2.5 },
] as const;
const QFILL: Record<string, string> = { invest: 'fill-emerald-500/[.07]', migrate: 'fill-amber-500/[.08]', eliminate: 'fill-red-500/[.07]', tolerate: 'fill-sky-500/[.07]' };

export default function TimeAnalysis() {
  const t = useT();
  const ctx = useTenant();
  const nav = useNavigate();
  const toast = useToast();
  const ces = useCes();
  const invalidate = useInvalidateTenant();
  const q = useQuery({ queryKey: ['t', ctx.apiPath(''), '/applications', 'time'], queryFn: () => api.get<any>(ctx.apiPath('/applications?limit=1000&lifecycle=idea,planned,development,production,phase_out')) });
  const [hover, setHover] = useState<any | null>(null);
  const [table, setTable] = useState(false);
  const [draft, setDraft] = useState<Record<string, { b?: string; tf?: string }>>({});
  const apps = q.data?.items ?? [];
  const assessed = apps.filter((a: any) => a.business_fit && a.technical_fit);
  const todo = apps.filter((a: any) => !a.business_fit || !a.technical_fit);

  // Deterministic spread of points sharing the same grid cell
  const points = useMemo(() => {
    const cells = new Map<string, any[]>();
    for (const a of assessed) { const k = `${a.technical_fit}:${a.business_fit}`; cells.set(k, [...(cells.get(k) ?? []), a]); }
    const out: any[] = [];
    for (const list of cells.values()) list.forEach((a, i) => {
      const n = list.length, ang = (i / Math.max(n, 1)) * Math.PI * 2, r = n > 1 ? Math.min(0.32, 0.1 + n * 0.025) : 0;
      out.push({ ...a, px: sx(a.technical_fit + Math.cos(ang) * r), py: sy(a.business_fit + Math.sin(ang) * r) });
    });
    return out;
  }, [assessed]);

  const saveFit = async (a: any) => {
    const d = draft[a.id] ?? {};
    const b = Number(d.b ?? a.business_fit), tf = Number(d.tf ?? a.technical_fit);
    if (!b || !tf) return;
    const tc = b >= 3 ? (tf >= 3 ? 'invest' : 'migrate') : tf >= 3 ? 'tolerate' : 'eliminate';
    try {
      await api.patch(ctx.apiPath(`/applications/${a.id}`), { business_fit: b, technical_fit: tf, time_class: a.time_class ?? tc });
      await invalidate(); toast({ kind: 'success', text: t('"{n}" beoordeeld: {x}', { n: a.name, x: lbl(TIME, a.time_class ?? tc) }) });
      if (todo.length <= 1) ces('time_assessment');
    } catch (e: any) { toast({ kind: 'error', text: e.message }); }
  };
  const fitSel = (a: any, key: 'b' | 'tf', label: string) => (
    <select aria-label={`${label} — ${a.name}`} className="input h-9 w-full py-1" value={draft[a.id]?.[key] ?? (key === 'b' ? a.business_fit : a.technical_fit) ?? ''}
      onChange={(e) => setDraft({ ...draft, [a.id]: { ...draft[a.id], [key]: e.target.value } })}>
      <option value="">—</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
    </select>
  );

  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return (
    <div>
      <PageHeader title={t('TIME-analyse')} description={t('Tolerate, Invest, Migrate, Eliminate: beoordeel elke applicatie op bedrijfswaarde en technische staat.')} />
      {q.isLoading ? <SkeletonRows /> : !apps.length ? <Card><EmptyState icon={<Target className="h-6 w-6" />} title={t('Nog geen applicaties om te beoordelen')}
        action={ctx.canEdit && <><Link to={ctx.path('/import')} className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-brand-700">{t('Excel/CSV importeren')}</Link>
          <Link to={ctx.path('/applications/new')} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">{t('Eén toevoegen')}</Link></>}>
        {t('Met TIME bepaal je per applicatie of je investeert, tolereert, migreert of uitfaseert. Je scoort bedrijfswaarde en technische staat; het kwadrant volgt vanzelf.')}</EmptyState></Card> : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
          <Card title={t('{n} van {m} beoordeeld', { n: assessed.length, m: apps.length })}
            action={<button type="button" onClick={() => setTable(!table)} aria-pressed={table} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800">{table ? <><ScatterChart className="h-3.5 w-3.5" />{t('Grafiek')}</> : <><Table2 className="h-3.5 w-3.5" />{t('Tabel')}</>}</button>}>
            {table ? (
              <table className="w-full text-sm">
                <caption className="sr-only">{t('TIME-analyse')}</caption>
                <thead className="text-left text-xs uppercase text-slate-500"><tr><th className="py-2">{t('Applicatie')}</th><th>{t('Bedrijfswaarde')}</th><th>{t('Techniek')}</th><th>TIME</th><th className="text-right">{t('Jaarkosten')}</th></tr></thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {assessed.map((a: any) => <tr key={a.id}><td className="py-1.5"><Link className="link" to={ctx.path(`/applications/${a.id}`)}>{a.name}</Link></td><td>{a.business_fit}</td><td>{a.technical_fit}</td>
                    <td>{a.time_class ? <Badge tone={toneFor.time(a.time_class)}>{lbl(TIME, a.time_class)}</Badge> : '—'}</td><td className="text-right tabular-nums">{eur(a.annual_cost)}</td></tr>)}
                </tbody>
              </table>
            ) : (
              <div className="relative">
                <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="group" aria-label={t('Spreidingsdiagram: technische staat (horizontaal) tegen bedrijfswaarde (verticaal)')}>
                  {QUADS.map((qd) => (
                    <g key={qd.key}>
                      <rect x={sx(qd.x0)} y={sy(qd.y1)} width={sx(qd.x1) - sx(qd.x0)} height={sy(qd.y0) - sy(qd.y1)} className={QFILL[qd.key]} />
                      <text x={(sx(qd.x0) + sx(qd.x1)) / 2} y={sy(qd.y1) + 18} textAnchor="middle" className="fill-slate-500 text-[12px] font-semibold uppercase tracking-wide dark:fill-slate-400">{lbl(TIME, qd.key)}</text>
                    </g>
                  ))}
                  {[1, 2, 3, 4, 5].map((v) => (
                    <g key={v}>
                      <line x1={sx(v)} x2={sx(v)} y1={sy(0.5)} y2={sy(5.5)} stroke="var(--viz-grid)" strokeDasharray="2 4" />
                      <line y1={sy(v)} y2={sy(v)} x1={sx(0.5)} x2={sx(5.5)} stroke="var(--viz-grid)" strokeDasharray="2 4" />
                      <text x={sx(v)} y={H - PAD + 18} textAnchor="middle" fontSize="11" fill="var(--viz-axis)">{v}</text>
                      <text x={PAD - 12} y={sy(v) + 4} textAnchor="end" fontSize="11" fill="var(--viz-axis)">{v}</text>
                    </g>
                  ))}
                  <line x1={sx(2.5)} x2={sx(2.5)} y1={sy(0.5)} y2={sy(5.5)} stroke="var(--viz-axis)" strokeOpacity=".5" />
                  <line y1={sy(2.5)} y2={sy(2.5)} x1={sx(0.5)} x2={sx(5.5)} stroke="var(--viz-axis)" strokeOpacity=".5" />
                  <text x={(sx(0.5) + sx(5.5)) / 2} y={H - 6} textAnchor="middle" fontSize="12" fill="var(--viz-axis)">{t('Technische staat →')}</text>
                  <text transform={`translate(12 ${(sy(0.5) + sy(5.5)) / 2}) rotate(-90)`} textAnchor="middle" fontSize="12" fill="var(--viz-axis)">{t('Bedrijfswaarde →')}</text>
                  {points.map((p) => (
                    <g key={p.id} tabIndex={0} role="link" aria-label={`${p.name}: ${lbl(TIME, p.time_class)}`} className="cursor-pointer outline-none"
                      onMouseEnter={() => setHover(p)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(p)} onBlur={() => setHover(null)}
                      onClick={() => nav(ctx.path(`/applications/${p.id}`))} onKeyDown={(e) => e.key === 'Enter' && nav(ctx.path(`/applications/${p.id}`))}>
                      <circle cx={p.px} cy={p.py} r={14} fill="transparent" />
                      <circle cx={p.px} cy={p.py} r={hover?.id === p.id ? 7 : 5.5} fill="var(--viz-1)" stroke="var(--viz-surface)" strokeWidth={2} />
                    </g>
                  ))}
                </svg>
                {hover && (
                  <div className="pointer-events-none absolute z-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900"
                    style={{ left: `${(hover.px / W) * 100}%`, top: `${(hover.py / H) * 100}%`, transform: 'translate(12px, -50%)' }}>
                    <p className="font-semibold">{hover.name}</p>
                    <p>{t('Bedrijfswaarde')} {hover.business_fit} · {t('Techniek')} {hover.technical_fit}</p>
                    <p>{hover.time_class ? lbl(TIME, hover.time_class) : t('Geen TIME-klasse')} · {eur(hover.annual_cost)}</p>
                  </div>
                )}
              </div>
            )}
            <dl className="mt-4 grid gap-2 text-xs sm:grid-cols-2">
              {(['invest', 'tolerate', 'migrate', 'eliminate'] as const).map((k) => <div key={k}><dt className="inline font-semibold">{lbl(TIME, k)}: </dt><dd className="inline text-slate-600 dark:text-slate-400">{lbl(TIME_HELP, k)}</dd></div>)}
            </dl>
          </Card>
          <Card title={t('Nog te beoordelen ({n})', { n: todo.length })} padded={false}>
            {!todo.length ? <p className="p-5 text-sm text-emerald-700 dark:text-emerald-400">{t('Alle applicaties zijn beoordeeld.')}</p> : (
              <ul className="max-h-[560px] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                {todo.slice(0, 50).map((a: any) => (
                  <li key={a.id} className="px-4 py-3">
                    <Link className="text-sm font-medium hover:underline" to={ctx.path(`/applications/${a.id}`)}>{a.name}</Link>
                    {ctx.canEdit && (
                      <div className="mt-2 grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                        <label className="text-xs text-slate-500">{t('Bedrijfswaarde')}{fitSel(a, 'b', t('Bedrijfswaarde'))}</label>
                        <label className="text-xs text-slate-500">{t('Techniek')}{fitSel(a, 'tf', t('Technische staat'))}</label>
                        <Button size="sm" variant="primary" disabled={!(draft[a.id]?.b ?? a.business_fit) || !(draft[a.id]?.tf ?? a.technical_fit)} onClick={() => saveFit(a)}>{t('Opslaan')}</Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500 dark:border-slate-800">{t('Schaal 1 (zeer laag) – 5 (uitstekend). De TIME-klasse wordt voorgesteld; aanpassen kan op de applicatiepagina.')}</p>
          </Card>
        </div>
      )}
    </div>
  );
}
