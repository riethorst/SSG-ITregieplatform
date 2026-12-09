import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useT } from '../lib/i18n';
import { useMe } from '../lib/session';

/** Page frame for screens outside a tenant (account, platform console). */
export function SimpleShell({ children }: { children: ReactNode }) {
  const t = useT();
  const { data: me } = useMe();
  const back = me?.tenants.length === 1 ? `/t/${me.tenants[0].slug}` : '/select';
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90 sm:px-6">
        <Link to={back} className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><ArrowLeft className="h-4 w-4" />{t('Terug')}</Link>
        <span className="flex items-center gap-2 font-semibold"><img src="/favicon.svg" alt="" className="h-6 w-6" />IT Regieplatform</span>
      </header>
      <main id="main" className="mx-auto max-w-4xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
