import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AppWindow, Download, Filter, Plus, Search, Trash2, Upload, X, CheckCircle2, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useT } from '../lib/i18n';
import { api, qs } from '../lib/api';
import { useTenant, useInvalidateTenant } from '../lib/session';
import { eur } from '../lib/format';
import { LIFECYCLE, CRITICALITY, HOSTING, TIME, PERSONAL, lbl, options } from '../lib/labels';
import { Badge, Button, Card, EmptyState, ErrorState, Modal, PageHeader, QualityRing, Select, SkeletonRows, toneFor, useConfirm, useToast, Field } from '../components/ui';
import { DataTable, type Column } from '../components/DataTable';
import { SearchSelect, treeOptions } from '../components/pickers';

const FILTER_KEYS = ['lifecycle', 'criticality', 'hosting', 'time_class', 'vendor_id', 'capability_id', 'org_unit_id', 'personal_data', 'is_ai_system', 'nis2_critical', 'stale', 'quality_below', 'owner', 'tag'] as const;

function useDebounced<T>(v: T, ms = 250) {
  const [x, setX] = useState(v);
  useEffect(() => { const h = setTimeout(() => setX(v), ms); return () => clearTimeout(h); }, [v, ms]);
  return x;
}

export default function Applications() {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidateTenant();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState(sp.get('q') ?? '');
  const dq = useDebounced(q);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = useState(false);
  const [bulk, setBulk] = useState<null | 'edit'>(null);
  const trash = sp.get('deleted') === 'true';

  useEffect(() => { const n = new URLSearchParams(sp); dq ? n.set('q', dq) : n.delete('q'); setSp(n, { replace: true }); }, [dq]); // eslint-disable-line
  const params: Record<string, string | undefined> = Object.fromEntries(FILTER_KEYS.map((k) => [k, sp.get(k) ?? undefined]));
  const ownerNone = params.owner === 'none';
  const query = { q: dq || undefined, ...params, owner: undefined, owner_id: params.owner && params.owner !== 'none' ? params.owner : undefined, deleted: trash ? 'true' : undefined, sort: sp.get('sort') === 'quality' ? 'quality' : undefined };
  const list = useQuery({ queryKey: ['t', ctx.apiPath(''), '/applications', query], queryFn: () => api.get<{ total: number; items: any[] }>(ctx.apiPath('/applications' + qs(query))), placeholderData: (prev) => prev });
  const items = useMemo(() => (list.data?.items ?? []).filter((a) => !ownerNone || !a.business_owner_id), [list.data, ownerNone]);
  const activeFilters = FILTER_KEYS.filter((k) => sp.get(k));

  const setFilter = (k: string, v: string | null) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n, { replace: true }); setSelected(new Set()); };
  const clearFilters = () => { const n = new URLSearchParams(); if (dq) n.set('q', dq); setSp(n, { replace: true }); };
  const memberOpts = ctx.members.map((m) => ({ value: m.id, label: m.name, hint: m.email }));
  const filterLabel = (k: string, v: string): string => {
    const name = (arr: { id: string; name: string }[]) => arr.find((x) => x.id === v)?.name ?? '…';
    switch (k) {
      case 'lifecycle': return `${t('Levenscyclus')}: ${v.split(',').map((x) => lbl(LIFECYCLE, x)).join(', ')}`;
      case 'criticality': return `${t('Kritikaliteit')}: ${v.split(',').map((x) => lbl(CRITICALITY, x)).join(', ')}`;
      case 'hosting': return `${t('Hosting')}: ${lbl(HOSTING, v)}`;
      case 'time_class': return `TIME: ${lbl(TIME, v)}`;
      case 'vendor_id': return `${t('Leverancier')}: ${name(ctx.vendors)}`;
      case 'capability_id': return `${t('Capability')}: ${name(ctx.capabilities)}`;
      case 'org_unit_id': return `${t('Afdeling')}: ${name(ctx.org_units)}`;
      case 'personal_data': return `${t('Persoonsgegevens')}: ${lbl(PERSONAL, v)}`;
      case 'is_ai_system': return v === 'true' ? t('AI-systemen') : t('Geen AI-systemen');
      case 'nis2_critical': return t('NIS2-kritiek');
      case 'stale': return t('Niet recent geverifieerd');
      case 'quality_below': return t('Kwaliteit onder {n}%', { n: v });
      case 'owner': return v === 'none' ? t('Zonder eigenaar') : `${t('Eigenaar')}: ${ctx.members.find((m) => m.id === v)?.name ?? '…'}`;
      case 'tag': return `${t('Tag')}: ${v}`;
      default: return v;
    }
  };

  const runBulk = async (action: 'verify' | 'delete', ids = [...selected]) => {
    if (action === 'delete' && !(await confirm({ title: t('{n} applicaties verwijderen?', { n: ids.length }), body: t('Je kunt dit direct ongedaan maken of later herstellen vanuit de prullenbak.'), confirmLabel: t('Verwijderen'), danger: true }))) return;
    try {
      await api.post(ctx.apiPath('/applications/bulk'), { ids, action });
      await invalidate(); setSelected(new Set());
      toast({ kind: 'success', text: action === 'verify' ? t('{n} applicaties geverifieerd', { n: ids.length }) : t('{n} applicaties verwijderd', { n: ids.length }),
        action: action === 'delete' ? { label: t('Ongedaan maken'), onClick: async () => { for (const id of ids) await api.post(ctx.apiPath(`/applications/${id}/restore`)); invalidate(); } } : undefined });
    } catch (e: any) { toast({ kind: 'error', text: e.message }); }
  };
  const restore = async (id: string) => { await api.post(ctx.apiPath(`/applications/${id}/restore`)); invalidate(); toast({ kind: 'success', text: t('Applicatie hersteld') }); };

  const columns: Column<any>[] = [
    { key: 'quality', header: <span className="sr-only">{t('Kwaliteit')}</span>, cell: (a) => <QualityRing value={a.quality} />, sortValue: (a) => a.quality, className: 'w-14' },
    { key: 'name', header: t('Naam'), sortValue: (a) => a.name.toLowerCase(), cell: (a) => (
      <div className="min-w-[180px]"><Link to={ctx.path(`/applications/${a.id}`)} className="font-medium text-slate-900 hover:text-brand-700 dark:text-slate-100 dark:hover:text-brand-300">{a.name}</Link>
        {a.short_description && <p className="line-clamp-1 text-xs text-slate-500">{a.short_description}</p>}</div>) },
    { key: 'lifecycle', header: t('Levenscyclus'), sortValue: (a) => Object.keys(LIFECYCLE).indexOf(a.lifecycle), cell: (a) => <Badge tone={toneFor.lifecycle(a.lifecycle)}>{lbl(LIFECYCLE, a.lifecycle)}</Badge> },
    { key: 'criticality', header: t('Kritikaliteit'), hideOnMobile: true, sortValue: (a) => (a.criticality ? Object.keys(CRITICALITY).indexOf(a.criticality) : -1), cell: (a) => a.criticality ? <Badge tone={toneFor.criticality(a.criticality)}>{lbl(CRITICALITY, a.criticality)}</Badge> : <span className="text-slate-400">—</span> },
    { key: 'vendor', header: t('Leverancier'), hideOnMobile: true, sortValue: (a) => a.vendor_name?.toLowerCase(), cell: (a) => a.vendor_name ?? <span className="text-slate-400">—</span> },
    { key: 'owner', header: t('Eigenaar'), hideOnMobile: true, sortValue: (a) => a.business_owner_name?.toLowerCase(), cell: (a) => a.business_owner_name ?? <Badge tone="amber">{t('Geen')}</Badge> },
    { key: 'time', header: 'TIME', hideOnMobile: true, sortValue: (a) => a.time_class, cell: (a) => a.time_class ? <Badge tone={toneFor.time(a.time_class)}>{lbl(TIME, a.time_class)}</Badge> : <span className="text-slate-400">—</span> },
    { key: 'cost', header: t('Jaarkosten'), hideOnMobile: true, className: 'text-right', sortValue: (a) => a.annual_cost, cell: (a) => <span className="tabular-nums">{eur(a.annual_cost)}</span> },
    ...(trash ? [{ key: 'restore', header: '', cell: (a: any) => <Button size="sm" icon={<RotateCcw className="h-4 w-4" />} onClick={() => restore(a.id)}>{t('Herstellen')}</Button> }] : []),
  ];

  const exportHref = (kind = 'all') => ctx.apiPath(`/export?format=csv&kind=${kind}`);
  return (
    <div>
      <PageHeader title={trash ? t('Prullenbak') : t('Applicaties')}
        description={trash ? t('Verwijderde applicaties. Herstel ze met één klik.') : t('Het complete register: zoek, filter en werk gegevens bij.')}
        breadcrumb={trash ? <Link className="link" to={ctx.path('/applications')}>← {t('Applicaties')}</Link> : undefined}
        actions={!trash && (<>
          <a href={exportHref()} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800" download><Download className="h-4 w-4" />{t('Exporteren')}</a>
          {ctx.canEdit && <Link to={ctx.path('/import')} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"><Upload className="h-4 w-4" />{t('Importeren')}</Link>}
          {ctx.canEdit && <Link to={ctx.path('/applications/new')} className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-brand-700"><Plus className="h-4 w-4" />{t('Toevoegen')}</Link>}
        </>)} />

      <Card padded={false}>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 dark:border-slate-800 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
            <input type="search" className="input pl-9" placeholder={t('Zoek op naam, omschrijving, leverancier of tag…')} aria-label={t('Zoeken')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Button icon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}>
            {t('Filters')}{activeFilters.length > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-xs text-white">{activeFilters.length}</span>}
          </Button>
          {!trash && <Link to={ctx.path('/applications?deleted=true')} className="text-sm text-slate-600 hover:text-slate-900 dark:text-slate-400" title={t('Prullenbak')}><Trash2 className="h-4 w-4" /><span className="sr-only">{t('Prullenbak')}</span></Link>}
        </div>

        {showFilters && (
          <div className="grid gap-3 border-b border-slate-100 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/40 sm:grid-cols-2 lg:grid-cols-4">
            <Field label={t('Levenscyclus')} htmlFor="f-lc"><Select id="f-lc" placeholder={t('Alle')} value={sp.get('lifecycle') ?? ''} onChange={(e) => setFilter('lifecycle', e.target.value)} options={options(LIFECYCLE)} /></Field>
            <Field label={t('Kritikaliteit')} htmlFor="f-cr"><Select id="f-cr" placeholder={t('Alle')} value={sp.get('criticality') ?? ''} onChange={(e) => setFilter('criticality', e.target.value)} options={options(CRITICALITY)} /></Field>
            <Field label="TIME" htmlFor="f-time"><Select id="f-time" placeholder={t('Alle')} value={sp.get('time_class') ?? ''} onChange={(e) => setFilter('time_class', e.target.value)} options={options(TIME)} /></Field>
            <Field label={t('Hosting')} htmlFor="f-host"><Select id="f-host" placeholder={t('Alle')} value={sp.get('hosting') ?? ''} onChange={(e) => setFilter('hosting', e.target.value)} options={options(HOSTING)} /></Field>
            <Field label={t('Leverancier')} htmlFor="f-v"><SearchSelect id="f-v" options={ctx.vendors.map((v) => ({ value: v.id, label: v.name }))} value={sp.get('vendor_id')} onChange={(v) => setFilter('vendor_id', v)} /></Field>
            <Field label={t('Capability')} htmlFor="f-cap"><SearchSelect id="f-cap" options={treeOptions(ctx.capabilities)} value={sp.get('capability_id')} onChange={(v) => setFilter('capability_id', v)} /></Field>
            <Field label={t('Eigenaar')} htmlFor="f-own"><SearchSelect id="f-own" options={[{ value: 'none', label: t('— Zonder eigenaar —') }, ...memberOpts]} value={sp.get('owner')} onChange={(v) => setFilter('owner', v)} /></Field>
            <Field label={t('Afdeling')} htmlFor="f-org"><SearchSelect id="f-org" options={treeOptions(ctx.org_units)} value={sp.get('org_unit_id')} onChange={(v) => setFilter('org_unit_id', v)} /></Field>
            <Field label={t('Persoonsgegevens')} htmlFor="f-pd"><Select id="f-pd" placeholder={t('Alle')} value={sp.get('personal_data') ?? ''} onChange={(e) => setFilter('personal_data', e.target.value)} options={options(PERSONAL)} /></Field>
            <Field label={t('Datakwaliteit')} htmlFor="f-q"><Select id="f-q" placeholder={t('Alle')} value={sp.get('quality_below') ?? ''} onChange={(e) => setFilter('quality_below', e.target.value)} options={[{ value: '50', label: t('Onder 50%') }, { value: '80', label: t('Onder 80%') }]} /></Field>
            <div className="flex flex-wrap items-end gap-2 lg:col-span-2">
              {[['stale', 'true', t('Niet recent geverifieerd')], ['is_ai_system', 'true', t('AI-systemen')], ['nis2_critical', 'true', t('NIS2-kritiek')]].map(([k, v, l]) => (
                <button key={k} type="button" aria-pressed={sp.get(k) === v} onClick={() => setFilter(k, sp.get(k) === v ? null : v)}
                  className={`h-9 rounded-full border px-3 text-sm ${sp.get(k) === v ? 'border-brand-600 bg-brand-50 text-brand-800 dark:bg-brand-950 dark:text-brand-200' : 'border-slate-300 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900'}`}>{l}</button>
              ))}
            </div>
          </div>
        )}

        {activeFilters.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
            <Filter className="h-4 w-4 text-slate-400" aria-hidden />
            {activeFilters.map((k) => (
              <span key={k} className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-0.5 pl-2.5 pr-1 text-sm text-brand-800 dark:bg-brand-950 dark:text-brand-200">
                {filterLabel(k, sp.get(k)!)}
                <button aria-label={t('Filter verwijderen')} onClick={() => setFilter(k, null)} className="rounded-full p-0.5 hover:bg-brand-100 dark:hover:bg-brand-900"><X className="h-3.5 w-3.5" /></button>
              </span>
            ))}
            <button className="text-sm link" onClick={clearFilters}>{t('Alles wissen')}</button>
          </div>
        )}

        {selected.size > 0 && ctx.canEdit && !trash && (
          <div className="sticky top-14 z-10 flex flex-wrap items-center gap-2 border-b border-brand-200 bg-brand-50 px-4 py-2 dark:border-brand-900 dark:bg-brand-950" role="region" aria-label={t('Bulkacties')}>
            <span className="text-sm font-medium">{t('{n} geselecteerd', { n: selected.size })}</span>
            <Button size="sm" icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => runBulk('verify')}>{t('Markeer als geverifieerd')}</Button>
            <Button size="sm" onClick={() => setBulk('edit')}>{t('Velden wijzigen')}</Button>
            <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => runBulk('delete')}>{t('Verwijderen')}</Button>
            <button className="ml-auto text-sm link" onClick={() => setSelected(new Set())}>{t('Selectie opheffen')}</button>
          </div>
        )}

        {list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : list.isLoading ? <SkeletonRows /> : (
          <>
            <DataTable rows={items} columns={columns} rowHref={trash ? undefined : (a) => ctx.path(`/applications/${a.id}`)} selectable={ctx.canEdit && !trash}
              selected={selected} onSelectedChange={setSelected} caption={t('Applicaties')} initialSort={sp.get('sort') === 'quality' ? { key: 'quality', dir: 'asc' } : undefined}
              empty={ctx.counts.applications === 0 && !trash ? (
                <EmptyState icon={<AppWindow className="h-6 w-6" />} title={t('Nog geen applicaties')}
                  action={ctx.canEdit && <><Link to={ctx.path('/import')} className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700"><Upload className="h-4 w-4" />{t('Excel/CSV importeren')}</Link>
                    <Link to={ctx.path('/applications/new')} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-medium hover:bg-slate-50 dark:border-slate-700">{t('Eén toevoegen')}</Link></>}>
                  {t('Begin met je bestaande lijst. De meeste organisaties zijn binnen 10 minuten klaar.')}
                </EmptyState>
              ) : (
                <EmptyState icon={<Search className="h-6 w-6" />} title={trash ? t('De prullenbak is leeg') : t('Geen applicaties gevonden')}
                  action={!trash && (activeFilters.length > 0 || q) && <Button onClick={() => { setQ(''); clearFilters(); }}>{t('Zoekopdracht en filters wissen')}</Button>}>
                  {!trash && t('Probeer een andere zoekterm of minder filters.')}
                </EmptyState>
              )} />
            {items.length > 0 && <p className="border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500 dark:border-slate-800">{t('{n} applicaties', { n: items.length })}</p>}
          </>
        )}
      </Card>

      <BulkEditModal open={bulk === 'edit'} ids={[...selected]} onClose={() => setBulk(null)} onDone={() => { setBulk(null); setSelected(new Set()); }} />
    </div>
  );
}

