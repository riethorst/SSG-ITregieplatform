import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, KeyRound, Laptop, ShieldCheck, ShieldOff } from 'lucide-react';
import { useT, useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { useMe, useRefreshMe } from '../lib/session';
import { relative } from '../lib/format';
import { applyTheme } from '../components/Layout';
import { SimpleShell } from '../components/SimpleShell';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, SkeletonRows, useConfirm, useToast } from '../components/ui';

function RecoveryCodes({ codes }: { codes: string[] }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p className="mb-2 text-sm">{t('Bewaar deze herstelcodes op een veilige plek. Elke code werkt één keer als je je telefoon kwijt bent.')}</p>
      <ul className="grid grid-cols-2 gap-1 rounded-lg bg-slate-50 p-3 font-mono text-sm dark:bg-slate-800">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <Button className="mt-2" size="sm" icon={copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} onClick={() => { navigator.clipboard.writeText(codes.join('\n')); setCopied(true); }}>{copied ? t('Gekopieerd') : t('Kopiëren')}</Button>
    </div>
  );
}

export default function Account() {
  const t = useT();
  const { locale, setLocale } = useI18n();
  const { data: me } = useMe();
  const refresh = useRefreshMe();
  const toast = useToast();
  const confirm = useConfirm();
  const [name, setName] = useState(me?.user.name ?? '');
  const [pw, setPw] = useState({ current: '', next: '' });
  const [pwErr, setPwErr] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [mfa, setMfa] = useState<null | { step: 'setup'; qr: string; secret: string } | { step: 'codes'; codes: string[] } | { step: 'disable' | 'regen' }>(null);
  const [code, setCode] = useState('');
  const [mfaErr, setMfaErr] = useState('');
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => api.get<any[]>('/api/auth/sessions') });
  if (!me) return null;

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault(); setBusy('profile');
    try { await api.patch('/api/auth/me', { name }); await refresh(); toast({ kind: 'success', text: t('Profiel opgeslagen') }); } catch (er: any) { toast({ kind: 'error', text: er.message }); } finally { setBusy(null); }
  };
  const changePw = async (e: FormEvent) => {
    e.preventDefault(); setPwErr('');
    if (pw.next.length < 12) { setPwErr(t('Gebruik minimaal 12 tekens')); return; }
    setBusy('pw');
    try { await api.post('/api/auth/password', { current: pw.current || undefined, password: pw.next }); setPw({ current: '', next: '' }); toast({ kind: 'success', text: t('Wachtwoord gewijzigd') }); await refresh(); }
    catch (er: any) { setPwErr(er.message); } finally { setBusy(null); }
  };
  const startMfa = async () => { setMfaErr(''); setCode(''); try { const r = await api.post('/api/auth/mfa/setup'); setMfa({ step: 'setup', qr: r.qr, secret: r.secret }); } catch (er: any) { toast({ kind: 'error', text: er.message }); } };
  const mfaAction = async (e: FormEvent) => {
    e.preventDefault(); setMfaErr(''); if (!mfa) return;
    setBusy('mfa');
    try {
      if (mfa.step === 'setup') { const r = await api.post('/api/auth/mfa/enable', { code }); setMfa({ step: 'codes', codes: r.recoveryCodes }); await refresh(); }
      else if (mfa.step === 'regen') { const r = await api.post('/api/auth/mfa/recovery-codes', { code }); setMfa({ step: 'codes', codes: r.recoveryCodes }); await refresh(); }
      else if (mfa.step === 'disable') { await api.post('/api/auth/mfa/disable', { code }); setMfa(null); await refresh(); toast({ kind: 'success', text: t('Tweestapsverificatie uitgeschakeld') }); }
      setCode('');
    } catch (er: any) { setMfaErr(er.message); } finally { setBusy(null); }
  };
  const revoke = async (s: any) => {
    if (!(await confirm({ title: t('Deze sessie afmelden?'), confirmLabel: t('Afmelden') }))) return;
    await api.del(`/api/auth/sessions/${s.id}`); sessions.refetch();
  };
  const ua = (s: string) => /iPhone|Android/i.test(s) ? t('Mobiel') : /Mac/i.test(s) ? 'Mac' : /Windows/i.test(s) ? 'Windows' : /Linux/i.test(s) ? 'Linux' : t('Onbekend apparaat');

  return (
    <SimpleShell>
      <PageHeader title={t('Mijn account')} description={me.user.email} />
      <div className="space-y-6">
        <Card title={t('Profiel & voorkeuren')}>
          <form onSubmit={saveProfile} className="grid gap-4 sm:grid-cols-3">
            <Field label={t('Naam')} htmlFor="acc-name" className="sm:col-span-3"><div className="flex gap-2"><Input id="acc-name" value={name} onChange={(e) => setName(e.target.value)} /><Button type="submit" loading={busy === 'profile'} disabled={!name.trim() || name === me.user.name}>{t('Opslaan')}</Button></div></Field>
            <Field label={t('Taal')} htmlFor="acc-lang"><Select id="acc-lang" value={locale} onChange={(e) => { setLocale(e.target.value as any); api.patch('/api/auth/me', { locale: e.target.value }); }} options={[{ value: 'nl', label: 'Nederlands' }, { value: 'en', label: 'English' }]} /></Field>
            <Field label={t('Weergave')} htmlFor="acc-theme"><Select id="acc-theme" defaultValue={localStorage.getItem('rp-theme') ?? 'system'} onChange={(e) => { applyTheme(e.target.value); api.patch('/api/auth/me', { theme: e.target.value }); }}
              options={[{ value: 'system', label: t('Systeem') }, { value: 'light', label: t('Licht') }, { value: 'dark', label: t('Donker') }]} /></Field>
          </form>
        </Card>

        <Card title={<span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" />{t('Tweestapsverificatie (MFA)')}</span>}
          action={me.user.mfa_enabled ? <Badge tone="green">{t('Actief')}</Badge> : <Badge tone="amber">{t('Uit')}</Badge>}>
          {me.user.mfa_enabled ? (
            <div className="space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-400">{t('Je logt in met wachtwoord plus een code uit je authenticator-app. Nog {n} herstelcodes beschikbaar.', { n: me.user.recovery_left })}</p>
              <div className="flex flex-wrap gap-2">
                <Button icon={<KeyRound className="h-4 w-4" />} onClick={() => { setCode(''); setMfaErr(''); setMfa({ step: 'regen' }); }}>{t('Nieuwe herstelcodes')}</Button>
                <Button variant="ghost" icon={<ShieldOff className="h-4 w-4" />} onClick={() => { setCode(''); setMfaErr(''); setMfa({ step: 'disable' }); }}>{t('Uitschakelen')}</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <p className="flex-1 text-sm text-slate-600 dark:text-slate-400">{t('Beveilig je account met een authenticator-app (Microsoft Authenticator, Google Authenticator, 1Password…). Kost één minuut.')}</p>
              <Button variant="primary" onClick={startMfa}>{t('Instellen')}</Button>
            </div>
          )}
        </Card>

        {me.user.has_password !== false && (
          <Card title={t('Wachtwoord')}>
            <form onSubmit={changePw} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              {me.user.has_password && <Field label={t('Huidig wachtwoord')} htmlFor="pw-cur"><Input id="pw-cur" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>}
              <Field label={t('Nieuw wachtwoord')} htmlFor="pw-new" error={pwErr} help={t('Minimaal 12 tekens')}><Input id="pw-new" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} invalid={!!pwErr} /></Field>
              <Button type="submit" loading={busy === 'pw'} disabled={!pw.next}>{t('Wijzigen')}</Button>
            </form>
          </Card>
        )}

        <Card title={t('Actieve sessies')} padded={false}>
          {sessions.isLoading ? <SkeletonRows rows={2} /> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {(sessions.data ?? []).map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                  <Laptop className="h-5 w-5 text-slate-400" aria-hidden />
                  <div className="flex-1"><p className="font-medium">{ua(s.user_agent ?? '')} {s.current && <Badge tone="green">{t('Deze sessie')}</Badge>}</p>
                    <p className="text-xs text-slate-500">{s.ip} · {t('actief {x}', { x: relative(s.last_seen_at) })} · {(s.amr ?? []).join(' + ')}</p></div>
                  {!s.current && <Button size="sm" variant="ghost" onClick={() => revoke(s)}>{t('Afmelden')}</Button>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Modal open={!!mfa} onClose={() => setMfa(null)} title={mfa?.step === 'codes' ? t('Je herstelcodes') : mfa?.step === 'disable' ? t('MFA uitschakelen') : mfa?.step === 'regen' ? t('Nieuwe herstelcodes') : t('Tweestapsverificatie instellen')}
        footer={mfa?.step === 'codes' ? <Button variant="primary" onClick={() => setMfa(null)}>{t('Ik heb ze bewaard')}</Button> : undefined}>
        {mfa?.step === 'codes' ? <RecoveryCodes codes={mfa.codes} /> : mfa && (
          <form onSubmit={mfaAction} className="space-y-4">
            {mfa.step === 'setup' && (<>
              <ol className="list-decimal space-y-1 pl-5 text-sm"><li>{t('Scan de QR-code met je authenticator-app.')}</li><li>{t('Vul de 6-cijferige code in die de app toont.')}</li></ol>
              <img src={mfa.qr} alt={t('QR-code voor je authenticator-app')} className="mx-auto h-44 w-44 rounded-lg bg-white p-2" />
              <p className="text-center text-xs text-slate-500">{t('Kun je niet scannen? Voer deze sleutel handmatig in:')} <code className="select-all font-mono">{mfa.secret}</code></p>
            </>)}
            {mfa.step !== 'setup' && <p className="text-sm">{t('Bevestig met een code uit je authenticator-app.')}</p>}
            <Field label={t('Code')} htmlFor="mfa-code" error={mfaErr}>
              <Input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6} className="text-center font-mono text-lg tracking-[0.4em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} invalid={!!mfaErr} />
            </Field>
            <Button type="submit" variant={mfa.step === 'disable' ? 'danger' : 'primary'} className="w-full" loading={busy === 'mfa'} disabled={code.length !== 6}>
              {mfa.step === 'setup' ? t('Activeren') : mfa.step === 'disable' ? t('Uitschakelen') : t('Nieuwe codes maken')}</Button>
          </form>
        )}
      </Modal>
    </SimpleShell>
  );
}
