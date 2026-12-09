import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, Copy, KeyRound, Link2, Mail, Plug, Plus, ShieldCheck, Trash2, UserMinus, Users, FlaskConical, Gauge, ListPlus, Settings2, Sparkles } from 'lucide-react';
import { useT } from '../../lib/i18n';
import { api } from '../../lib/api';
import { useTenant, useInvalidateTenant, useMe } from '../../lib/session';
import { date, relative, dateTime, num } from '../../lib/format';
import { ROLE, ROLE_HELP, lbl } from '../../lib/labels';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, SkeletonRows, Tabs, Textarea, Toggle, useConfirm, useToast } from '../../components/ui';

type Tab = 'general' | 'members' | 'security' | 'sso' | 'ai' | 'integrations' | 'fields' | 'ces';

function CopyField({ value, label }: { value: string; label: string }) {
  const t = useT();
  const [ok, setOk] = useState(false);
  return (
    <div className="flex gap-2">
      <input readOnly aria-label={label} value={value} className="input font-mono text-xs" onFocus={(e) => e.target.select()} />
      <Button aria-label={t('Kopiëren')} icon={ok ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />} onClick={() => { navigator.clipboard.writeText(value); setOk(true); setTimeout(() => setOk(false), 2000); }} />
    </div>
  );
}

export default function Settings() {
  const t = useT();
  const ctx = useTenant();
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') as Tab) || 'general';
  const setTab = (v: Tab) => setSp(v === 'general' ? {} : { tab: v }, { replace: true });
  if (!ctx.isAdmin) return <p>{t('Alleen beheerders hebben toegang tot instellingen.')}</p>;
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={t('Instellingen')} description={ctx.tenant.name} />
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'general', label: t('Algemeen') }, { value: 'members', label: t('Leden'), count: ctx.members.length }, { value: 'security', label: t('Beveiliging') },
        { value: 'sso', label: 'SSO' }, { value: 'integrations', label: t('AI-koppelingen (MCP)') }, { value: 'ai', label: t('AI-assistent') },
        { value: 'fields', label: t('Vrije velden') }, { value: 'ces', label: t('Gebruikservaring') }]} />
      {tab === 'general' && <General />}
      {tab === 'members' && <Members />}
      {tab === 'security' && <Security />}
      {tab === 'sso' && <Sso />}
      {tab === 'integrations' && <Integrations />}
      {tab === 'ai' && <AiSettings />}
      {tab === 'fields' && <CustomFields />}
      {tab === 'ces' && <CesReport />}
    </div>
  );
}

function useSettings() {
  const ctx = useTenant();
  return useQuery({ queryKey: ['t', ctx.apiPath(''), '/admin/settings'], queryFn: () => api.get<any>(ctx.apiPath('/admin/settings')) });
}
function useSaveSettings() {
  const ctx = useTenant();
  const toast = useToast();
  const t = useT();
  const inv = useInvalidateTenant();
  const qc = useQueryClient();
  return async (body: any, msg?: string) => {
    try { await api.patch(ctx.apiPath('/admin/settings'), body); await inv(); qc.invalidateQueries({ queryKey: ['me'] }); toast({ kind: 'success', text: msg ?? t('Opgeslagen') }); return true; }
    catch (e: any) { toast({ kind: 'error', text: e.message }); return false; }
  };
}

function General() {
  const t = useT();
  const ctx = useTenant();
  const s = useSettings();
  const save = useSaveSettings();
  const [name, setName] = useState(ctx.tenant.name);
  return (
    <Card title={<span className="flex items-center gap-2"><Settings2 className="h-4 w-4" />{t('Organisatie')}</span>}>
      <div className="grid max-w-xl gap-4">
        <Field label={t('Naam')} htmlFor="org-name"><div className="flex gap-2"><Input id="org-name" value={name} onChange={(e) => setName(e.target.value)} /><Button disabled={name.trim().length < 2 || name === ctx.tenant.name} onClick={() => save({ name: name.trim() })}>{t('Opslaan')}</Button></div></Field>
        <Field label={t('Webadres')} htmlFor="org-slug" help={t('Het webadres kan niet worden gewijzigd.')}><Input id="org-slug" readOnly value={`${location.origin}/t/${ctx.tenant.slug}`} /></Field>
        <p className="text-sm text-slate-600 dark:text-slate-400">{t('Abonnement')}: <Badge tone="blue">{s.data?.plan ?? ctx.tenant.plan}</Badge></p>
      </div>
    </Card>
  );
}

