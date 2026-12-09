import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layers, Pencil, Plus, Trash2, Search } from 'lucide-react';
import { useT } from '../lib/i18n';
import { api } from '../lib/api';
import { useTenant, useTenantQuery, useInvalidateTenant } from '../lib/session';
import { TIME, lbl } from '../lib/labels';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Modal, PageHeader, SkeletonRows, Textarea, toneFor, useConfirm, useToast } from '../components/ui';
import { SearchSelect, treeOptions } from '../components/pickers';

type Cap = { id: string; name: string; code: string | null; parent_id: string | null; description: string | null; sort: number; applications: { id: string; name: string; time_class: string | null; lifecycle: string }[] };

function coverage(n: number) {
  return n === 0 ? { cls: 'border-dashed border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/40', label: 'Geen ondersteuning' }
    : n === 1 ? { cls: 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/40', label: 'Eén applicatie' }
    : { cls: 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/50', label: 'Overlap' };
}

export default function Capabilities() {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidateTenant();
  const { data, isLoading, error, refetch } = useTenantQuery<Cap[]>('/capability-map');
  const [edit, setEdit] = useState<Partial<Cap> | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const { roots, children } = useMemo(() => {
    const caps = data ?? [];
    const ids = new Set(caps.map((c) => c.id));
    const children = new Map<string, Cap[]>();
    for (const c of caps) if (c.parent_id && ids.has(c.parent_id)) children.set(c.parent_id, [...(children.get(c.parent_id) ?? []), c]);
    return { roots: caps.filter((c) => !c.parent_id || !ids.has(c.parent_id)), children };
  }, [data]);
  const all = (c: Cap): Cap[] => [c, ...(children.get(c.id) ?? []).flatMap(all)];
  const matches = (c: Cap) => !q || all(c).some((x) => x.name.toLowerCase().includes(q.toLowerCase()) || x.applications.some((a) => a.name.toLowerCase().includes(q.toLowerCase())));

  const loadTemplate = async (template: 'gemma' | 'generic') => {
    setBusy(template);
    try { await api.post(ctx.apiPath('/capabilities/template'), { template }); await invalidate(); toast({ kind: 'success', text: t('Capabilitymodel geladen') }); }
    catch (e: any) { toast({ kind: 'error', text: e.message }); } finally { setBusy(null); }
  };
  const del = async (c: Cap) => {
    if (!(await confirm({ title: t('"{n}" verwijderen?', { n: c.name }), body: t('Onderliggende capabilities en koppelingen met applicaties worden ook verwijderd.'), confirmLabel: t('Verwijderen'), danger: true }))) return;
    try { await api.del(ctx.apiPath(`/e/capabilities/${c.id}`)); await invalidate(); toast({ kind: 'success', text: t('Verwijderd') }); } catch (e: any) { toast({ kind: 'error', text: e.message }); }
  };

  const gaps = (data ?? []).filter((c) => !children.has(c.id) && c.applications.length === 0).length;
  const overlaps = (data ?? []).filter((c) => c.applications.length > 1).length;

  return (
    <div>
      <PageHeader title={t('Capabilities')} description={t('Welke bedrijfsfuncties worden door welke applicaties ondersteund? Zie in één beeld waar overlap en witte vlekken zitten.')}
        actions={ctx.canEdit && !!data?.length && <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({})}>{t('Capability')}</Button>} />
      {error ? <ErrorState error={error} onRetry={() => refetch()} /> : isLoading ? <SkeletonRows /> : !data?.length ? (
        <Card>
          <EmptyState icon={<Layers className="h-6 w-6" />} title={t('Nog geen capabilitymodel')}
            action={ctx.isAdmin ? <>
              <Button variant="primary" loading={busy === 'gemma'} onClick={() => loadTemplate('gemma')}>{t('GEMMA-referentie (gemeenten)')}</Button>
              <Button loading={busy === 'generic'} onClick={() => loadTemplate('generic')}>{t('Generiek model')}</Button>
              <Button variant="ghost" onClick={() => setEdit({})}>{t('Zelf opbouwen')}</Button></> : undefined}>
            {t('Start met een bewezen referentiemodel en pas het daarna aan. Je kunt alles hernoemen, verplaatsen en aanvullen.')}
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-4">
            <div className="relative w-full max-w-sm"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
              <input type="search" className="input pl-9" placeholder={t('Zoek capability of applicatie…')} aria-label={t('Zoeken')} value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <ul className="flex flex-wrap gap-3 text-xs text-slate-600 dark:text-slate-400" aria-label={t('Legenda')}>
              {[0, 1, 2].map((n) => <li key={n} className="flex items-center gap-1.5"><span className={`h-3 w-5 rounded border ${coverage(n).cls}`} />{t(coverage(n).label)}</li>)}
            </ul>
            <p className="ml-auto text-sm text-slate-600 dark:text-slate-400">{t('{g} zonder ondersteuning · {o} met overlap', { g: gaps, o: overlaps })}</p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {roots.filter(matches).map((r) => (
              <Card key={r.id} title={<span className="flex items-center gap-2">{r.code && <span className="font-mono text-xs text-slate-500">{r.code}</span>}{r.name}</span>}
                action={ctx.canEdit && <span className="flex gap-1"><button className="rounded-md p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`${t('Bewerken')}: ${r.name}`} onClick={() => setEdit(r)}><Pencil className="h-4 w-4" /></button>
                  <button className="rounded-md p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`${t('Onderliggende capability toevoegen')}: ${r.name}`} onClick={() => setEdit({ parent_id: r.id })}><Plus className="h-4 w-4" /></button></span>}>
                <div className="space-y-2">
                  {[...(children.get(r.id) ?? []), ...(children.has(r.id) ? [] : [r])].filter((c) => matches(c)).map((c) => {
                    const cv = coverage(c.applications.length);
                    return (
                      <div key={c.id} className={`group rounded-lg border p-2.5 ${cv.cls}`}>
                        <div className="flex items-center gap-2">
                          <Link to={ctx.path(`/applications?capability_id=${c.id}`)} className="flex-1 text-sm font-medium hover:underline">{c.id === r.id ? t('Applicaties') : c.name}</Link>
                          <span className="text-xs tabular-nums text-slate-500" title={t(cv.label)}>{c.applications.length}</span>
                          {ctx.canEdit && c.id !== r.id && <>
                            <button className="rounded-md p-1.5 text-slate-500 transition hover:bg-white/70 focus:opacity-100 group-hover:opacity-100 sm:opacity-0 dark:hover:bg-slate-800" aria-label={`${t('Bewerken')}: ${c.name}`} onClick={() => setEdit(c)}><Pencil className="h-4 w-4" /></button>
                            <button className="rounded-md p-1.5 text-slate-500 transition hover:bg-white/70 hover:text-red-600 focus:opacity-100 group-hover:opacity-100 sm:opacity-0 dark:hover:bg-slate-800" aria-label={`${t('Verwijderen')}: ${c.name}`} onClick={() => del(c)}><Trash2 className="h-4 w-4" /></button></>}
                        </div>
                        {c.applications.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {c.applications.map((a) => <Link key={a.id} to={ctx.path(`/applications/${a.id}`)} className="inline-flex min-h-6 items-center rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"><Badge tone={a.time_class ? toneFor.time(a.time_class) : 'slate'} title={a.time_class ? `TIME: ${lbl(TIME, a.time_class)}` : undefined}>{a.name}</Badge></Link>)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>
            ))}
          </div>
        </>
      )}
      {edit && <CapModal cap={edit} caps={data ?? []} onClose={() => setEdit(null)} />}
    </div>
  );
}

function CapModal({ cap, caps, onClose }: { cap: Partial<Cap>; caps: Cap[]; onClose: () => void }) {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const invalidate = useInvalidateTenant();
  const [f, setF] = useState({ name: cap.name ?? '', code: cap.code ?? '', description: cap.description ?? '', parent_id: cap.parent_id ?? null });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    if (!f.name.trim()) { setErr(t('Naam is verplicht')); return; }
    setBusy(true);
    try {
      const body = { name: f.name.trim(), code: f.code || null, description: f.description || null, parent_id: f.parent_id };
      if (cap.id) await api.patch(ctx.apiPath(`/e/capabilities/${cap.id}`), body); else await api.post(ctx.apiPath('/e/capabilities'), body);
      await invalidate(); toast({ kind: 'success', text: t('Opgeslagen') }); onClose();
    } catch (e: any) { toast({ kind: 'error', text: e.message }); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={cap.id ? t('Capability bewerken') : t('Nieuwe capability')}
      footer={<><Button onClick={onClose}>{t('Annuleren')}</Button><Button variant="primary" loading={busy} onClick={save}>{t('Opslaan')}</Button></>}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
          <Field label={t('Naam')} required error={err} htmlFor="cap-name"><Input id="cap-name" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label={t('Code')} htmlFor="cap-code"><Input id="cap-code" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></Field>
        </div>
        <Field label={t('Valt onder')} htmlFor="cap-parent"><SearchSelect id="cap-parent" options={treeOptions(caps).filter((o) => o.value !== cap.id)} value={f.parent_id} onChange={(v) => setF({ ...f, parent_id: v })} placeholder={t('— Hoofdniveau —')} /></Field>
        <Field label={t('Omschrijving')} htmlFor="cap-desc"><Textarea id="cap-desc" rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
