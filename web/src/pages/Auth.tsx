import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Building2, KeyRound, Lock, ShieldCheck, Sparkles, ChevronRight, Plus, Copy, Check } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useT, useI18n } from '../lib/i18n';
import { useMe, useRefreshMe } from '../lib/session';
import { Button, Field, Input, Select, Spinner, Badge } from '../components/ui';

export function AuthShell({ children, title, subtitle, wide }: { children: ReactNode; title: ReactNode; subtitle?: ReactNode; wide?: boolean }) {
  const t = useT();
  const { locale, setLocale } = useI18n();
  return (
    <div className="flex min-h-screen">
      <div className="hidden w-[44%] flex-col justify-between bg-gradient-to-br from-brand-800 via-brand-700 to-brand-900 p-10 text-white lg:flex">
        <div className="flex items-center gap-2 text-lg font-semibold"><img src="/favicon.svg" alt="" className="h-8 w-8 rounded-lg ring-1 ring-white/30" />IT Regieplatform</div>
        <div>
          <h2 className="text-3xl font-semibold leading-tight">{t('De actuele bron van waarheid over je applicatielandschap.')}</h2>
          <ul className="mt-8 space-y-4 text-brand-50">
            {[
              [<Sparkles key="a" className="h-5 w-5" />, t('Vraag het aan Copilot, Claude of ChatGPT via de ingebouwde MCP-koppeling')],
              [<ShieldCheck key="b" className="h-5 w-5" />, t('BIO, NIS2, AVG en AI Act in één overzicht')],
              [<Building2 key="c" className="h-5 w-5" />, t('Van Excel naar levend register in 10 minuten')],
            ].map(([icon, text], i) => <li key={i} className="flex items-start gap-3">{icon}<span>{text}</span></li>)}
          </ul>
        </div>
        <p className="text-sm text-brand-200">{t('Europees gehost · Multitenant · SSO & MFA per organisatie')}</p>
      </div>
      <div className="flex flex-1 flex-col">
        <div className="flex justify-end p-4">
          <button className="text-sm text-slate-600 hover:text-slate-900 dark:text-slate-400" onClick={() => setLocale(locale === 'nl' ? 'en' : 'nl')}>{locale === 'nl' ? 'English' : 'Nederlands'}</button>
        </div>
        <main className="flex flex-1 items-center justify-center px-4 pb-16">
          <div className={wide ? 'w-full max-w-2xl' : 'w-full max-w-sm'}>
            <div className="mb-8 flex items-center gap-2 lg:hidden"><img src="/favicon.svg" alt="" className="h-8 w-8" /><span className="font-semibold">IT Regieplatform</span></div>
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            {subtitle && <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>}
            <div className="mt-7">{children}</div>
          </div>
        </main>
      </div>
    </div>
  );
}

function safeNext(n: string | null) { return n && n.startsWith('/') && !n.startsWith('//') ? n : '/'; }