function Members() {
  const t = useT();
  const ctx = useTenant();
  const { data: me } = useMe();
  const toast = useToast();
  const confirm = useConfirm();
  const inv = useInvalidateTenant();
  const q = useQuery({ queryKey: ['t', ctx.apiPath(''), '/admin/members'], queryFn: () => api.get<any>(ctx.apiPath('/admin/members')) });
  const [open, setOpen] = useState(false);
  const [emails, setEmails] = useState('');
  const [role, setRole] = useState('editor');
  const [links, setLinks] = useState<{ email: string; link: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const invite = async () => {
    const list = emails.split(/[\s,;]+/).map((e) => e.trim()).filter((e) => e.includes('@'));
    if (!list.length) return;
    setBusy(true); const out: { email: string; link: string }[] = [];
    for (const email of list) {
      try { out.push(await api.post(ctx.apiPath('/admin/invitations'), { email, role })); } catch (e: any) { toast({ kind: 'error', text: `${email}: ${e.message}` }); }
    }
    setLinks(out); setEmails(''); setBusy(false); q.refetch();
  };
  const changeRole = async (m: any, r: string) => {
    try { await api.patch(ctx.apiPath(`/admin/members/${m.id}`), { role: r }); await inv(); q.refetch(); toast({ kind: 'success', text: t('Rol van {n} gewijzigd', { n: m.name }) }); } catch (e: any) { toast({ kind: 'error', text: e.message }); }
  };
  const remove = async (m: any) => {
    if (!(await confirm({ title: t('{n} verwijderen uit {o}?', { n: m.name, o: ctx.tenant.name }), body: t('Toegang en API-tokens van deze persoon worden direct ingetrokken.'), confirmLabel: t('Verwijderen'), danger: true }))) return;
    try { await api.del(ctx.apiPath(`/admin/members/${m.id}`)); await inv(); q.refetch(); toast({ kind: 'success', text: t('Lid verwijderd') }); } catch (e: any) { toast({ kind: 'error', text: e.message }); }
  };
  const resetMfa = async (m: any) => {
    if (!(await confirm({ title: t('MFA resetten voor {n}?', { n: m.name }), body: t('Gebruik dit als iemand zijn telefoon kwijt is. De persoon wordt afgemeld en stelt MFA opnieuw in bij de volgende login.'), confirmLabel: t('Resetten'), danger: true }))) return;
    try { await api.post(ctx.apiPath(`/admin/members/${m.id}/reset-mfa`)); q.refetch(); toast({ kind: 'success', text: t('MFA gereset') }); } catch (e: any) { toast({ kind: 'error', text: e.message }); }
  };
  const roleOpts = Object.entries(ROLE).filter(([r]) => r !== 'owner' || ctx.isOwner).map(([v, l]) => ({ value: v, label: t(l) }));
  return (
    <div className="space-y-6">
      <Card padded={false} title={<span className="flex items-center gap-2"><Users className="h-4 w-4" />{t('Leden')}</span>} action={<Button size="sm" variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => { setOpen(true); setLinks([]); }}>{t('Uitnodigen')}</Button>}>
        {q.isLoading ? <SkeletonRows rows={3} /> : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {q.data?.members.map((m: any) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-800 dark:bg-brand-900 dark:text-brand-200" aria-hidden>{m.name.split(' ').map((p: string) => p[0]).slice(0, 2).join('')}</span>
                <div className="min-w-0 flex-1"><p className="font-medium">{m.name} {m.id === me?.user.id && <span className="text-slate-500">({t('jij')})</span>}</p><p className="truncate text-xs text-slate-500">{m.email} · {m.last_login_at ? t('laatst ingelogd {x}', { x: relative(m.last_login_at) }) : t('nog nooit ingelogd')}</p></div>
                {m.mfa_enabled ? <Badge tone="green">MFA</Badge> : <Badge tone="amber">{t('geen MFA')}</Badge>}
                <select aria-label={t('Rol van {n}', { n: m.name })} className="input h-9 w-36 py-1" value={m.role} disabled={m.id === me?.user.id || (m.role === 'owner' && !ctx.isOwner)} onChange={(e) => changeRole(m, e.target.value)}>
                  {roleOpts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}{m.role === 'owner' && !ctx.isOwner && <option value="owner">{t('Eigenaar')}</option>}
                </select>
                {ctx.isOwner && m.mfa_enabled && m.id !== me?.user.id && <Button size="sm" variant="ghost" icon={<KeyRound className="h-4 w-4" />} onClick={() => resetMfa(m)} title={t('MFA resetten')} aria-label={t('MFA resetten voor {n}', { n: m.name })} />}
                {m.id !== me?.user.id && m.role !== 'owner' && <Button size="sm" variant="ghost" icon={<UserMinus className="h-4 w-4" />} onClick={() => remove(m)} aria-label={t('{n} verwijderen', { n: m.name })} />}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {!!q.data?.invitations.length && (
        <Card padded={false} title={t('Openstaande uitnodigingen')}>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {q.data.invitations.map((i: any) => (
              <li key={i.id} className="flex items-center gap-3 px-5 py-3 text-sm"><Mail className="h-4 w-4 text-slate-400" /><span className="flex-1">{i.email}</span><Badge>{lbl(ROLE, i.role)}</Badge>
                <span className="text-xs text-slate-500">{t('verloopt {d}', { d: date(i.expires_at) })}</span>
                <Button size="sm" variant="ghost" aria-label={t('Intrekken')} icon={<Trash2 className="h-4 w-4" />} onClick={async () => { await api.del(ctx.apiPath(`/admin/invitations/${i.id}`)); q.refetch(); }} /></li>
            ))}
          </ul>
        </Card>
      )}
      <Card title={t('Rollen')}>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">{Object.keys(ROLE).map((r) => <div key={r}><dt className="inline font-semibold">{lbl(ROLE, r)}: </dt><dd className="inline text-slate-600 dark:text-slate-400">{lbl(ROLE_HELP, r)}</dd></div>)}</dl>
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title={t('Collega\'s uitnodigen')}
        footer={links.length ? <Button variant="primary" onClick={() => setOpen(false)}>{t('Klaar')}</Button> : <><Button onClick={() => setOpen(false)}>{t('Annuleren')}</Button><Button variant="primary" loading={busy} disabled={!emails.includes('@')} onClick={invite}>{t('Uitnodigen')}</Button></>}>
        {links.length ? (
          <div className="space-y-3">
            <p className="text-sm">{t('Stuur deze persoonlijke link(s). Ze zijn 14 dagen geldig. Als jullie SSO gebruiken, logt de persoon daarmee in.')}</p>
            {links.map((l) => <div key={l.email}><p className="mb-1 text-sm font-medium">{l.email}</p><CopyField value={l.link} label={t('Uitnodigingslink voor {e}', { e: l.email })} /></div>)}
          </div>
        ) : (
          <div className="space-y-4">
            <Field label={t('E-mailadressen')} help={t('Meerdere adressen scheiden met een komma of nieuwe regel')} htmlFor="inv-emails"><Textarea id="inv-emails" rows={3} autoFocus value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="naam@organisatie.nl" /></Field>
            <Field label={t('Rol')} htmlFor="inv-role" help={lbl(ROLE_HELP, role)}><Select id="inv-role" value={role} onChange={(e) => setRole(e.target.value)} options={roleOpts.filter((o) => o.value !== 'owner')} /></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Security() {
  const t = useT();
  const ctx = useTenant();
  const save = useSaveSettings();
  const confirm = useConfirm();
  const noMfa = ctx.members.filter((m) => !m.mfa_enabled);
  const toggle = async (v: boolean) => {
    if (v && !(await confirm({ title: t('MFA verplichten?'), body: noMfa.length ? t('{n} leden hebben nog geen MFA. Zij worden bij hun volgende bezoek gevraagd het in te stellen. Leden die via SSO inloggen, volgen de MFA van hun identity provider.', { n: noMfa.length }) : t('Alle leden hebben MFA al ingesteld.'), confirmLabel: t('Verplichten') }))) return;
    save({ require_mfa: v }, v ? t('MFA is nu verplicht') : t('MFA is niet meer verplicht'));
  };
  return (
    <Card title={<span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" />{t('Toegangsbeleid')}</span>}>
      <div className="space-y-5">
        <Toggle checked={ctx.tenant.require_mfa} onChange={toggle} label={t('Tweestapsverificatie (MFA) verplicht voor alle leden')}
          description={t('Aanbevolen voor BIO/NIS2. Geldt voor inloggen met wachtwoord; bij SSO bepaalt jullie identity provider de MFA.')} />
        {noMfa.length > 0 && <p className="text-sm text-amber-700 dark:text-amber-400">{t('Zonder MFA')}: {noMfa.map((m) => m.name).join(', ')}</p>}
        <p className="text-sm text-slate-600 dark:text-slate-400">{t('Single sign-on (Microsoft Entra ID, Google, Okta, ADFS…) stel je in op het tabblad SSO. Je kunt daar ook afdwingen dat iedereen met jullie e-maildomein via SSO inlogt.')}</p>
      </div>
    </Card>
  );
}

const EMPTY_SSO = { type: 'oidc', name: '', domains: '', enforce: false, jit: true, default_role: 'viewer', enabled: true, config: { issuer: '', client_id: '', client_secret: '', entry_point: '', idp_issuer: '', idp_cert: '', email_attribute: '' } as Record<string, string> };

function Sso() {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const confirm = useConfirm();
  const q = useQuery({ queryKey: ['t', ctx.apiPath(''), '/admin/sso'], queryFn: () => api.get<any[]>(ctx.apiPath('/admin/sso')) });
  const [edit, setEdit] = useState<any | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const test = async (p: any) => {
    setBusy(p.id);
    try { const r = await api.post(ctx.apiPath(`/admin/sso/${p.id}/test`)); toast({ kind: r.ok ? 'success' : 'error', text: r.message }); q.refetch(); } catch (e: any) { toast({ kind: 'error', text: e.message }); } finally { setBusy(null); }
  };
  const del = async (p: any) => {
    if (!(await confirm({ title: t('SSO-koppeling "{n}" verwijderen?', { n: p.name }), body: t('Leden die alleen via SSO inloggen, kunnen dan niet meer inloggen tot ze een wachtwoord instellen.'), confirmLabel: t('Verwijderen'), danger: true }))) return;
    await api.del(ctx.apiPath(`/admin/sso/${p.id}`)); q.refetch();
  };
  return (
    <div className="space-y-6">
      <Card padded={false} title={t('Single sign-on')} action={<Button size="sm" variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ ...EMPTY_SSO, config: { ...EMPTY_SSO.config } })}>{t('Koppeling')}</Button>}>
        {q.isLoading ? <SkeletonRows rows={2} /> : !q.data?.length ? (
          <EmptyState icon={<Link2 className="h-6 w-6" />} title={t('Nog geen SSO ingesteld')} action={<Button variant="primary" onClick={() => setEdit({ ...EMPTY_SSO, config: { ...EMPTY_SSO.config } })}>{t('SSO instellen')}</Button>}>
            {t('Laat collega\'s inloggen met hun werkaccount via OpenID Connect (Entra ID, Google, Okta) of SAML 2.0 (ADFS, eHerkenning-makelaars).')}</EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {q.data.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-4 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{p.name} <Badge>{p.type.toUpperCase()}</Badge> {!p.enabled && <Badge tone="amber">{t('Uit')}</Badge>} {p.enforce && <Badge tone="violet">{t('Afgedwongen')}</Badge>}</p>
                  <p className="text-xs text-slate-500">{p.domains.length ? p.domains.join(', ') : t('Geen domeinen')} · {t('nieuwe gebruikers krijgen rol {r}', { r: lbl(ROLE, p.default_role) })}</p>
                  {p.last_test_at && <p className={`text-xs ${p.last_test_ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'}`}>{t('Laatste test {x}', { x: relative(p.last_test_at) })}: {p.last_test_message}</p>}
                </div>
                <Button size="sm" icon={<FlaskConical className="h-4 w-4" />} loading={busy === p.id} onClick={() => test(p)}>{t('Testen')}</Button>
                <a className="inline-flex h-8 items-center rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-50 dark:border-slate-700" href={p.login_url} target="_blank" rel="noreferrer">{t('Inloggen proberen')}</a>
                <Button size="sm" onClick={() => setEdit({ ...p, domains: p.domains.join(', '), config: { ...EMPTY_SSO.config, ...p.config, client_secret: '' } })}>{t('Bewerken')}</Button>
                <Button size="sm" variant="ghost" aria-label={t('Verwijderen')} icon={<Trash2 className="h-4 w-4" />} onClick={() => del(p)} />
              </li>
            ))}
          </ul>
        )}
      </Card>
      {edit && <SsoModal p={edit} onClose={() => { setEdit(null); q.refetch(); }} />}
    </div>
  );
}

function SsoModal({ p, onClose }: { p: any; onClose: () => void }) {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const [f, setF] = useState(p);
  const [saved, setSaved] = useState<any>(p.id ? p : null);
  const [busy, setBusy] = useState(false);
  const c = f.config;
  const setC = (k: string, v: string) => setF({ ...f, config: { ...c, [k]: v } });
  const save = async () => {
    setBusy(true);
    const config = f.type === 'oidc' ? { issuer: c.issuer, client_id: c.client_id, ...(c.client_secret ? { client_secret: c.client_secret } : {}), ...(c.allow_insecure ? { allow_insecure: true } : {}) }
      : { entry_point: c.entry_point, idp_issuer: c.idp_issuer || undefined, idp_cert: c.idp_cert, email_attribute: c.email_attribute || undefined };
    const body = { type: f.type, name: f.name, enabled: f.enabled, enforce: f.enforce, jit: f.jit, default_role: f.default_role, domains: String(f.domains).split(/[\s,;]+/).map((d) => d.trim().toLowerCase()).filter(Boolean), config };
    try {
      const r = p.id ? await api.patch(ctx.apiPath(`/admin/sso/${p.id}`), body) : await api.post(ctx.apiPath('/admin/sso'), body);
      setSaved(r); toast({ kind: 'success', text: t('SSO-koppeling opgeslagen') });
      if (p.id) onClose();
    } catch (e: any) { toast({ kind: 'error', text: e.message }); } finally { setBusy(false); }
  };
  const callback = `${location.origin}/api/auth/sso/oidc/callback`;
  return (
    <Modal open onClose={onClose} size="lg" title={p.id ? t('SSO-koppeling bewerken') : t('SSO-koppeling toevoegen')}
      footer={saved && !p.id ? <Button variant="primary" onClick={onClose}>{t('Klaar')}</Button> : <><Button onClick={onClose}>{t('Annuleren')}</Button><Button variant="primary" loading={busy} disabled={!f.name || (f.type === 'oidc' ? !c.issuer || !c.client_id : !c.entry_point || !c.idp_cert)} onClick={save}>{t('Opslaan')}</Button></>}>
      {saved && !p.id ? (
        <div className="space-y-4 text-sm">
          <p className="flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400"><Check className="h-4 w-4" />{t('Opgeslagen. Gebruik "Testen" om de verbinding te controleren.')}</p>
          {saved.type === 'saml' ? (<>
            <Field label={t('ACS-URL (Reply URL)')} htmlFor="acs"><CopyField value={saved.callback_url} label="ACS" /></Field>
            <Field label={t('SP-metadata')} htmlFor="md"><CopyField value={saved.metadata_url} label="metadata" /></Field>
          </>) : <Field label={t('Redirect-URI')} htmlFor="cb"><CopyField value={saved.callback_url} label="redirect" /></Field>}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Protocol')} htmlFor="sso-type"><Select id="sso-type" value={f.type} disabled={!!p.id} onChange={(e) => setF({ ...f, type: e.target.value })} options={[{ value: 'oidc', label: 'OpenID Connect (Entra ID, Google, Okta)' }, { value: 'saml', label: 'SAML 2.0 (ADFS e.a.)' }]} /></Field>
          <Field label={t('Naam')} help={t('Zoals gebruikers hem zien, bijv. "Microsoft-account"')} htmlFor="sso-name"><Input id="sso-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          {f.type === 'oidc' ? (<>
            <div className="rounded-lg bg-slate-50 p-3 text-xs sm:col-span-2 dark:bg-slate-800/60">{t('Registreer in je identity provider een webapplicatie met deze redirect-URI:')}<div className="mt-1.5"><CopyField value={callback} label="redirect" /></div></div>
            <Field label={t('Issuer-URL')} help="https://login.microsoftonline.com/<tenant-id>/v2.0" htmlFor="sso-iss" className="sm:col-span-2"><Input id="sso-iss" value={c.issuer} onChange={(e) => setC('issuer', e.target.value)} /></Field>
            <Field label="Client ID" htmlFor="sso-cid"><Input id="sso-cid" value={c.client_id} onChange={(e) => setC('client_id', e.target.value)} /></Field>
            <Field label="Client secret" help={p.config?.has_client_secret ? t('Leeg laten om het huidige geheim te behouden') : undefined} htmlFor="sso-sec"><Input id="sso-sec" type="password" autoComplete="off" value={c.client_secret} onChange={(e) => setC('client_secret', e.target.value)} /></Field>
          </>) : (<>
            <Field label={t('IdP SSO-URL (entry point)')} htmlFor="sso-ep" className="sm:col-span-2"><Input id="sso-ep" value={c.entry_point} onChange={(e) => setC('entry_point', e.target.value)} /></Field>
            <Field label={t('IdP-certificaat (X.509, PEM)')} htmlFor="sso-cert" className="sm:col-span-2"><Textarea id="sso-cert" rows={4} className="font-mono text-xs" value={c.idp_cert} onChange={(e) => setC('idp_cert', e.target.value)} /></Field>
            <Field label={t('IdP entity ID (optioneel)')} htmlFor="sso-iss2"><Input id="sso-iss2" value={c.idp_issuer} onChange={(e) => setC('idp_issuer', e.target.value)} /></Field>
            <Field label={t('E-mailattribuut (optioneel)')} htmlFor="sso-attr"><Input id="sso-attr" value={c.email_attribute} onChange={(e) => setC('email_attribute', e.target.value)} placeholder="email" /></Field>
          </>)}
          <Field label={t('E-maildomeinen')} help={t('Gebruikers met deze domeinen worden bij het inloggen automatisch naar SSO geleid')} htmlFor="sso-dom" className="sm:col-span-2"><Input id="sso-dom" value={f.domains} onChange={(e) => setF({ ...f, domains: e.target.value })} placeholder="gemeente.nl" /></Field>
          <Field label={t('Rol voor nieuwe gebruikers')} htmlFor="sso-role"><Select id="sso-role" value={f.default_role} onChange={(e) => setF({ ...f, default_role: e.target.value })} options={['viewer', 'editor', 'admin'].map((r) => ({ value: r, label: lbl(ROLE, r) }))} /></Field>
          <div className="space-y-3 sm:col-span-2">
            <Toggle checked={f.jit} onChange={(v) => setF({ ...f, jit: v })} label={t('Nieuwe gebruikers automatisch toevoegen (just-in-time)')} />
            <Toggle checked={f.enforce} onChange={(v) => setF({ ...f, enforce: v })} label={t('SSO afdwingen voor deze domeinen')} description={t('Inloggen met wachtwoord is dan niet meer mogelijk voor deze domeinen. Test eerst!')} />
            <Toggle checked={f.enabled} onChange={(v) => setF({ ...f, enabled: v })} label={t('Ingeschakeld')} />
          </div>
        </div>
      )}
    </Modal>
  );
}

function Integrations() {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const confirm = useConfirm();
  const inv = useInvalidateTenant();
  const q = useQuery({ queryKey: ['t', ctx.apiPath(''), '/admin/tokens'], queryFn: () => api.get<any>(ctx.apiPath('/admin/tokens')) });
  const [client, setClient] = useState<'claude' | 'chatgpt' | 'copilot' | 'other'>('claude');
  const [open, setOpen] = useState(false);
  const [tok, setTok] = useState({ name: '', write: false, expires: '365' });
  const [created, setCreated] = useState<string | null>(null);
  const mcp = ctx.mcp_url.startsWith('http://localhost') ? `${location.origin}/mcp` : ctx.mcp_url;
  const createTok = async () => {
    try { const r = await api.post(ctx.apiPath('/admin/tokens'), { name: tok.name, scopes: tok.write ? ['read', 'write'] : ['read'], expires_days: tok.expires === 'never' ? null : Number(tok.expires) }); setCreated(r.token); q.refetch(); inv(); }
    catch (e: any) { toast({ kind: 'error', text: e.message }); }
  };
  const revoke = async (kind: 'token' | 'oauth', id: string, name: string) => {
    if (!(await confirm({ title: t('Toegang van "{n}" intrekken?', { n: name }), confirmLabel: t('Intrekken'), danger: true }))) return;
    await api.del(ctx.apiPath(kind === 'token' ? `/admin/tokens/${id}` : `/admin/oauth/${encodeURIComponent(id)}`)); q.refetch(); inv(); toast({ kind: 'success', text: t('Ingetrokken') });
  };
  const steps: Record<typeof client, string[]> = {
    claude: [t('Open Claude → Instellingen → Connectors → "Aangepaste connector toevoegen".'), t('Plak de MCP-URL hieronder en klik op Toevoegen.'), t('Log in en kies deze organisatie op het toestemmingsscherm. Klaar.')],
    chatgpt: [t('Open ChatGPT → Instellingen → Connectors (developer mode) → "Connector maken".'), t('Plak de MCP-URL en kies authenticatie "OAuth".'), t('Log in en geef toestemming. Vraag daarna bijv.: "Welke applicaties lopen risico qua end-of-life?"')],
    copilot: [t('Copilot Studio: Tools → Toevoegen → Model Context Protocol. VS Code / GitHub Copilot: voeg een MCP-server toe in mcp.json.'), t('Gebruik de MCP-URL hieronder; Copilot ondersteunt OAuth of een API-token (Authorization: Bearer).'), t('Maak hieronder een API-token aan als je client geen OAuth ondersteunt.')],
    other: [t('Elke MCP-client met Streamable HTTP werkt (bijv. Cursor, Claude Code, eigen agents).'), t('Gebruik OAuth 2.1 (automatische registratie) of een API-token als Bearer-header.'), t('Schrijfacties komen altijd binnen als wijzigingsvoorstel dat een mens goedkeurt.')],
  };
  return (
    <div className="space-y-6">
      <Card title={<span className="flex items-center gap-2"><Plug className="h-4 w-4" />{t('Verbind je AI-assistent via MCP')}</span>}>
        <p className="mb-4 text-sm text-slate-600 dark:text-slate-400">{t('Met het Model Context Protocol kunnen Claude, ChatGPT en Copilot dit register raadplegen, met de rechten van de ingelogde gebruiker. Alles wordt gelogd in de audit-log.')}</p>
        <Field label={t('MCP-URL')} htmlFor="mcp"><CopyField value={mcp} label="MCP URL" /></Field>
        <div className="mt-5 inline-flex rounded-lg border border-slate-200 p-0.5 text-sm dark:border-slate-700" role="tablist">
          {(['claude', 'chatgpt', 'copilot', 'other'] as const).map((c) => <button key={c} role="tab" aria-selected={client === c} onClick={() => setClient(c)} className={`rounded-md px-3 py-1.5 ${client === c ? 'bg-brand-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>{c === 'claude' ? 'Claude' : c === 'chatgpt' ? 'ChatGPT' : c === 'copilot' ? 'Copilot' : t('Overig')}</button>)}
        </div>
        <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm">{steps[client].map((s, i) => <li key={i}>{s}</li>)}</ol>
        {client === 'copilot' && <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{JSON.stringify({ servers: { 'it-regieplatform': { type: 'http', url: mcp, headers: { Authorization: 'Bearer ${input:regie-token}' } } } }, null, 2)}</pre>}
      </Card>

      <Card padded={false} title={<span className="flex items-center gap-2"><Bot className="h-4 w-4" />{t('Verbonden AI-assistenten (OAuth)')}</span>}>
        {q.isLoading ? <SkeletonRows rows={2} /> : !q.data?.oauth.length ? <p className="px-5 py-4 text-sm text-slate-500">{t('Nog geen verbindingen. Volg de stappen hierboven.')}</p> : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {q.data.oauth.map((o: any) => (
              <li key={o.client_id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="flex-1"><span className="font-medium">{o.client_name}</span> <span className="text-slate-500">· {o.user_name}</span></span>
                {(o.scopes ?? []).map((s: string) => <Badge key={s} tone={s === 'write' ? 'violet' : 'slate'}>{s}</Badge>)}
                <span className="text-xs text-slate-500">{o.last_used_at ? t('gebruikt {x}', { x: relative(o.last_used_at) }) : t('nog niet gebruikt')}</span>
                <Button size="sm" variant="ghost" onClick={() => revoke('oauth', o.client_id, o.client_name)}>{t('Intrekken')}</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card padded={false} title={<span className="flex items-center gap-2"><KeyRound className="h-4 w-4" />{t('API-tokens')}</span>} action={<Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => { setOpen(true); setCreated(null); setTok({ name: '', write: false, expires: '365' }); }}>{t('Token aanmaken')}</Button>}>
        {q.isLoading ? <SkeletonRows rows={2} /> : !q.data?.tokens.length ? <p className="px-5 py-4 text-sm text-slate-500">{t('Voor scripts, integraties (bijv. TOPdesk, ServiceNow) en MCP-clients zonder OAuth.')}</p> : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {q.data.tokens.map((x: any) => (
              <li key={x.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="flex-1"><span className="font-medium">{x.name}</span> <code className="text-xs text-slate-500">{x.prefix}…</code><span className="block text-xs text-slate-500">{x.user_name} · {t('aangemaakt {d}', { d: date(x.created_at) })}{x.expires_at ? ` · ${t('verloopt {d}', { d: date(x.expires_at) })}` : ''}</span></span>
                {x.scopes.map((s: string) => <Badge key={s} tone={s === 'write' ? 'violet' : 'slate'}>{s}</Badge>)}
                <span className="text-xs text-slate-500">{x.last_used_at ? t('gebruikt {x}', { x: relative(x.last_used_at) }) : t('nog niet gebruikt')}</span>
                <Button size="sm" variant="ghost" onClick={() => revoke('token', x.id, x.name)}>{t('Intrekken')}</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title={created ? t('Kopieer je token') : t('API-token aanmaken')}
        footer={created ? <Button variant="primary" onClick={() => setOpen(false)}>{t('Ik heb hem gekopieerd')}</Button> : <><Button onClick={() => setOpen(false)}>{t('Annuleren')}</Button><Button variant="primary" disabled={!tok.name.trim()} onClick={createTok}>{t('Aanmaken')}</Button></>}>
        {created ? (
          <div className="space-y-3"><p className="text-sm text-amber-700 dark:text-amber-400">{t('Dit token wordt maar één keer getoond. Bewaar het in een wachtwoordkluis.')}</p><CopyField value={created} label="token" />
            <p className="text-xs text-slate-500">{t('Gebruik als header')}: <code>Authorization: Bearer {created.slice(0, 12)}…</code></p></div>
        ) : (
          <div className="space-y-4">
            <Field label={t('Naam')} help={t('Waarvoor is dit token? Bijv. "Copilot Studio" of "TOPdesk-sync"')} htmlFor="tok-name"><Input id="tok-name" autoFocus value={tok.name} onChange={(e) => setTok({ ...tok, name: e.target.value })} /></Field>
            <Toggle checked={tok.write} onChange={(v) => setTok({ ...tok, write: v })} label={t('Mag wijzigingen voorstellen en gegevens bijwerken (write)')} description={t('Zonder deze optie: alleen lezen.')} />
            <Field label={t('Geldigheid')} htmlFor="tok-exp"><Select id="tok-exp" value={tok.expires} onChange={(e) => setTok({ ...tok, expires: e.target.value })} options={[{ value: '30', label: t('30 dagen') }, { value: '90', label: t('90 dagen') }, { value: '365', label: t('1 jaar') }, { value: 'never', label: t('Onbeperkt') }]} /></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}

function AiSettings() {
  const t = useT();
  const s = useSettings();
  const save = useSaveSettings();
  const ctx = useTenant();
  const usage = useQuery({ queryKey: ['t', ctx.apiPath(''), '/admin/ai-usage'], queryFn: () => api.get<any[]>(ctx.apiPath('/admin/ai-usage')) });
  const [f, setF] = useState<any>(null);
  useEffect(() => { if (s.data && !f) setF({ provider: s.data.ai?.provider ?? 'none', model: s.data.ai?.model ?? '', base_url: s.data.ai?.base_url ?? '', api_key: '', redact_pii: s.data.ai?.redact_pii ?? true }); }, [s.data, f]);
  if (!f) return <SkeletonRows />;
  const submit = () => save({ ai: { provider: f.provider, model: f.model || undefined, base_url: f.base_url || '', api_key: f.api_key || undefined, redact_pii: f.redact_pii } }, t('AI-instellingen opgeslagen'));
  const totals = (usage.data ?? []).reduce((a, r) => ({ req: a.req + r.requests, tin: a.tin + r.tokens_in, tout: a.tout + r.tokens_out, red: a.red + r.redactions }), { req: 0, tin: 0, tout: 0, red: 0 });
  return (
    <div className="space-y-6">
      <Card title={<span className="flex items-center gap-2"><Sparkles className="h-4 w-4" />{t('Ingebouwde AI-assistent')}</span>}>
        <p className="mb-4 text-sm text-slate-600 dark:text-slate-400">{t('Kies het model waarmee de assistent in het platform werkt. Gebruik bij voorkeur jullie eigen (EU-gehoste) account. Sleutels worden versleuteld opgeslagen.')}</p>
        <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
          <Field label={t('Aanbieder')} htmlFor="ai-prov"><Select id="ai-prov" value={f.provider} onChange={(e) => setF({ ...f, provider: e.target.value })} options={[{ value: 'none', label: t('Uitgeschakeld') }, { value: 'anthropic', label: 'Anthropic (Claude)' }, { value: 'openai', label: t('OpenAI-compatibel (Azure OpenAI, Mistral, lokaal)') }]} /></Field>
          {f.provider !== 'none' && (<>
            <Field label={t('Model')} help={t('Leeg = standaardmodel')} htmlFor="ai-model"><Input id="ai-model" value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} /></Field>
            {f.provider === 'openai' && <Field label={t('Basis-URL')} help={t('Bijv. jullie Azure OpenAI- of EU-endpoint')} htmlFor="ai-url" className="sm:col-span-2"><Input id="ai-url" value={f.base_url} onChange={(e) => setF({ ...f, base_url: e.target.value })} placeholder="https://…/v1" /></Field>}
            <Field label={t('API-sleutel')} help={s.data?.ai?.has_api_key ? t('Er is een sleutel opgeslagen. Leeg laten om die te behouden.') : undefined} htmlFor="ai-key" className="sm:col-span-2"><Input id="ai-key" type="password" autoComplete="off" value={f.api_key} onChange={(e) => setF({ ...f, api_key: e.target.value })} /></Field>
            <div className="sm:col-span-2"><Toggle checked={f.redact_pii} onChange={(v) => setF({ ...f, redact_pii: v })} label={t('Persoonsgegevens maskeren')} description={t('E-mailadressen, telefoonnummers, BSN en IBAN worden vervangen vóór verzending naar het model.')} /></div>
          </>)}
        </div>
        <Button className="mt-5" variant="primary" onClick={submit}>{t('Opslaan')}</Button>
      </Card>
      <Card title={<span className="flex items-center gap-2"><Gauge className="h-4 w-4" />{t('Gebruik afgelopen 30 dagen')}</span>}>
        {!usage.data?.length ? <p className="text-sm text-slate-500">{t('Nog geen gebruik.')}</p> : (
          <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            <div><dt className="text-slate-500">{t('Vragen')}</dt><dd className="text-xl font-semibold">{num(totals.req)}</dd></div>
            <div><dt className="text-slate-500">{t('Tokens in')}</dt><dd className="text-xl font-semibold">{num(totals.tin)}</dd></div>
            <div><dt className="text-slate-500">{t('Tokens uit')}</dt><dd className="text-xl font-semibold">{num(totals.tout)}</dd></div>
            <div><dt className="text-slate-500">{t('Gemaskeerd')}</dt><dd className="text-xl font-semibold">{num(totals.red)}</dd></div>
          </dl>
        )}
      </Card>
    </div>
  );
}

function CustomFields() {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const confirm = useConfirm();
  const inv = useInvalidateTenant();
  const [f, setF] = useState({ label: '', type: 'text', options: '' });
  const add = async () => {
    const key = f.label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'f_$1').slice(0, 40) || 'veld';
    try {
      await api.post(ctx.apiPath('/e/custom_fields'), { key, label: f.label.trim(), type: f.type, options: f.type === 'select' ? f.options.split(',').map((o) => o.trim()).filter(Boolean) : [] });
      await inv(); setF({ label: '', type: 'text', options: '' }); toast({ kind: 'success', text: t('Veld toegevoegd') });
    } catch (e: any) { toast({ kind: 'error', text: e.code === 'DUPLICATE' ? t('Er bestaat al een veld met deze naam') : e.message }); }
  };
  const del = async (cf: any) => {
    if (!(await confirm({ title: t('Veld "{n}" verwijderen?', { n: cf.label }), body: t('Bestaande waarden blijven bewaard maar worden niet meer getoond.'), confirmLabel: t('Verwijderen'), danger: true }))) return;
    await api.del(ctx.apiPath(`/e/custom_fields/${cf.id}`)); await inv();
  };
  const TYPES = [{ value: 'text', label: t('Tekst') }, { value: 'number', label: t('Getal') }, { value: 'date', label: t('Datum') }, { value: 'select', label: t('Keuzelijst') }, { value: 'boolean', label: t('Ja/nee') }];
  return (
    <Card title={<span className="flex items-center gap-2"><ListPlus className="h-4 w-4" />{t('Vrije velden op applicaties')}</span>}>
      <p className="mb-4 text-sm text-slate-600 dark:text-slate-400">{t('Voeg eigen velden toe, zoals "Kostenplaats" of "Contract-ID TOPdesk". Ze verschijnen op elke applicatie en in de API/MCP.')}</p>
      {ctx.custom_fields.length > 0 && (
        <ul className="mb-5 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
          {ctx.custom_fields.map((cf) => <li key={cf.id} className="flex items-center gap-3 px-4 py-2.5 text-sm"><span className="flex-1 font-medium">{cf.label}</span><code className="text-xs text-slate-500">{cf.key}</code>
            <Badge>{TYPES.find((x) => x.value === cf.type)?.label}</Badge>{cf.options?.length > 0 && <span className="text-xs text-slate-500">{cf.options.join(', ')}</span>}
            <Button size="sm" variant="ghost" aria-label={t('Verwijderen')} icon={<Trash2 className="h-4 w-4" />} onClick={() => del(cf)} /></li>)}
        </ul>
      )}
      <form className="grid gap-3 sm:grid-cols-[1fr_160px_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <Field label={t('Naam van het veld')} htmlFor="cf-label"><Input id="cf-label" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
        <Field label={t('Type')} htmlFor="cf-type"><Select id="cf-type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} options={TYPES} /></Field>
        {f.type === 'select' ? <Field label={t('Opties (komma-gescheiden)')} htmlFor="cf-opts"><Input id="cf-opts" value={f.options} onChange={(e) => setF({ ...f, options: e.target.value })} /></Field> : <span />}
        <Button type="submit" variant="primary" disabled={!f.label.trim() || (f.type === 'select' && !f.options.trim())}>{t('Toevoegen')}</Button>
      </form>
    </Card>
  );
}

const TASK_LABELS: Record<string, string> = {
  import: 'Importeren', create_application: 'Applicatie toevoegen', edit_application: 'Applicatie bewerken', verify_application: 'Applicatie verifiëren',
  complete_task: 'Taken afhandelen', start_campaign: 'Verificatieronde starten', review_change: 'Voorstel beoordelen', harmonise: 'Dubbeling harmoniseren', time_assessment: 'TIME-beoordeling',
};
function CesReport() {
  const t = useT();
  const ctx = useTenant();
  const q = useQuery({ queryKey: ['t', ctx.apiPath(''), '/ces'], queryFn: () => api.get<any[]>(ctx.apiPath('/ces')) });
  return (
    <Card padded={false} title={t('Customer Effort Score per taak')}>
      <p className="px-5 pt-4 text-sm text-slate-600 dark:text-slate-400">{t('Na belangrijke taken vragen we gebruikers (maximaal eens per 14 dagen) hoe makkelijk het was, op een schaal van 1 tot 10. Doel: 9 of hoger.')}</p>
      {q.isLoading ? <SkeletonRows rows={3} /> : !q.data?.length ? <p className="px-5 py-6 text-sm text-slate-500">{t('Nog geen antwoorden.')}</p> : (
        <table className="mt-3 w-full text-sm">
          <caption className="sr-only">CES</caption>
          <thead className="border-y border-slate-100 bg-slate-50 text-left text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900/60"><tr><th className="px-5 py-2">{t('Taak')}</th><th className="px-5 py-2 text-right">CES</th><th className="px-5 py-2 text-right">{t('Antwoorden')}</th><th className="px-5 py-2 text-right">{t('Score 9–10')}</th><th className="px-5 py-2">{t('Laatste')}</th></tr></thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {q.data.map((r) => (
              <tr key={r.task_key}>
                <td className="px-5 py-2">{t(TASK_LABELS[r.task_key] ?? r.task_key)}</td>
                <td className="px-5 py-2 text-right"><span className={`font-semibold tabular-nums ${r.avg >= 9 ? 'text-emerald-700 dark:text-emerald-400' : r.avg >= 7 ? 'text-amber-700 dark:text-amber-400' : 'text-red-600'}`}>{r.avg.toFixed(1)}</span></td>
                <td className="px-5 py-2 text-right tabular-nums">{r.n}</td>
                <td className="px-5 py-2 text-right tabular-nums">{Math.round((r.promoters / r.n) * 100)}%</td>
                <td className="px-5 py-2 text-slate-500">{dateTime(r.last)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