function BulkEditModal({ open, ids, onClose, onDone }: { open: boolean; ids: string[]; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const invalidate = useInvalidateTenant();
  const [patch, setPatch] = useState<Record<string, string | null>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setPatch({}); }, [open]);
  const set = (k: string, v: string | null) => setPatch((p) => { const n = { ...p }; if (v === '' || v === undefined) delete n[k]; else n[k] = v; return n; });
  const save = async () => {
    setBusy(true);
    try { await api.post(ctx.apiPath('/applications/bulk'), { ids, action: 'update', patch }); await invalidate(); toast({ kind: 'success', text: t('{n} applicaties bijgewerkt', { n: ids.length }) }); onDone(); }
    catch (e: any) { toast({ kind: 'error', text: e.message }); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={t('{n} applicaties wijzigen', { n: ids.length })}
      footer={<><Button onClick={onClose}>{t('Annuleren')}</Button><Button variant="primary" loading={busy} disabled={!Object.keys(patch).length} onClick={save}>{t('Toepassen')}</Button></>}>
      <p className="mb-4 text-sm text-slate-600 dark:text-slate-400">{t('Alleen velden die je invult worden aangepast.')}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('Levenscyclus')} htmlFor="b-lc"><Select id="b-lc" placeholder={t('Niet wijzigen')} value={patch.lifecycle ?? ''} onChange={(e) => set('lifecycle', e.target.value)} options={options(LIFECYCLE)} /></Field>
        <Field label={t('Kritikaliteit')} htmlFor="b-cr"><Select id="b-cr" placeholder={t('Niet wijzigen')} value={patch.criticality ?? ''} onChange={(e) => set('criticality', e.target.value)} options={options(CRITICALITY)} /></Field>
        <Field label="TIME" htmlFor="b-time"><Select id="b-time" placeholder={t('Niet wijzigen')} value={patch.time_class ?? ''} onChange={(e) => set('time_class', e.target.value)} options={options(TIME)} /></Field>
        <Field label={t('Hosting')} htmlFor="b-host"><Select id="b-host" placeholder={t('Niet wijzigen')} value={patch.hosting ?? ''} onChange={(e) => set('hosting', e.target.value)} options={options(HOSTING)} /></Field>
        <Field label={t('Eigenaar')} htmlFor="b-own"><SearchSelect id="b-own" options={ctx.members.map((m) => ({ value: m.id, label: m.name, hint: m.email }))} value={patch.business_owner_id ?? null} onChange={(v) => set('business_owner_id', v)} placeholder={t('Niet wijzigen')} /></Field>
        <Field label={t('Leverancier')} htmlFor="b-v"><SearchSelect id="b-v" options={ctx.vendors.map((v) => ({ value: v.id, label: v.name }))} value={patch.vendor_id ?? null} onChange={(v) => set('vendor_id', v)} placeholder={t('Niet wijzigen')} /></Field>
      </div>
    </Modal>
  );
}
