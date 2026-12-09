import { clsx } from 'clsx';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { useT } from '../lib/i18n';

export type Opt = { value: string; label: string; hint?: string };

/** Accessible searchable combobox (single or multi). Keyboard: ↑/↓, Enter, Esc, Backspace removes last chip. */
export function SearchSelect({
  options, value, onChange, multiple, placeholder, id, invalid, allowClear = true, onCreate, disabled,
}: {
  options: Opt[]; value: string | string[] | null; onChange: (v: any) => void; multiple?: boolean; placeholder?: string; id?: string;
  invalid?: boolean; allowClear?: boolean; onCreate?: (label: string) => Promise<string | null>; disabled?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const selected = multiple ? (value as string[] | null) ?? [] : value ? [value as string] : [];
  const byValue = useMemo(() => new Map(options.map((o) => [o.value, o])), [options]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (s ? options.filter((o) => o.label.toLowerCase().includes(s) || o.hint?.toLowerCase().includes(s)) : options).slice(0, 80);
  }, [q, options]);
  const canCreate = !!onCreate && q.trim().length > 1 && !options.some((o) => o.label.toLowerCase() === q.trim().toLowerCase());
  const total = filtered.length + (canCreate ? 1 : 0);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);
  useEffect(() => setActive(0), [q, open]);

  const pick = async (o: Opt | 'create') => {
    let v: string | null;
    if (o === 'create') { v = await onCreate!(q.trim()); if (!v) return; } else v = o.value;
    if (multiple) onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);
    else { onChange(v); setOpen(false); }
    setQ('');
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, total - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter') { if (open && total) { e.preventDefault(); pick(active < filtered.length ? filtered[active] : 'create'); } }
    else if (e.key === 'Escape') { if (open) { e.stopPropagation(); setOpen(false); } }
    else if (e.key === 'Backspace' && !q && multiple && selected.length) onChange(selected.slice(0, -1));
  };

  const single = !multiple && selected[0] ? byValue.get(selected[0]) : undefined;
  return (
    <div ref={ref} className="relative">
      <div className={clsx('input flex min-h-[38px] flex-wrap items-center gap-1 py-1 pr-8', invalid && 'input-error', disabled && 'bg-slate-100 dark:bg-slate-800')}
        onClick={() => { if (!disabled) { setOpen(true); inputRef.current?.focus(); } }}>
        {multiple && selected.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-1.5 py-0.5 text-xs font-medium text-brand-800 dark:bg-brand-950 dark:text-brand-200">
            {byValue.get(v)?.label ?? v}
            {!disabled && <button type="button" aria-label={t('{x} verwijderen', { x: byValue.get(v)?.label ?? v })} onClick={(e) => { e.stopPropagation(); onChange(selected.filter((x) => x !== v)); }}><X className="h-3 w-3" /></button>}
          </span>
        ))}
        <input ref={inputRef} id={id} role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list" disabled={disabled}
          aria-activedescendant={open && total ? `${listId}-${active}` : undefined}
          className="min-w-[80px] flex-1 border-0 bg-transparent p-0.5 text-sm outline-none focus:ring-0"
          placeholder={single ? single.label : selected.length ? '' : placeholder ?? t('Zoek of kies…')}
          value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKey} />
      </div>
      {!multiple && single && allowClear && !disabled
        ? <button type="button" aria-label={t('Wissen')} onClick={() => onChange(null)} className="absolute right-2 top-2.5 text-slate-400 hover:text-slate-700"><X className="h-4 w-4" /></button>
        : <ChevronDown className="pointer-events-none absolute right-2 top-2.5 h-4 w-4 text-slate-400" aria-hidden />}
      {open && !disabled && (
        <ul id={listId} role="listbox" aria-multiselectable={multiple || undefined}
          className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg dark:border-slate-700 dark:bg-slate-900">
          {filtered.map((o, i) => (
            <li key={o.value} id={`${listId}-${i}`} role="option" aria-selected={selected.includes(o.value)}
              onMouseDown={(e) => { e.preventDefault(); pick(o); }} onMouseEnter={() => setActive(i)}
              className={clsx('flex cursor-pointer items-center gap-2 px-3 py-1.5', i === active && 'bg-slate-100 dark:bg-slate-800')}>
              <span className="w-4">{selected.includes(o.value) && <Check className="h-4 w-4 text-brand-600" />}</span>
              <span className="flex-1 truncate">{o.label}</span>
              {o.hint && <span className="truncate text-xs text-slate-500">{o.hint}</span>}
            </li>
          ))}
          {canCreate && (
            <li id={`${listId}-${filtered.length}`} role="option" aria-selected={false} onMouseDown={(e) => { e.preventDefault(); pick('create'); }}
              className={clsx('cursor-pointer px-3 py-1.5 text-brand-700 dark:text-brand-300', active === filtered.length && 'bg-slate-100 dark:bg-slate-800')}>
              {t('+ "{x}" toevoegen', { x: q.trim() })}
            </li>
          )}
          {!total && <li className="px-3 py-2 text-slate-500">{t('Geen resultaten')}</li>}
        </ul>
      )}
    </div>
  );
}

/** Indent tree-shaped options (capabilities, org units) by parent depth. */
export function treeOptions(items: { id: string; name: string; parent_id: string | null; code?: string | null }[]): Opt[] {
  const children = new Map<string | null, typeof items>();
  for (const i of items) children.set(i.parent_id, [...(children.get(i.parent_id) ?? []), i]);
  const ids = new Set(items.map((i) => i.id));
  const out: Opt[] = [];
  const walk = (pid: string | null, depth: number) => {
    for (const c of children.get(pid) ?? []) {
      out.push({ value: c.id, label: `${'  '.repeat(depth)}${depth ? '└ ' : ''}${c.name}`, hint: c.code ?? undefined });
      walk(c.id, depth + 1);
    }
  };
  walk(null, 0);
  // orphans (parent not visible)
  for (const i of items) if (i.parent_id && !ids.has(i.parent_id) && !out.some((o) => o.value === i.id)) out.push({ value: i.id, label: i.name });
  return out;
}
