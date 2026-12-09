import { useEffect, useState } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Eye, PencilLine, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import { useT } from '../lib/i18n';
import { useMe } from '../lib/session';
import { Button, Checkbox, ErrorState, Field, Select, Spinner } from '../components/ui';
import { AuthShell } from './Auth';

/** OAuth 2.1 consent: an AI client (Claude, ChatGPT, Copilot) asks access to one organisation. */
export default function Consent() {
  const t = useT();
  const [sp] = useSearchParams();
  const loc = useLocation();
  const { data: me, isLoading } = useMe();
  const params = Object.fromEntries(sp.entries());
  const info = useQuery({ queryKey: ['oauth-client', sp.toString()], queryFn: () => api.get<{ client_name: string; redirect_host: string; scopes: string[] }>(`/api/oauth/client?${sp.toString()}`), enabled: !!me && !me.mfaPending, retry: false });
  const tenants = me?.tenants.filter((x) => x.access === 'OK') ?? [];
  const [tenant, setTenant] = useState('');
  const [write, setWrite] = useState(true);
  const [busy, setBusy] = useState<'approve' | 'deny' | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { if (!tenant && tenants.length) setTenant(tenants[0].slug); }, [tenants, tenant]);

  if (isLoading) return <div className="flex min-h-screen items-center justify-center"><Spinner /></div>;
  const next = encodeURIComponent(loc.pathname + loc.search);
  if (!me) return <Navigate to={`/login?next=${next}`} replace />;
  if (me.mfaPending) return <Navigate to={`/mfa?next=${next}`} replace />;

  const role = tenants.find((x) => x.slug === tenant)?.role;
  const wantsWrite = info.data?.scopes.includes('write');
  const decide = async (approve: boolean) => {
    setBusy(approve ? 'approve' : 'deny'); setError('');
    try {
      const r = await api.post<{ redirect: string }>('/api/oauth/consent', { ...params, tenant, approve, scopes: write ? ['read', 'write'] : ['read'] });
      window.location.assign(r.redirect);
    } catch (e: any) { setError(e.message); setBusy(null); }
  };

  return (
    <AuthShell title={info.data ? t('{x} wil verbinding maken', { x: info.data.client_name }) : t('Verbinding toestaan')}
      subtitle={info.data ? t('Na toestemming kan deze AI-assistent namens jou het IT Regieplatform raadplegen.') : undefined}>
      {info.isLoading ? <Spinner /> : info.error ? <ErrorState error={info.error} /> : !tenants.length ? (
        <p className="text-sm">{t('Je hebt nog geen toegang tot een organisatie.')}</p>
      ) : (
        <div className="space-y-5">
          {tenants.length > 1 ? (
            <Field label={t('Organisatie')} htmlFor="tenant"><Select id="tenant" value={tenant} onChange={(e) => setTenant(e.target.value)} options={tenants.map((x) => ({ value: x.slug, label: x.name }))} /></Field>
          ) : <p className="text-sm">{t('Organisatie')}: <strong>{tenants[0].name}</strong></p>}
          <ul className="space-y-3 rounded-xl border border-slate-200 p-4 text-sm dark:border-slate-700">
            <li className="flex gap-3"><Eye className="h-5 w-5 shrink-0 text-brand-600" /><span>{t('Applicaties, leveranciers, contracten, capabilities en rapportages lezen')}</span></li>
            {wantsWrite && role !== 'viewer' && (
              <li className="flex gap-3"><PencilLine className="h-5 w-5 shrink-0 text-brand-600" />
                <div><Checkbox checked={write} onChange={(e) => setWrite(e.target.checked)} label={t('Wijzigingen voorstellen')} />
                  <p className="help">{t('Voorstellen worden pas doorgevoerd nadat een mens ze heeft goedgekeurd.')}</p></div></li>
            )}
            <li className="flex gap-3"><ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600" /><span>{t('Je kunt de toegang altijd intrekken via Instellingen → AI-koppelingen.')}</span></li>
          </ul>
          <p className="text-xs text-slate-500">{t('Na toestemming ga je terug naar {x}.', { x: info.data!.redirect_host })}</p>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            <Button variant="primary" className="flex-1" loading={busy === 'approve'} disabled={!!busy} onClick={() => decide(true)} data-autofocus>{t('Toestaan')}</Button>
            <Button className="flex-1" loading={busy === 'deny'} disabled={!!busy} onClick={() => decide(false)}>{t('Weigeren')}</Button>
          </div>
        </div>
      )}
    </AuthShell>
  );
}
