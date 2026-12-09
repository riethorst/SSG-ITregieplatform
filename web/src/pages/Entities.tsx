import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, Cpu, FileText, Network, Pencil, Plus, Search, Trash2, Users2 } from 'lucide-react';
import { useT } from '../lib/i18n';
import { api } from '../lib/api';
import { useTenant, useInvalidateTenant } from '../lib/session';
import { eur, date, daysUntil } from '../lib/format';
import { COMPONENT_CAT, RADAR, RADAR_HELP, RELATION, lbl, options } from '../lib/labels';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Select, SkeletonRows, Textarea, Toggle, toneFor, useConfirm, useToast } from '../components/ui';
import { DataTable, type Column } from '../components/DataTable';
import { SearchSelect, treeOptions } from '../components/pickers';
import { fieldErrors } from '../components/ApplicationForm';

type Kind = 'vendors' | 'contracts' | 'components' | 'relations' | 'org_units';
type FieldDef = { key: string; label: string; type: 'text' | 'textarea' | 'date' | 'number' | 'bool' | 'select' | 'vendor' | 'app' | 'org'; options?: { value: string; label: string }[]; required?: boolean; help?: string; full?: boolean };

function useConfig(kind: Kind) {
  const t = useT();
  const ctx = useTenant();
  const appLink = (id: string, name: string) => <Link className="link" to={ctx.path(`/applications/${id}`)}>{name}</Link>;
  const appsCount = (filter: string) => (r: any) => r.application_count ? <Link className="link tabular-nums" to={ctx.path(`/applications?${filter}=${r.id}`)}>{r.application_count}</Link> : <span className="text-slate-400">0</span>;
  const cfg: Record<Kind, { title: string; singular: string; desc: string; icon: ReactNode; fields: FieldDef[]; columns: Column<any>[]; empty: string }> = {
    vendors: {
      title: t('Leveranciers'), singular: t('leverancier'), icon: <Building2 className="h-6 w-6" />, desc: t('Met wie doe je zaken, en hoeveel applicaties en kosten hangen eraan?'),
      empty: t('Leveranciers worden ook automatisch aangemaakt bij een import.'),
      fields: [{ key: 'name', label: t('Naam'), type: 'text', required: true }, { key: 'website', label: t('Website'), type: 'text' },
        { key: 'contact_name', label: t('Contactpersoon'), type: 'text' }, { key: 'contact_email', label: t('E-mail contactpersoon'), type: 'text' }, { key: 'notes', label: t('Notities'), type: 'textarea', full: true }],
      columns: [
        { key: 'name', header: t('Naam'), sortValue: (r) => r.name.toLowerCase(), cell: (r) => <span className="font-medium">{r.name}</span> },
        { key: 'apps', header: t('Applicaties'), sortValue: (r) => r.application_count, cell: appsCount('vendor_id') },
        { key: 'contracts', header: t('Contracten'), hideOnMobile: true, sortValue: (r) => r.contract_count, cell: (r) => r.contract_count },
        { key: 'cost', header: t('Jaarkosten'), className: 'text-right', sortValue: (r) => Number(r.application_cost), cell: (r) => <span className="tabular-nums">{eur(Number(r.application_cost))}</span> },
        { key: 'contact', header: t('Contact'), hideOnMobile: true, cell: (r) => r.contact_email ? <a className="link" href={`mailto:${r.contact_email}`}>{r.contact_name || r.contact_email}</a> : r.contact_name ?? '—' },
      ],
    },
    contracts: {
      title: t('Contracten'), singular: t('contract'), icon: <FileText className="h-6 w-6" />, desc: t('Looptijden en opzegtermijnen; nooit meer stilzwijgend verlengd.'),
      empty: t('Voeg contracten toe om tijdig gewaarschuwd te worden voor opzegtermijnen.'),
      fields: [{ key: 'name', label: t('Naam'), type: 'text', required: true }, { key: 'vendor_id', label: t('Leverancier'), type: 'vendor' }, { key: 'reference', label: t('Kenmerk'), type: 'text' },
        { key: 'annual_cost', label: t('Jaarbedrag (€)'), type: 'number' }, { key: 'start_date', label: t('Startdatum'), type: 'date' }, { key: 'end_date', label: t('Einddatum'), type: 'date' },
        { key: 'notice_months', label: t('Opzegtermijn (maanden)'), type: 'number' }, { key: 'auto_renew', label: t('Stilzwijgende verlenging'), type: 'bool' },
        { key: 'dpa_signed', label: t('Verwerkersovereenkomst getekend'), type: 'bool' }, { key: 'notes', label: t('Notities'), type: 'textarea', full: true }],
      columns: [
        { key: 'name', header: t('Naam'), sortValue: (r) => r.name.toLowerCase(), cell: (r) => <div><span className="font-medium">{r.name}</span>{r.reference && <span className="block text-xs text-slate-500">{r.reference}</span>}</div> },
        { key: 'vendor', header: t('Leverancier'), hideOnMobile: true, sortValue: (r) => r.vendor_name, cell: (r) => r.vendor_name ?? '—' },
        { key: 'end', header: t('Einddatum'), sortValue: (r) => r.end_date, cell: (r) => date(r.end_date) },
        { key: 'notice', header: t('Opzeggen vóór'), sortValue: (r) => r.notice_date, cell: (r) => {
          const d = daysUntil(r.notice_date);
          if (d === null) return '—';
          return <span className="flex items-center gap-2">{date(r.notice_date)}{d >= 0 && d <= 120 && <Badge tone={d < 30 ? 'red' : 'amber'}>{t('over {n} dagen', { n: d })}</Badge>}{d < 0 && r.end_date && daysUntil(r.end_date)! >= 0 && <Badge tone="red">{t('verstreken')}</Badge>}</span>;
        } },
        { key: 'cost', header: t('Jaarbedrag'), className: 'text-right', hideOnMobile: true, sortValue: (r) => Number(r.annual_cost), cell: (r) => <span className="tabular-nums">{eur(r.annual_cost)}</span> },
        { key: 'flags', header: '', hideOnMobile: true, cell: (r) => <span className="flex gap-1">{r.auto_renew && <Badge>{t('auto-verlenging')}</Badge>}{r.dpa_signed && <Badge tone="green">{t('VWO')}</Badge>}</span> },
      ],
    },
    components: {
      title: t('Technologie'), singular: t('component'), icon: <Cpu className="h-6 w-6" />, desc: t('Databases, platforms en frameworks onder je applicaties, met radarstatus en end-of-life.'),
      empty: t('Leg technologie vast om end-of-life-risico\'s en standaarden te bewaken.'),
      fields: [{ key: 'name', label: t('Naam'), type: 'text', required: true }, { key: 'version_label', label: t('Versie'), type: 'text' },
        { key: 'category', label: t('Categorie'), type: 'select', options: options(COMPONENT_CAT) }, { key: 'vendor_id', label: t('Leverancier'), type: 'vendor' },
        { key: 'radar', label: t('Radarstatus'), type: 'select', options: Object.entries(RADAR).map(([v, l]) => ({ value: v, label: `${l} — ${t((RADAR_HELP as any)[v])}` })) },
        { key: 'end_of_life_date', label: t('End-of-life'), type: 'date' }, { key: 'notes', label: t('Notities'), type: 'textarea', full: true }],
      columns: [
        { key: 'name', header: t('Naam'), sortValue: (r) => r.name.toLowerCase(), cell: (r) => <span className="font-medium">{r.name} <span className="font-normal text-slate-500">{r.version_label}</span></span> },
        { key: 'cat', header: t('Categorie'), hideOnMobile: true, sortValue: (r) => r.category, cell: (r) => lbl(COMPONENT_CAT, r.category) },
        { key: 'radar', header: t('Radar'), sortValue: (r) => Object.keys(RADAR).indexOf(r.radar), cell: (r) => <Badge tone={toneFor.radar(r.radar)}>{lbl(RADAR, r.radar)}</Badge> },
        { key: 'eol', header: t('End-of-life'), sortValue: (r) => r.end_of_life_date, cell: (r) => { const d = daysUntil(r.end_of_life_date); return r.end_of_life_date ? <span className={d !== null && d < 365 ? 'font-medium text-red-700 dark:text-red-400' : ''}>{date(r.end_of_life_date)}</span> : '—'; } },
        { key: 'apps', header: t('Applicaties'), sortValue: (r) => r.application_count, cell: (r) => r.application_count },
      ],
    },
    relations: {
      title: t('Koppelingen'), singular: t('koppeling'), icon: <Network className="h-6 w-6" />, desc: t('Gegevensuitwisseling en afhankelijkheden tussen applicaties.'),
      empty: t('Leg koppelingen vast om impact van uitval of vervanging te zien.'),
      fields: [{ key: 'source_id', label: t('Bron (levert gegevens)'), type: 'app', required: true }, { key: 'target_id', label: t('Doel (ontvangt)'), type: 'app', required: true },
        { key: 'type', label: t('Soort'), type: 'select', options: options(RELATION) }, { key: 'protocol', label: t('Protocol'), type: 'text', help: t('Bijv. StUF, REST, SFTP') },
        { key: 'data_objects', label: t('Gegevens'), type: 'text' }, { key: 'description', label: t('Toelichting'), type: 'textarea', full: true }],
      columns: [
        { key: 'source', header: t('Bron'), sortValue: (r) => r.source_name.toLowerCase(), cell: (r) => appLink(r.source_id, r.source_name) },
        { key: 'target', header: t('Doel'), sortValue: (r) => r.target_name.toLowerCase(), cell: (r) => appLink(r.target_id, r.target_name) },
        { key: 'type', header: t('Soort'), sortValue: (r) => r.type, cell: (r) => lbl(RELATION, r.type) },
        { key: 'protocol', header: t('Protocol'), hideOnMobile: true, cell: (r) => r.protocol ?? '—' },
        { key: 'data', header: t('Gegevens'), hideOnMobile: true, cell: (r) => r.data_objects ?? '—' },
      ],
    },
    org_units: {
      title: t('Organisatie'), singular: t('organisatie-eenheid'), icon: <Users2 className="h-6 w-6" />, desc: t('Afdelingen en teams waaraan applicaties zijn toegewezen.'),
      empty: t('Voeg afdelingen toe of laat ze automatisch aanmaken bij een import.'),
      fields: [{ key: 'name', label: t('Naam'), type: 'text', required: true }, { key: 'parent_id', label: t('Valt onder'), type: 'org' }],
      columns: [
        { key: 'name', header: t('Naam'), sortValue: (r) => r.name.toLowerCase(), cell: (r) => <span className="font-medium">{r.name}</span> },
        { key: 'parent', header: t('Valt onder'), cell: (r) => ctx.org_units.find((o) => o.id === r.parent_id)?.name ?? '—' },
        { key: 'apps', header: t('Applicaties'), sortValue: (r) => r.application_count, cell: appsCount('org_unit_id') },
      ],
    },
  };
  return cfg[kind];
}