export function LoginPage() {
  const t = useT();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const refresh = useRefreshMe();
  const next = safeNext(sp.get('next'));
  const [step, setStep] = useState<'email' | 'password'>('email');
  const [email, setEmail] = useState(localStorage.getItem('rp-last-email') ?? '');
  const [password, setPassword] = useState('');
  const [sso, setSso] = useState<{ name: string; url: string; enforce: boolean; tenant: string } | null>(null);
  const [error, setError] = useState(sp.get('error') ?? '');
  const [busy, setBusy] = useState(false);
  const pwRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (step === 'password') pwRef.current?.focus(); }, [step]);

  const onEmail = async (e: FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      const r = await api.post('/api/auth/discover', { email });
      localStorage.setItem('rp-last-email', email);
      if (r.method === 'sso') {
        setSso({ name: r.provider.name, url: `${r.url}?next=${encodeURIComponent(next)}`, enforce: r.enforce, tenant: r.provider.tenant });
        if (r.enforce) { window.location.href = `${r.url}?next=${encodeURIComponent(next)}`; return; }
      } else setSso(null);
      setStep('password');
    } catch (err: any) { setError(err.message); } finally { setBusy(false); }
  };
  const onPassword = async (e: FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      const r = await api.post('/api/auth/login', { email, password });
      await refresh();
      nav(r.mfaRequired ? `/mfa?next=${encodeURIComponent(next)}` : next, { replace: true });
    } catch (err: any) {
      if (err instanceof ApiError && err.code === 'SSO_REQUIRED') { window.location.href = err.data.url; return; }
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <AuthShell title={t('Inloggen')} subtitle={step === 'email' ? t('Vul je zakelijke e-mailadres in. Gebruikt je organisatie SSO, dan sturen we je direct door.') : email}>
      {error && <div role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-300">{error}</div>}
      {step === 'email' ? (
        <form onSubmit={onEmail} className="space-y-4" noValidate>
          <Field label={t('E-mailadres')} htmlFor="email">
            <Input id="email" type="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="naam@organisatie.nl" />
          </Field>
          <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={!email.includes('@')}>{t('Doorgaan')}<ArrowRight className="h-4 w-4" /></Button>
        </form>
      ) : (
        <form onSubmit={onPassword} className="space-y-4">
          {sso && (
            <>
              <a href={sso.url} className="flex w-full items-center justify-between rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 text-sm font-medium text-brand-800 hover:bg-brand-100 dark:border-brand-900 dark:bg-brand-950 dark:text-brand-200">
                <span className="flex items-center gap-2"><KeyRound className="h-4 w-4" />{t('Inloggen met {name}', { name: sso.name })}</span><ArrowRight className="h-4 w-4" />
              </a>
              <div className="relative py-1 text-center text-xs text-slate-500"><span className="bg-slate-50 px-2 dark:bg-slate-950">{t('of met wachtwoord')}</span></div>
            </>
          )}
          <Field label={t('Wachtwoord')} htmlFor="password">
            <Input ref={pwRef} id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={!password}>{t('Inloggen')}</Button>
          <button type="button" className="w-full text-center text-sm text-slate-600 hover:underline dark:text-slate-400" onClick={() => { setStep('email'); setPassword(''); setError(''); }}>{t('Ander e-mailadres gebruiken')}</button>
        </form>
      )}
      <p className="mt-8 text-center text-sm text-slate-600 dark:text-slate-400">{t('Nog geen account?')} <Link to="/signup" className="link">{t('Start gratis')}</Link></p>
    </AuthShell>
  );
}

