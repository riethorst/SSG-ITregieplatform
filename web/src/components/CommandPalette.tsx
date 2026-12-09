import { clsx } from 'clsx';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { AppWindow, CornerDownLeft, Plus, Search, Upload, Megaphone } from 'lucide-react';
import { useT } from '../lib/i18n';
import { useTenant } from '../lib/session';
import { api } from '../lib/api';

type Item = { id: string; label: string; hint?: string; icon: ReactNode; to: string; group: string };

export function CommandPalette({ open, onClose, groups }: { open: boolean; onClose: () => void; groups: { label: string; items: { to: string; label: string; icon: ReactNode }[] }[] }) {
  const t = useT();
  const nav = useNavigate();
  const { apiPath, path, canEdit, isAdmin } = useTenant();
  const [q, setQ] = useState('');
  const [apps, setApps] = useState<any[]>([]);
  const [active, setActive] = useState(0);
  const [searching, setSearching] = useState(false);
  const [pendingEnter, setPendingEnter] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (open) { setQ(''); setActive(0); setTimeout(() => inputRef.current?.focus(), 10); } }, [open]);
  useEffect(() => {
    if (!open || q.trim().length < 1) { setApps((a) => (a.length ? [] : a)); setSearching(false); return; }
    setSearching(true);
    let live = true;
    const h = setTimeout(() => api.get(apiPath(`/applications?q=${encodeURIComponent(q)}&limit=8`))
      .then((r) => { if (live) setApps(r.items); }).catch(() => { if (live) setApps([]); }).finally(() => { if (live) setSearching(false); }), 120);
    return () => { live = false; clearTimeout(h); };
  }, [q, open, apiPath]);

  const items: Item[] = useMemo(() => {
    const ql = q.toLowerCase();
    const actions: Item[] = [
      ...(canEdit ? [{ id: 'new-app', label: t('Nieuwe applicatie'), icon: <Plus />, to: path('/applications/new'), group: t('Acties') },
        { id: 'import', label: t('Importeren uit Excel/CSV'), icon: <Upload />, to: path('/import'), group: t('Acties') }] : []),
      ...(isAdmin ? [{ id: 'campaign', label: t('Verificatiecampagne starten'), icon: <Megaphone />, to: path('/campaigns?new=1'), group: t('Acties') }] : []),
    ];
    const pages: Item[] = groups.flatMap((g) => g.items.map((i) => ({ id: i.to, label: t(i.label), hint: g.label ? t(g.label) : undefined, icon: i.icon, to: i.to, group: t('Pagina\'s') })));
    const appItems: Item[] = apps.map((a) => ({ id: a.id, label: a.name, hint: a.vendor_name ?? a.short_description ?? '', icon: <AppWindow />, to: path(`/applications/${a.id}`), group: t('Applicaties') }));
    const match = (i: Item) => !ql || i.label.toLowerCase().includes(ql) || i.hint?.toLowerCase().includes(ql);
    return [...appItems, ...actions.filter(match), ...pages.filter(match)].slice(0, 20);
  }, [q, apps, groups, t, path, canEdit, isAdmin]);

  useEffect(() => setActive(0), [items.length]);
  const go = (i?: Item) => { if (!i) return; setPendingEnter(false); onClose(); nav(i.to); };
  // Enter pressed while the application search is still running: wait for the results (fast typists).
  useEffect(() => { if (pendingEnter && !searching) go(items[0]); }, [pendingEnter, searching]); // eslint-disable-line
  useEffect(() => { if (!open) setPendingEnter(false); }, [open]);
  if (!open) return null;
  let lastGroup = '';
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]" onKeyDown={(e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
      if (e.key === 'Enter') { e.preventDefault(); if (searching && active === 0) setPendingEnter(true); else go(items[active]); }
    }}>
      <div className="absolute inset-0 bg-slate-900/50" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label={t('Zoeken')} className="relative w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-slate-900">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 dark:border-slate-800">
          <Search className="h-5 w-5 text-slate-400" aria-hidden />
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Zoek een applicatie, pagina of actie…')}
            role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-activedescendant={items[active] ? `cmd-${active}` : undefined}
            className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-slate-400" />
          <span className="kbd">Esc</span>
        </div>
        <ul id="cmd-list" role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
          {!items.length && <li className="px-3 py-8 text-center text-sm text-slate-500">{t('Niets gevonden voor “{q}”', { q })}</li>}
          {items.map((i, idx) => {
            const header = i.group !== lastGroup ? (lastGroup = i.group) : null;
            return (
              <li key={i.id + idx} role="presentation">
                {header && <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{header}</div>}
                <div id={`cmd-${idx}`} role="option" aria-selected={idx === active} onMouseEnter={() => setActive(idx)} onClick={() => go(i)}
                  className={clsx('flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm [&>svg]:h-4 [&>svg]:w-4 [&>svg]:text-slate-400', idx === active && 'bg-brand-50 dark:bg-brand-950')}>
                  {i.icon}<span className="flex-1 truncate font-medium">{i.label}</span>
                  {i.hint && <span className="truncate text-xs text-slate-500">{i.hint}</span>}
                  {idx === active && <CornerDownLeft className="h-3.5 w-3.5 text-slate-400" />}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>, document.body);
}