export default function Entities({ kind }: { kind: Kind }) {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidateTenant();
  const cfg = useConfig(kind);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<any | null>(null);
  const list = useQuery({ queryKey: ['t', ctx.apiPath(''), `/e/${kind}`], queryFn: () => api.get<any[]>(ctx.apiPath(`/e/${kind}`)) });
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (list.data ?? []).filter((r) => !s || JSON.stringify([r.name, r.source_name, r.target_name, r.vendor_name, r.reference]).toLowerCase().includes(s));
  }, [list.data, q]);
  useEffect(() => { setQ(''); setEdit(null); }, [kind]);

  const del = async (r: any) => {
    if (!(await confirm({ title: t('Verwijderen?'), body: r.name ?? `${r.source_name} → ${r.target_name}`, confirmLabel: t('Verwijderen'), danger: true }))) return;
    try { await api.del(ctx.apiPath(`/e/${kind}/${r.id}`)); await invalidate(); toast({ kind: 'success', text: t('Verwijderd') }); }
    catch (e: any) { toast({ kind: 'error', text: e.code === 'IN_USE' ? t('Dit wordt nog gebruikt door applicaties. Ontkoppel die eerst.') : e.message }); }
  };
  const columns: Column<any>[] = [...cfg.columns, ...(ctx.canEdit ? [{
    key: 'actions', header: <span className="sr-only">{t('Acties')}</span>, className: 'w-20 text-right',
    cell: (r: any) => <span className="flex justify-end gap-1 opacity-70 group-hover:opacity-100">
      <button className="rounded p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={t('Bewerken')} onClick={() => setEdit(r)}><Pencil className="h-4 w-4" /></button>
      <button className="rounded p-1.5 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950" aria-label={t('Verwijderen')} onClick={() => del(r)}><Trash2 className="h-4 w-4" /></button></span>,
  }] : [])];

  return (
    <div>
      <PageHeader title={cfg.title} description={cfg.desc}
        actions={ctx.canEdit && <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({})}>{t('Toevoegen')}</Button>} />
      <Card padded={false}>
        <div className="border-b border-slate-100 p-4 dark:border-slate-800">
          <div className="relative max-w-md"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
            <input type="search" className="input pl-9" placeholder={t('Zoeken…')} aria-label={t('Zoeken')} value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </div>
        {list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : list.isLoading ? <SkeletonRows /> : (
          <DataTable rows={rows} columns={columns} caption={cfg.title} onRowClick={ctx.canEdit ? setEdit : undefined}
            empty={<EmptyState icon={cfg.icon} title={q ? t('Niets gevonden') : t('Nog geen {x}', { x: cfg.title.toLowerCase() })}
              action={!q && ctx.canEdit && <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({})}>{t('Eerste toevoegen')}</Button>}>{!q && cfg.empty}</EmptyState>} />
        )}
      </Card>
      {edit && <EntityModal kind={kind} fields={cfg.fields} singular={cfg.singular} row={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function EntityModal({ kind, fields, singular, row, onClose }: { kind: Kind; fields: FieldDef[]; singular: string; row: any; onClose: () => void }) {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const invalidate = useInvalidateTenant();
  const isNew = !row.id;
  const [f, setF] = useState<Record<string, any>>(() => Object.fromEntries(fields.map((d) => [d.key, row[d.key] ?? (d.type === 'bool' ? false : d.key === 'notice_months' ? 3 : d.key === 'radar' ? 'adopt' : d.key === 'category' ? 'other' : d.key === 'type' ? 'interface' : '')])));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const needApps = fields.some((d) => d.type === 'app');
  const apps = useQuery({ queryKey: ['t', ctx.apiPath(''), '/applications', 'picker'], queryFn: () => api.get<any>(ctx.apiPath('/applications?limit=1000')), enabled: needApps });
  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    const missing = fields.filter((d) => d.required && !f[d.key]);
    if (missing.length) { setErrors(Object.fromEntries(missing.map((d) => [d.key, t('Verplicht')]))); return; }
    const payload: Record<string, any> = {};
    for (const d of fields) {
      const v = f[d.key];
      payload[d.key] = d.type === 'number' ? (v === '' || v === null ? (d.key === 'notice_months' ? 0 : null) : Number(String(v).replace(',', '.'))) : d.type === 'bool' ? !!v : v === '' ? null : v;
    }
    setBusy(true);
    try {
      if (isNew) await api.post(ctx.apiPath(`/e/${kind}`), payload); else await api.patch(ctx.apiPath(`/e/${kind}/${row.id}`), payload);
      await invalidate(); toast({ kind: 'success', text: isNew ? t('Toegevoegd') : t('Opgeslagen') }); onClose();
    } catch (e: any) { setErrors(fieldErrors(e)); toast({ kind: 'error', text: e.message }); } finally { setBusy(false); }
  };

  const input = (d: FieldDef) => {
    const id = `ef-${d.key}`;
    switch (d.type) {
      case 'textarea': return <Textarea id={id} rows={3} value={f[d.key] ?? ''} onChange={(e) => set(d.key, e.target.value)} />;
      case 'select': return <Select id={id} value={f[d.key] ?? ''} onChange={(e) => set(d.key, e.target.value)} options={d.options!} />;
      case 'bool': return <Toggle checked={!!f[d.key]} onChange={(v) => set(d.key, v)} label={d.label} />;
      case 'vendor': return <SearchSelect id={id} options={ctx.vendors.map((v) => ({ value: v.id, label: v.name }))} value={f[d.key] || null} onChange={(v) => set(d.key, v)} />;
      case 'org': return <SearchSelect id={id} options={treeOptions(ctx.org_units).filter((o) => o.value !== row.id)} value={f[d.key] || null} onChange={(v) => set(d.key, v)} />;
      case 'app': return <SearchSelect id={id} invalid={!!errors[d.key]} options={(apps.data?.items ?? []).map((a: any) => ({ value: a.id, label: a.name, hint: a.vendor_name }))} value={f[d.key] || null} onChange={(v) => set(d.key, v)} />;
      default: return <Input id={id} type={d.type === 'date' ? 'date' : 'text'} inputMode={d.type === 'number' ? 'decimal' : undefined} invalid={!!errors[d.key]} autoFocus={d.key === 'name'} value={f[d.key] ?? ''} onChange={(e) => set(d.key, e.target.value)} />;
    }
  };
  return (
    <Modal open onClose={onClose} title={isNew ? t('Nieuwe {x}', { x: singular }) : t('{x} bewerken', { x: singular.charAt(0).toUpperCase() + singular.slice(1) })}
      footer={<><Button onClick={onClose}>{t('Annuleren')}</Button><Button variant="primary" loading={busy} onClick={save}>{isNew ? t('Toevoegen') : t('Opslaan')}</Button></>}>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
        {fields.map((d) => d.type === 'bool' ? <div key={d.key} className="sm:col-span-2">{input(d)}</div> : (
          <Field key={d.key} label={d.label} required={d.required} help={d.help} error={errors[d.key]} htmlFor={`ef-${d.key}`} className={d.full || d.type === 'app' ? 'sm:col-span-2' : ''}>{input(d)}</Field>
        ))}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