export function SignupPage() {
  const t = useT();
  const nav = useNavigate();
  const refresh = useRefreshMe();
  const [f, setF] = useState({ name: '', email: '', password: '', organization: '', template: 'demo' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(''); setErrors({}); setBusy(true);
    try {
      const r = await api.post('/api/auth/signup', f);
      await refresh();
      nav(`/t/${r.tenant.slug}?welcome=1`, { replace: true });
    } catch (err: any) { setError(err.message); setErrors(err.fields ?? {}); } finally { setBusy(false); }
  };
  return (
    <AuthShell title={t('Start met IT Regieplatform')} subtitle={t('Binnen een minuut een eigen, afgeschermde omgeving voor je organisatie.')}>
      {error && <div role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-300">{error}</div>}
      <form onSubmit={submit} className="space-y-4">
        <Field label={t('Je naam')} htmlFor="name" error={errors.name}><Input id="name" autoComplete="name" required value={f.name} onChange={set('name')} /></Field>
        <Field label={t('Zakelijk e-mailadres')} htmlFor="email" error={errors.email}><Input id="email" type="email" autoComplete="email" required value={f.email} onChange={set('email')} /></Field>
        <Field label={t('Wachtwoord')} htmlFor="password" error={errors.password} help={t('Minimaal 10 tekens. Een zin werkt goed.')}>
          <Input id="password" type="password" autoComplete="new-password" required minLength={10} value={f.password} onChange={set('password')} />
        </Field>
        <Field label={t('Organisatie')} htmlFor="org" error={errors.organization}><Input id="org" autoComplete="organization" required value={f.organization} onChange={set('organization')} placeholder={t('bijv. Gemeente Voorbeeld')} /></Field>
        <Field label={t('Beginnen met')} htmlFor="tpl">
          <Select id="tpl" value={f.template} onChange={set('template')} options={[
            { value: 'demo', label: t('Voorbeelddata (aanbevolen om rond te kijken)') },
            { value: 'gemma', label: t('Leeg, met GEMMA-capabilities (gemeenten)') },
            { value: 'generic', label: t('Leeg, met algemene capabilities') },
            { value: 'empty', label: t('Helemaal leeg') },
          ]} />
        </Field>
        <Button type="submit" variant="primary" className="w-full" loading={busy}>{t('Account aanmaken')}</Button>
        <p className="text-xs text-slate-500">{t('Je gegevens blijven van jou. Je kunt alles op elk moment exporteren.')}</p>
      </form>
      <p className="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">{t('Al een account?')} <Link to="/login" className="link">{t('Inloggen')}</Link></p>
    </AuthShell>
  );
}

export function MfaPage() {
  const t = useT();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const refresh = useRefreshMe();
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault(); setError(''); setBusy(true);
    try { await api.post('/api/auth/mfa/verify', { code }); await refresh(); nav(safeNext(sp.get('next')), { replace: true }); }
    catch (err: any) { setError(err.message); setCode(''); } finally { setBusy(false); }
  };
  useEffect(() => { if (!recovery && /^\d{6}$/.test(code)) submit(); }, [code]); // eslint-disable-line
  return (
    <AuthShell title={t('Verificatie in twee stappen')} subtitle={recovery ? t('Vul een van je herstelcodes in.') : t('Vul de 6-cijferige code uit je authenticator-app in.')}>
      {error && <div role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-300">{error}</div>}
      <form onSubmit={submit} className="space-y-4">
        <Field label={recovery ? t('Herstelcode') : t('Code')} htmlFor="code">
          <Input id="code" autoFocus autoComplete="one-time-code" inputMode={recovery ? 'text' : 'numeric'} maxLength={recovery ? 11 : 6}
            placeholder={recovery ? 'xxxxx-xxxxx' : '123456'} className="text-center text-lg tracking-[0.3em]" value={code}
            onChange={(e) => setCode(recovery ? e.target.value.trim() : e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={code.length < 6}>{t('Verifiëren')}</Button>
        <button type="button" className="w-full text-center text-sm text-slate-600 hover:underline dark:text-slate-400" onClick={() => { setRecovery(!recovery); setCode(''); }}>
          {recovery ? t('Code uit app gebruiken') : t('Geen toegang tot je app? Gebruik een herstelcode')}
        </button>
      </form>
    </AuthShell>
  );
}

export function InvitePage() {
  const t = useT();
  const { token } = useParams();
  const nav = useNavigate();
  const { data: me } = useMe();
  const refresh = useRefreshMe();
  const [inv, setInv] = useState<any>(null);
  const [error, setError] = useState('');
  const [f, setF] = useState({ name: '', password: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get(`/api/auth/invitations/${token}`).then(setInv).catch((e) => setError(e.message)); }, [token]);
  const accept = async (e?: FormEvent) => {
    e?.preventDefault(); setBusy(true); setError('');
    try { const r = await api.post(`/api/auth/invitations/${token}/accept`, me ? {} : f); await refresh(); nav(`/t/${r.slug}?welcome=1`); }
    catch (err: any) { setError(err.message); } finally { setBusy(false); }
  };
  if (!inv && !error) return <AuthShell title={t('Uitnodiging')}><Spinner /></AuthShell>;
  if (!inv) return <AuthShell title={t('Uitnodiging')}><p className="text-sm text-red-700">{error}</p><Link to="/login" className="link mt-4 inline-block">{t('Naar inloggen')}</Link></AuthShell>;
  return (
    <AuthShell title={t('Je bent uitgenodigd voor {org}', { org: inv.tenant_name })} subtitle={t('Als {role} voor {email}', { role: t(inv.role === 'admin' ? 'beheerder' : inv.role === 'editor' ? 'bewerker' : 'lezer'), email: inv.email })}>
      {error && <div role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-300">{error}</div>}
      {inv.sso ? (
        <a href={inv.sso.url} className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-700"><KeyRound className="h-4 w-4" />{t('Accepteren met {name}', { name: inv.sso.name })}</a>
      ) : me ? (
        <Button variant="primary" className="w-full" loading={busy} onClick={() => accept()}>{t('Uitnodiging accepteren')}</Button>
      ) : inv.has_account ? (
        <Link to={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} className="flex w-full items-center justify-center rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-700">{t('Log in om te accepteren')}</Link>
      ) : (
        <form onSubmit={accept} className="space-y-4">
          <Field label={t('Je naam')} htmlFor="n"><Input id="n" required autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label={t('Kies een wachtwoord')} htmlFor="p" help={t('Minimaal 10 tekens.')}><Input id="p" type="password" required minLength={10} autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
          <Button type="submit" variant="primary" className="w-full" loading={busy}>{t('Account aanmaken en accepteren')}</Button>
        </form>
      )}
    </AuthShell>
  );
}

export function SelectTenantPage() {
  const t = useT();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [creating, setCreating] = useState(sp.get('new') === '1' || !me?.tenants.length);
  const [name, setName] = useState('');
  const [template, setTemplate] = useState('gemma');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const create = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { const r = await api.post('/api/auth/tenants', { name, template }); await qc.invalidateQueries({ queryKey: ['me'] }); nav(`/t/${r.slug}?welcome=1`); }
    catch (err: any) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <AuthShell title={creating ? t('Nieuwe organisatie') : t('Kies een organisatie')} subtitle={creating ? t('Elke organisatie is volledig afgeschermd, met eigen gebruikers, SSO en gegevens.') : undefined}>
      {!creating && (
        <ul className="space-y-2">
          {me?.tenants.map((tn) => (
            <li key={tn.id}>
              <Link to={`/t/${tn.slug}`} className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-3 hover:border-brand-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <span><span className="block font-medium">{tn.name}</span><span className="text-xs text-slate-500">{t(tn.role === 'owner' ? 'Eigenaar' : tn.role === 'admin' ? 'Beheerder' : tn.role === 'editor' ? 'Bewerker' : 'Lezer')}</span></span>
                {tn.access !== 'OK' ? <Badge tone="amber"><Lock className="h-3 w-3" />{t('Actie nodig')}</Badge> : <ChevronRight className="h-4 w-4 text-slate-400" />}
              </Link>
            </li>
          ))}
          <li><button onClick={() => setCreating(true)} className="flex w-full items-center gap-2 rounded-lg border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-600 hover:border-brand-400 hover:text-brand-700 dark:border-slate-700 dark:text-slate-300"><Plus className="h-4 w-4" />{t('Nieuwe organisatie')}</button></li>
        </ul>
      )}
      {creating && (
        <form onSubmit={create} className="space-y-4">
          {error && <div role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div>}
          <Field label={t('Naam organisatie')} htmlFor="on"><Input id="on" required autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label={t('Beginnen met')} htmlFor="ot">
            <Select id="ot" value={template} onChange={(e) => setTemplate(e.target.value)} options={[
              { value: 'gemma', label: t('GEMMA-capabilities (gemeenten)') }, { value: 'generic', label: t('Algemene capabilities') },
              { value: 'demo', label: t('Voorbeelddata') }, { value: 'empty', label: t('Helemaal leeg') }]} />
          </Field>
          <Button type="submit" variant="primary" className="w-full" loading={busy}>{t('Organisatie aanmaken')}</Button>
          {!!me?.tenants.length && <button type="button" onClick={() => setCreating(false)} className="w-full text-center text-sm text-slate-600 hover:underline">{t('Terug')}</button>}
        </form>
      )}
    </AuthShell>
  );
}

/** Shown when a session may not (yet) access a tenant: SSO required, MFA set-up/verification, no membership. */
export function AccessGatePage({ reason, tenantName, tenantSlug }: { reason: string; tenantName?: string; tenantSlug?: string }) {
  const t = useT();
  const refresh = useRefreshMe();
  const nav = useNavigate();
  const [setup, setSetup] = useState<{ qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const start = async () => { setError(''); try { setSetup(await api.post('/api/auth/mfa/setup')); } catch (e: any) { setError(e.message); } };
  const enable = async (e: FormEvent) => { e.preventDefault(); setError(''); try { const r = await api.post('/api/auth/mfa/enable', { code }); setCodes(r.recoveryCodes); } catch (err: any) { setError(err.message); } };
  if (reason === 'MFA_SETUP_REQUIRED') {
    return (
      <AuthShell title={t('Beveilig je account')} subtitle={t('{org} vereist verificatie in twee stappen. Dit kost ongeveer een minuut.', { org: tenantName ?? '' })}>
        {error && <div role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div>}
        {codes ? (
          <div className="space-y-4">
            <p className="text-sm">{t('Bewaar deze herstelcodes op een veilige plek. Elke code werkt één keer.')}</p>
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-3 font-mono text-sm dark:bg-slate-800">{codes.map((c) => <span key={c}>{c}</span>)}</div>
            <Button icon={copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} onClick={() => { navigator.clipboard.writeText(codes.join('\n')); setCopied(true); }}>{copied ? t('Gekopieerd') : t('Kopiëren')}</Button>
            <Button variant="primary" className="w-full" onClick={async () => { await refresh(); nav(`/t/${tenantSlug}`); }}>{t('Ik heb ze bewaard — doorgaan')}</Button>
          </div>
        ) : !setup ? (
          <Button variant="primary" className="w-full" onClick={start}>{t('Instellen')}</Button>
        ) : (
          <form onSubmit={enable} className="space-y-4">
            <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-300">
              <li>{t('Open een authenticator-app (bijv. Microsoft Authenticator).')}</li>
              <li>{t('Scan de QR-code of voer de sleutel in.')}</li>
              <li>{t('Vul de code in die de app toont.')}</li>
            </ol>
            <img src={setup.qr} alt={t('QR-code voor authenticator-app')} className="mx-auto h-44 w-44 rounded-lg bg-white p-2" />
            <p className="break-all text-center font-mono text-xs text-slate-500">{setup.secret}</p>
            <Field label={t('Code uit de app')} htmlFor="c"><Input id="c" autoFocus inputMode="numeric" maxLength={6} className="text-center tracking-[0.3em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field>
            <Button type="submit" variant="primary" className="w-full" disabled={code.length !== 6}>{t('Activeren')}</Button>
          </form>
        )}
      </AuthShell>
    );
  }
  const msg = reason === 'SSO_REQUIRED' ? t('Deze organisatie vereist inloggen via de eigen identity provider (SSO).')
    : reason === 'MFA_REQUIRED' ? t('Deze organisatie vereist verificatie in twee stappen. Log opnieuw in en vul je code in.')
    : reason === 'SUSPENDED' ? t('Deze organisatie is tijdelijk gedeactiveerd. Neem contact op met je beheerder.')
    : t('Je hebt (nog) geen toegang tot deze organisatie. Vraag een beheerder om een uitnodiging.');
  return (
    <AuthShell title={t('Toegang tot {org}', { org: tenantName ?? t('deze organisatie') })} subtitle={msg}>
      <div className="flex flex-col gap-2">
        {(reason === 'SSO_REQUIRED' || reason === 'MFA_REQUIRED') && (
          <Button variant="primary" onClick={async () => { await api.post('/api/auth/logout'); window.location.href = `/login?next=/t/${tenantSlug}`; }}>{t('Opnieuw inloggen')}</Button>
        )}
        <Link to="/select" className="text-center text-sm text-slate-600 hover:underline">{t('Andere organisatie kiezen')}</Link>
      </div>
    </AuthShell>
  );
}
