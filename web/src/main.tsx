import React, { lazy, Suspense, useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import './index.css';
import { I18nProvider, useI18n, useT } from './lib/i18n';
import { ConfirmProvider, ErrorState, Spinner, ToastProvider } from './components/ui';
import { useMe, TenantProvider, type TenantContext } from './lib/session';
import { api, ApiError } from './lib/api';
import { TenantLayout, applyTheme } from './components/Layout';
import { LoginPage, SignupPage, MfaPage, InvitePage, SelectTenantPage, AccessGatePage } from './pages/Auth';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Applications = lazy(() => import('./pages/Applications'));
const ApplicationDetail = lazy(() => import('./pages/ApplicationDetail'));
const ApplicationNew = lazy(() => import('./pages/ApplicationNew'));
const ImportPage = lazy(() => import('./pages/Import'));
const Tasks = lazy(() => import('./pages/Tasks'));
const Entities = lazy(() => import('./pages/Entities'));
const Capabilities = lazy(() => import('./pages/Capabilities'));
const Harmonisation = lazy(() => import('./pages/Harmonisation'));
const TechRadar = lazy(() => import('./pages/TechRadar'));
const TimeAnalysis = lazy(() => import('./pages/TimeAnalysis'));
const Initiatives = lazy(() => import('./pages/Initiatives'));
const Costs = lazy(() => import('./pages/Costs'));
const Compliance = lazy(() => import('./pages/Compliance'));
const Campaigns = lazy(() => import('./pages/Campaigns'));
const Changes = lazy(() => import('./pages/Changes'));
const Assistant = lazy(() => import('./pages/Assistant'));
const Audit = lazy(() => import('./pages/Audit'));
const Settings = lazy(() => import('./pages/settings/Settings'));
const Account = lazy(() => import('./pages/Account'));
const Consent = lazy(() => import('./pages/Consent'));
const Platform = lazy(() => import('./pages/Platform'));
const NotFound = lazy(() => import('./pages/NotFound'));

const qc = new QueryClient({
  defaultOptions: {
    queries: { retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2, refetchOnWindowFocus: false, staleTime: 15_000 },
  },
});

function FullPageSpinner() {
  const t = useT();
  return <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-label={t('Laden…')}><Spinner className="h-7 w-7" /></div>;
}

function RequireAuth() {
  const { data: me, isLoading, error, refetch } = useMe();
  const loc = useLocation();
  const { setLocale, locale } = useI18n();
  useEffect(() => {
    if (me?.user) {
      if (me.user.locale && me.user.locale !== locale && !localStorage.getItem('rp-locale')) setLocale(me.user.locale);
      if (me.user.theme && !localStorage.getItem('rp-theme')) applyTheme(me.user.theme);
    }
  }, [me]); // eslint-disable-line
  if (isLoading) return <FullPageSpinner />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (me.mfaPending) return <Navigate to={`/mfa?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return <Outlet />;
}

function TenantShell() {
  const { slug } = useParams();
  const { data: me } = useMe();
  const membership = me?.tenants.find((t) => t.slug === slug);
  const ctx = useQuery<TenantContext>({ queryKey: ['t', `/api/t/${slug}`, '/context'], queryFn: () => api.get(`/api/t/${slug}/context`), enabled: membership?.access === 'OK' });
  if (!membership) return <AccessGatePage reason="NO_MEMBERSHIP" />;
  if (membership.access !== 'OK') return <AccessGatePage reason={membership.access} tenantName={membership.name} tenantSlug={membership.slug} />;
  if (ctx.isLoading) return <FullPageSpinner />;
  if (ctx.error) return <div className="p-8"><ErrorState error={ctx.error} onRetry={() => ctx.refetch()} /></div>;
  return (
    <TenantProvider value={ctx.data!}>
      <Suspense fallback={<FullPageSpinner />}><TenantLayout /></Suspense>
    </TenantProvider>
  );
}

function Home() {
  const { data: me } = useMe();
  const ok = me?.tenants.filter((t) => t.access === 'OK') ?? [];
  if (me?.tenants.length === 1) return <Navigate to={`/t/${me.tenants[0].slug}`} replace />;
  if (ok.length === 1 && me!.tenants.length === 1) return <Navigate to={`/t/${ok[0].slug}`} replace />;
  return <Navigate to="/select" replace />;
}

function App() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/mfa" element={<MfaPage />} />
        <Route path="/invite/:token" element={<InvitePage />} />
        <Route path="/oauth/consent" element={<Consent />} />
        <Route element={<RequireAuth />}>
          <Route path="/" element={<Home />} />
          <Route path="/select" element={<SelectTenantPage />} />
          <Route path="/account" element={<Account />} />
          <Route path="/platform" element={<Platform />} />
          <Route path="/t/:slug" element={<TenantShell />}>
            <Route index element={<Dashboard />} />
            <Route path="tasks" element={<Tasks />} />
            <Route path="applications" element={<Applications />} />
            <Route path="applications/new" element={<ApplicationNew />} />
            <Route path="applications/:id" element={<ApplicationDetail />} />
            <Route path="import" element={<ImportPage />} />
            <Route path="vendors" element={<Entities kind="vendors" />} />
            <Route path="contracts" element={<Entities kind="contracts" />} />
            <Route path="components" element={<Entities kind="components" />} />
            <Route path="relations" element={<Entities kind="relations" />} />
            <Route path="org-units" element={<Entities kind="org_units" />} />
            <Route path="capabilities" element={<Capabilities />} />
            <Route path="harmonisation" element={<Harmonisation />} />
            <Route path="tech-radar" element={<TechRadar />} />
            <Route path="time" element={<TimeAnalysis />} />
            <Route path="initiatives" element={<Initiatives />} />
            <Route path="costs" element={<Costs />} />
            <Route path="compliance" element={<Compliance />} />
            <Route path="campaigns" element={<Campaigns />} />
            <Route path="changes" element={<Changes />} />
            <Route path="assistant" element={<Assistant />} />
            <Route path="audit" element={<Audit />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={qc}>
      <I18nProvider>
        <ToastProvider>
          <ConfirmProvider>
            <BrowserRouter>
              <App />
            </BrowserRouter>
          </ConfirmProvider>
        </ToastProvider>
      </I18nProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);
