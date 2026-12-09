import { clsx } from 'clsx';
import { useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useT } from '../lib/i18n';

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number | null | undefined;
  className?: string;
  hideOnMobile?: boolean;
}

export function DataTable<T extends { id: string }>({
  rows, columns, rowHref, onRowClick, selectable, selected, onSelectedChange, empty, initialSort, dense, caption,
}: {
  rows: T[]; columns: Column<T>[]; rowHref?: (r: T) => string; onRowClick?: (r: T) => void; selectable?: boolean; selected?: Set<string>;
  onSelectedChange?: (s: Set<string>) => void; empty?: ReactNode; initialSort?: { key: string; dir: 'asc' | 'desc' }; dense?: boolean; caption?: string;
}) {
  const t = useT();
  const nav = useNavigate();
  const [sort, setSort] = useState(initialSort ?? null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = col.sortValue!(a), y = col.sortValue!(b);
      if (x === y) return 0; if (x === null || x === undefined) return 1; if (y === null || y === undefined) return -1;
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'nl', { numeric: true })) * dir;
    });
  }, [rows, sort, columns]);

  if (!rows.length && empty) return <>{empty}</>;
  const allSelected = !!selected && rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggleAll = () => onSelectedChange?.(allSelected ? new Set() : new Set(rows.map((r) => r.id)));
  const toggle = (id: string) => { const s = new Set(selected); s.has(id) ? s.delete(id) : s.add(id); onSelectedChange?.(s); };

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className="border-b border-slate-200 bg-slate-50/80 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
          <tr>
            {selectable && (
              <th scope="col" className="w-10 px-4 py-2.5">
                <input type="checkbox" aria-label={t('Alles selecteren')} checked={allSelected} onChange={toggleAll} className="h-4 w-4 rounded border-slate-300 text-brand-600" />
              </th>
            )}
            {columns.map((c) => (
              <th key={c.key} scope="col" aria-sort={sort?.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                className={clsx('px-4 py-2.5 font-semibold', c.hideOnMobile && 'hidden md:table-cell', c.className)}>
                {c.sortValue ? (
                  <button type="button" className="inline-flex items-center gap-1 uppercase hover:text-slate-900 dark:hover:text-white"
                    onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: c.key, dir: 'asc' }))}>
                    {c.header}
                    {sort?.key === c.key ? (sort.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : <ChevronsUpDown className="h-3 w-3 opacity-40" />}
                  </button>
                ) : c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {sorted.map((r) => (
            <tr key={r.id}
              className={clsx('group', (rowHref || onRowClick) && 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50', selected?.has(r.id) && 'bg-brand-50/60 dark:bg-brand-950/40')}
              onClick={(e) => {
                if (!rowHref && !onRowClick) return;
                const el = e.target as HTMLElement;
                if (el.closest('a,button,input,select,label')) return;
                if (onRowClick) onRowClick(r); else nav(rowHref!(r));
              }}>
              {selectable && (
                <td className="px-4 py-2.5">
                  <input type="checkbox" aria-label={t('Selecteren')} checked={selected?.has(r.id) ?? false} onChange={() => toggle(r.id)} className="h-4 w-4 rounded border-slate-300 text-brand-600" />
                </td>
              )}
              {columns.map((c) => (
                <td key={c.key} className={clsx('px-4', dense ? 'py-2' : 'py-3', c.hideOnMobile && 'hidden md:table-cell', c.className)}>{c.cell(r)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
