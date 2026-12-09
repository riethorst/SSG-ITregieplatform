import { clsx } from 'clsx';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { NavLink, Link, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard, ListChecks, AppWindow, Building2, FileText, Cpu, Network, Layers, Users2, GitMerge, Radar, Target, CalendarRange,
  Euro, ShieldCheck, Sparkles, GitPullRequest, Settings, Search, Menu, X, ChevronDown, LogOut, Moon, Sun, Monitor, Languages, UserCircle2,
  Upload, ScrollText, Megaphone, ServerCog, Check,
} from 'lucide-react';
import { useT, useI18n } from '../lib/i18n';
import { useMe, useTenant } from '../lib/session';
import { api } from '../lib/api';
import { CommandPalette } from './CommandPalette';
import { Button, IconButton } from './ui';

type NavItem = { to: string; label: string; icon: ReactNode; badge?: number; minRole?: 'editor' | 'admin' };

export function applyTheme(theme: string) {
  localStorage.setItem('rp-theme', theme);
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}

// ---------- CES micro-survey ----------
const CesCtx = createContext<(taskKey: string) => void>(() => {});
export const useCes = () => useContext(CesCtx);
function CesPrompt({ taskKey, onDone }: { taskKey: string; onDone: () => void }) {
  const t = useT();
  const { apiPath } = useTenant();
  const [score, setScore] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [sent, setSent] = useState(false);
  const submit = async (s: number, c?: string) => {
    await api.post(apiPath('/ces'), { task_key: taskKey, score: s, comment: c || undefined }).catch(() => {});
    setSent(true); setTimeout(onDone, 1500);
  };
  return (
    <div role="dialog" aria-label={t('Korte vraag')} className="fixed bottom-4 left-4 z-40 w-[calc(100%-2rem)] max-w-sm rounded-xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-700 dark:bg-slate-900">
      {sent ? <p className="flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400"><Check className="h-4 w-4" />{t('Bedankt! Hiermee maken we het product beter.')}</p> : (
        <>
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-medium">{t('Hoe makkelijk was het om dit te doen?')}</p>
            <button aria-label={t('Overslaan')} onClick={onDone} className="text-slate-400 hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
          <div className="mt-3 grid grid-cols-10 gap-1" role="radiogroup" aria-label={t('Score 1 (erg moeilijk) tot 10 (heel makkelijk)')}>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button key={n} role="radio" aria-checked={score === n} onClick={() => { setScore(n); if (n >= 9) submit(n); }}
                className={clsx('h-8 rounded-md text-sm font-medium tabular-nums ring-1 ring-inset', score === n ? 'bg-brand-600 text-white ring-brand-600' : 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800')}>{n}</button>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-slate-500"><span>{t('Erg moeilijk')}</span><span>{t('Heel makkelijk')}</span></div>
          {score !== null && score < 9 && (
            <div className="mt-3 space-y-2">
              <label className="label" htmlFor="ces-comment">{t('Wat had het makkelijker gemaakt? (optioneel)')}</label>
              <textarea id="ces-comment" className="input min-h-[60px]" value={comment} onChange={(e) => setComment(e.target.value)} />
              <Button size="sm" variant="primary" onClick={() => submit(score, comment)}>{t('Versturen')}</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function TenantLayout() {
  const t = useT();
  const { locale, setLocale } = useI18n();
  const ctx = useTenant();
  const { data: me } = useMe();
  const nav = useNavigate();
  const qc = useQueryClient();
  const loc = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [menu, setMenu] = useState<'user' | 'tenant' | null>(null);
  const [ces, setCes] = useState<string | null>(null);
  const askCes = useCallback(async (key: string) => {
    try { const r = await api.get<{ due: boolean }>(ctx.apiPath(`/ces/due?task=${encodeURIComponent(key)}`)); if (r.due) setTimeout(() => setCes(key), 800); } catch { /* ignore */ }
  }, [ctx]);

  useEffect(() => { setMobileOpen(false); setMenu(null); }, [loc.pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen((o) => !o); }
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)) { e.preventDefault(); setPaletteOpen(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const p = ctx.path;
  const groups: { label: string; items: NavItem[] }[] = [
    { label: '', items: [
      { to: p(''), label: 'Overzicht', icon: <LayoutDashboard /> },
      { to: p('/tasks'), label: 'Mijn taken', icon: <ListChecks />, badge: ctx.counts.my_tasks },
    ] },
    { label: 'Register', items: [
      { to: p('/applications'), label: 'Applicaties', icon: <AppWindow /> },
      { to: p('/vendors'), label: 'Leveranciers', icon: <Building2 /> },
      { to: p('/contracts'), label: 'Contracten', icon: <FileText /> },
      { to: p('/components'), label: 'Technologie', icon: <Cpu /> },
    ] },
    { label: 'Structuur', items: [
      { to: p('/capabilities'), label: 'Capabilities', icon: <Layers /> },
      { to: p('/relations'), label: 'Koppelingen', icon: <Network /> },
      { to: p('/org-units'), label: 'Organisatie', icon: <Users2 /> },
    ] },
    { label: 'Harmonisatie', items: [
      { to: p('/harmonisation'), label: 'Overlap & dubbelingen', icon: <GitMerge /> },
      { to: p('/tech-radar'), label: 'Tech-radar', icon: <Radar /> },
    ] },
    { label: 'Portfolio', items: [
      { to: p('/time'), label: 'TIME-analyse', icon: <Target /> },
      { to: p('/initiatives'), label: 'Initiatieven & roadmap', icon: <CalendarRange /> },
      { to: p('/costs'), label: 'Kosten', icon: <Euro /> },
    ] },
    { label: 'Regie', items: [
      { to: p('/compliance'), label: 'Compliance', icon: <ShieldCheck /> },
      { to: p('/campaigns'), label: 'Verificatie', icon: <Megaphone />, minRole: 'admin' },
      { to: p('/changes'), label: 'Wijzigingsvoorstellen', icon: <GitPullRequest />, badge: ctx.counts.pending_changes },
      { to: p('/assistant'), label: 'AI-assistent', icon: <Sparkles /> },
    ] },
    { label: 'Beheer', items: [
      { to: p('/import'), label: 'Importeren', icon: <Upload />, minRole: 'editor' },
      { to: p('/audit'), label: 'Audit-log', icon: <ScrollText /> },
      { to: p('/settings'), label: 'Instellingen', icon: <Settings />, minRole: 'admin' },
    ] },
  ];
  const allowed = (i: NavItem) => !i.minRole || (i.minRole === 'editor' ? ctx.canEdit : ctx.isAdmin);

  const logout = async () => { await api.post('/api/auth/logout'); qc.clear(); nav('/login'); };
  const setTheme = (th: string) => { applyTheme(th); api.patch('/api/auth/me', { theme: th }).catch(() => {}); };
  const switchLocale = (l: 'nl' | 'en') => { setLocale(l); api.patch('/api/auth/me', { locale: l }).catch(() => {}); };

  const sidebar = (
    <nav aria-label={t('Hoofdnavigatie')} className="flex h-full flex-col">
      <div className="flex h-14 items-center gap-2 px-4">
        <Link to={p('')} className="flex items-center gap-2 font-semibold tracking-tight">
          <img src="/favicon.svg" alt="" className="h-7 w-7" />
          <span>IT Regieplatform</span>
        </Link>
      </div>
      <div className="relative px-3 pb-2">
        <button type="button" onClick={() => setMenu(menu === 'tenant' ? null : 'tenant')} aria-expanded={menu === 'tenant'}
          className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800">
          <span className="min-w-0"><span className="block truncate font-medium">{ctx.tenant.name}</span><span className="block text-xs text-slate-500">{t(ctx.role === 'owner' ? 'Eigenaar' : ctx.role === 'admin' ? 'Beheerder' : ctx.role === 'editor' ? 'Bewerker' : 'Lezer')}</span></span>
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
        </button>
        {menu === 'tenant' && (
          <div className="absolute left-3 right-3 z-30 mt-1 rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
            {me?.tenants.map((tn) => (
              <button key={tn.id} onClick={() => { setMenu(null); nav(`/t/${tn.slug}`); }} className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800">
                <span className="truncate">{tn.name}</span>{tn.slug === ctx.slug && <Check className="h-4 w-4 text-brand-600" />}
              </button>
            ))}
            <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
            <Link to="/select?new=1" className="block px-3 py-2 text-sm text-brand-700 hover:bg-slate-50 dark:text-brand-300 dark:hover:bg-slate-800">{t('+ Nieuwe organisatie')}</Link>
            {me?.user.is_platform_admin && <Link to="/platform" className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800"><ServerCog className="h-4 w-4" />{t('Platformbeheer')}</Link>}
          </div>
        )}
      </div>
      <div className="flex-1 overflow-y-auto px-3 pb-4">
        {groups.map((g) => {
          const items = g.items.filter(allowed);
          if (!items.length) return null;
          return (
            <div key={g.label} className="mt-3">
              {g.label && <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t(g.label)}</div>}
              <ul className="space-y-0.5">
                {items.map((i) => (
                  <li key={i.to}>
                    <NavLink to={i.to} end={i.to === p('')}
                      className={({ isActive }) => clsx('flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition-colors [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0',
                        isActive ? 'bg-brand-50 font-medium text-brand-800 dark:bg-brand-950 dark:text-brand-200' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')}>
                      {i.icon}<span className="flex-1 truncate">{t(i.label)}</span>
                      {!!i.badge && <span className="rounded-full bg-brand-600 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white">{i.badge}</span>}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </nav>
  );

  return (
    <CesCtx.Provider value={askCes}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">{t('Naar inhoud')}</a>
      <div className="flex min-h-screen">
        <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950 lg:block">{sidebar}</aside>
        {mobileOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} aria-hidden />
            <aside className="absolute inset-y-0 left-0 w-72 bg-slate-50 shadow-xl dark:bg-slate-950">{sidebar}</aside>
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
          <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-slate-200 bg-white/90 px-3 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90 sm:px-6">
            <IconButton label={t('Menu openen')} className="lg:hidden" onClick={() => setMobileOpen(true)}><Menu className="h-5 w-5" /></IconButton>
            <button type="button" onClick={() => setPaletteOpen(true)}
              className="flex h-9 flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-500 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 sm:max-w-md">
              <Search className="h-4 w-4" /><span className="flex-1 text-left">{t('Zoek applicaties, pagina\'s, acties…')}</span><span className="kbd hidden sm:inline">Ctrl K</span>
            </button>
            <div className="ml-auto flex items-center gap-1">
              <div className="relative">
                <button type="button" onClick={() => setMenu(menu === 'user' ? null : 'user')} aria-expanded={menu === 'user'}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800">
                  <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white">{me?.user.name?.slice(0, 1).toUpperCase()}</span>
                  <span className="sr-only text-sm font-medium md:not-sr-only">{me?.user.name}</span><span className="sr-only">{t('gebruikersmenu')}</span>
                  <ChevronDown className="hidden h-4 w-4 text-slate-400 md:block" />
                </button>
                {menu === 'user' && (
                  <div className="absolute right-0 z-30 mt-1 w-64 rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg dark:border-slate-700 dark:bg-slate-900">
                    <div className="border-b border-slate-100 px-3 py-2 dark:border-slate-800"><div className="font-medium">{me?.user.name}</div><div className="truncate text-xs text-slate-500">{me?.user.email}</div></div>
                    <Link to={`/account?back=${encodeURIComponent(loc.pathname)}`} className="flex items-center gap-2 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800"><UserCircle2 className="h-4 w-4" />{t('Account & beveiliging')}</Link>
                    <div className="flex items-center gap-1 px-3 py-2">
                      {([['light', Sun], ['dark', Moon], ['system', Monitor]] as const).map(([th, Icon]) => (
                        <button key={th} onClick={() => setTheme(th)} aria-label={t(th === 'light' ? 'Licht' : th === 'dark' ? 'Donker' : 'Systeem')} title={t(th === 'light' ? 'Licht' : th === 'dark' ? 'Donker' : 'Systeem')}
                          className={clsx('flex h-8 flex-1 items-center justify-center rounded-md ring-1 ring-inset ring-slate-200 dark:ring-slate-700', (localStorage.getItem('rp-theme') ?? 'system') === th && 'bg-slate-100 dark:bg-slate-800')}><Icon className="h-4 w-4" /></button>
                      ))}
                    </div>
                    <button onClick={() => switchLocale(locale === 'nl' ? 'en' : 'nl')} className="flex w-full items-center gap-2 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800"><Languages className="h-4 w-4" />{locale === 'nl' ? 'English' : 'Nederlands'}</button>
                    <button onClick={logout} className="flex w-full items-center gap-2 border-t border-slate-100 px-3 py-2 text-red-700 hover:bg-slate-50 dark:border-slate-800 dark:text-red-400 dark:hover:bg-slate-800"><LogOut className="h-4 w-4" />{t('Uitloggen')}</button>
                  </div>
                )}
              </div>
            </div>
          </header>
          <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8" onClick={() => menu && setMenu(null)}>
            <Outlet />
          </main>
        </div>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} groups={groups.map((g) => ({ ...g, items: g.items.filter(allowed) }))} />
      {ces && <CesPrompt taskKey={ces} onDone={() => setCes(null)} />}
    </CesCtx.Provider>
  );
}
