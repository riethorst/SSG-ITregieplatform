import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus } from 'lucide-react';
import { useT } from '../lib/i18n';
import { api } from '../lib/api';
import { useMe } from '../lib/session';
import { date, num, relative } from '../lib/format';
import { SimpleShell } from '../components/SimpleShell';
import { Badge, Button, Card, ErrorState, Field, Input, Modal, PageHeader, Select, SkeletonRows, Stat, useToast } from '../components/ui';
import { DataTable, type Column } from '../components/DataTable';

export default function Platform() {
  const t = useT();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const stats = useQuery({ queryKey: ['platform', 'stats'], queryFn: () => api.get<any>('/api/platform/stats'), enabled: !!me?.user.is_platform_admin });
  const tenants = useQuery({ queryKey: ['platform', 'tenants'], queryFn: () => api.get<any[]>('/api/platform/tenants'), enabled: !!me?.user.is_platform_admin });
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', owner_email: '', plan: 'pro', template: 'gemma' });
  const [busy, setBusy] = useState(false);
  if (!me?.user.is_platform_admin) return <SimpleShell><ErrorState error={{ message: t('Alleen voor platformbeheerders') }} /></SimpleShell>;

  const patch = async (id: string, body: any) => {
    try { await api.patch(`/api/platform/tenants/${id}`, body); qc.invalidateQueries({ queryKey: ['platform'] }); toast({ kind: 'success', text: t('Bijgewerkt') }); } catch (e: any) { toast({ kind: 'error', text: e.message }); }
  };
  const create = async () => {
    setBusy(true);
    try { await api.post('/api/platform/tenants', f); qc.invalidateQueries({ queryKey: ['platform'] }); setOpen(false); setF({ name: '', owner_email: '', plan: 'pro', template: 'gemma' }); toast({ kind: 'success', text: t('Organisatie aangemaakt') }); }
    catch (e: any) { toast({ kind: 'error', text: e.message }); } finally { setBusy(false); }
  };
  const cols: Column<any>[] = [
    { key: 'name', header: t('Organisatie'), sortValue: (r) => r.name.toLowerCase(), cell: (r) => <div><span className="font-medium">{r.name}</span><span className="block text-xs text-slate-500">{r.slug} · {t('sinds')} {date(r.created_at)}</span></div> },
    { key: 'plan', header: t('Plan'), cell: (r) => <select aria-label={t('Plan van {n}', { n: r.name })} className="input h-8 w-32 py-0" value={r.plan} onChange={(e) => patch(r.id, { plan: e.target.value })}>{['free', 'pro', 'enterprise'].map((p) => <option key={p}>{p}</option>)}</select> },
    { key: 'status', header: t('Status'), sortValue: (r) => r.status, cell: (r) => <Badge tone={r.status === 'active' ? 'green' : 'red'}>{r.status === 'active' ? t('Actief') : t('Geblokkeerd')}</Badge> },
    { key: 'members', header: t('Leden'), sortValue: (r) => r.members, cell: (r) => num(r.members) },
    { key: 'apps', header: t('Applicaties'), sortValue: (r) => r.applications, cell: (r) => num(r.applications) },
    { key: 'sec', header: t('Beveiliging'), hideOnMobile: true, cell: (r) => <span className="flex gap-1">{r.require_mfa && <Badge tone="blue">MFA</Badge>}{r.sso_providers > 0 && <Badge tone="blue">SSO</Badge>}</span> },
    { key: 'ces', header: 'CES', sortValue: (r) => r.ces ?? 0, cell: (r) => r.ces ? <span className={r.ces >= 9 ? 'font-semibold text-emerald-700 dark:text-emerald-400' : ''}>{r.ces}</span> : '—' },
    { key: 'active', header: t('Laatst actief'), hideOnMobile: true, sortValue: (r) => r.last_active, cell: (r) => (r.last_active ? relative(r.last_active) : '—') },
    { key: 'act', header: '', cell: (r) => <Button size="sm" variant="ghost" onClick={() => patch(r.id, { status: r.status === 'active' ? 'suspended' : 'active' })}>{r.status === 'active' ? t('Blokkeren') : t('Activeren')}</Button> },
  ];
  return (
    <SimpleShell>
      <PageHeader title={t('Platformbeheer')} description={t('Overzicht van alle organisaties op dit platform. Je ziet alleen aantallen, geen inhoudelijke gegevens van klanten.')}
        actions={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>{t('Organisatie')}</Button>} />
      {stats.data && (
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label={t('Organisaties')} value={num(stats.data.tenants)} icon={<Building2 className="h-4 w-4" />} />
          <Stat label={t('Gebruikers')} value={num(stats.data.users)} hint={t('{n} met MFA', { n: stats.data.mfa_users })} />
          <Stat label={t('Applicaties')} value={num(stats.data.applications)} hint={t('{n} actieve sessies (7d)', { n: stats.data.active_sessions_7d })} />
          <Stat label={t('CES (gemiddeld)')} value={stats.data.ces_avg ?? '—'} hint={t('{n} antwoorden · doel ≥ 9', { n: stats.data.ces_n })} tone={stats.data.ces_avg >= 9 ? 'good' : stats.data.ces_avg ? 'warn' : 'default'} />
        </div>
      )}
      <Card padded={false}>{tenants.isLoading ? <SkeletonRows /> : tenants.error ? <ErrorState error={tenants.error} /> : <DataTable rows={tenants.data ?? []} columns={cols} caption={t('Organisaties')} />}</Card>
      <p className="mt-4 text-sm text-slate-500"><Link className="link" to="/select">{t('Naar mijn organisaties')}</Link></p>
      <Modal open={open} onClose={() => setOpen(false)} title={t('Nieuwe organisatie')}
        footer={<><Button onClick={() => setOpen(false)}>{t('Annuleren')}</Button><Button variant="primary" loading={busy} disabled={f.name.trim().length < 2 || !f.owner_email.includes('@')} onClick={create}>{t('Aanmaken')}</Button></>}>
        <div className="grid gap-4">
          <Field label={t('Naam')} htmlFor="p-name"><Input id="p-name" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label={t('E-mail eigenaar')} help={t('De eigenaar moet al een account hebben.')} htmlFor="p-owner"><Input id="p-owner" type="email" value={f.owner_email} onChange={(e) => setF({ ...f, owner_email: e.target.value })} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Plan')} htmlFor="p-plan"><Select id="p-plan" value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value })} options={['free', 'pro', 'enterprise'].map((p) => ({ value: p, label: p }))} /></Field>
            <Field label={t('Startinhoud')} htmlFor="p-tpl"><Select id="p-tpl" value={f.template} onChange={(e) => setF({ ...f, template: e.target.value })} options={[{ value: 'gemma', label: t('GEMMA-capabilities') }, { value: 'generic', label: t('Generieke capabilities') }, { value: 'demo', label: t('Demo-gemeente') }, { value: 'empty', label: t('Leeg') }]} /></Field>
          </div>
        </div>
      </Modal>
    </SimpleShell>
  );
}
