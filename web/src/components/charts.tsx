import { useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Table2, BarChart3 } from 'lucide-react';
import { useT } from '../lib/i18n';

/**
 * Horizontal magnitude bars (one series → one hue, no legend), value labels at bar ends,
 * hover tooltip, and a table toggle (relief for colour/contrast and screen readers).
 */
export function HBarChart<T extends Record<string, any>>({
  data, labelKey, valueKey, format, height, caption, extraCol,
}: {
  data: T[]; labelKey: keyof T & string; valueKey: keyof T & string; format: (n: number) => string; height?: number; caption: string;
  extraCol?: { header: string; cell: (r: T) => ReactNode };
}) {
  const t = useT();
  const [table, setTable] = useState(false);
  const rows = data.map((d) => ({ ...d, __v: Number(d[valueKey]) || 0 }));
  const h = height ?? Math.max(120, rows.length * 34 + 30);
  return (
    <div>
      <div className="mb-2 flex justify-end">
        <button type="button" onClick={() => setTable(!table)} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          aria-pressed={table}>
          {table ? <><BarChart3 className="h-3.5 w-3.5" />{t('Grafiek')}</> : <><Table2 className="h-3.5 w-3.5" />{t('Tabel')}</>}
        </button>
      </div>
      {table ? (
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((r, i) => (
              <tr key={i}><th scope="row" className="py-1.5 text-left font-normal">{String(r[labelKey])}</th>
                {extraCol && <td className="py-1.5 text-right text-slate-500">{extraCol.cell(r)}</td>}
                <td className="py-1.5 text-right tabular-nums">{format(r.__v)}</td></tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div role="img" aria-label={caption} style={{ height: h }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 72, bottom: 0, left: 0 }} barCategoryGap={6}>
              <CartesianGrid horizontal={false} stroke="var(--viz-grid)" />
              <XAxis type="number" hide domain={[0, 'dataMax']} />
              <YAxis type="category" dataKey={labelKey as any} width={150} tickLine={false} axisLine={false}
                tick={{ fill: 'var(--viz-axis)', fontSize: 12 }} tickFormatter={(v: string) => (v.length > 22 ? v.slice(0, 21) + '…' : v)} />
              <Tooltip cursor={{ fill: 'rgba(148,163,184,.12)' }} content={({ active, payload }) => active && payload?.length ? (
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900">
                  <div className="font-medium">{String(payload[0].payload[labelKey])}</div>
                  <div className="tabular-nums text-slate-600 dark:text-slate-300">{format(payload[0].payload.__v)}</div>
                  {extraCol && <div className="text-slate-500">{extraCol.cell(payload[0].payload)}</div>}
                </div>) : null} />
              <Bar dataKey="__v" fill="var(--viz-1)" radius={[0, 4, 4, 0]} maxBarSize={22} isAnimationActive={false}>
                <LabelList dataKey="__v" position="right" formatter={(v: any) => format(Number(v))} style={{ fill: 'var(--viz-text)', fontSize: 12 }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

/** Compact proportional distribution (stacked meter) with text legend — identity never by colour alone. */
export function Distribution({ items, total, onSelect }: { items: { key: string; label: string; value: number; className: string }[]; total: number; onSelect?: (key: string) => void }) {
  const t = useT();
  if (!total) return <p className="text-sm text-slate-500">{t('Nog geen gegevens')}</p>;
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={items.map((i) => `${i.label}: ${i.value}`).join(', ')}>
        {items.filter((i) => i.value > 0).map((i) => <div key={i.key} className={i.className} style={{ width: `${(i.value / total) * 100}%` }} title={`${i.label}: ${i.value}`} />)}
      </div>
      <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-4 gap-y-1.5 text-sm">
        {items.map((i) => (
          <li key={i.key}>
            <button type="button" disabled={!onSelect || !i.value} onClick={() => onSelect?.(i.key)}
              className="flex w-full items-center gap-2 rounded px-1 text-left enabled:hover:bg-slate-50 disabled:cursor-default dark:enabled:hover:bg-slate-800">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${i.className}`} aria-hidden />
              <span className="flex-1 leading-snug text-slate-700 dark:text-slate-300">{i.label}</span>
              <span className="tabular-nums text-slate-500">{i.value}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
