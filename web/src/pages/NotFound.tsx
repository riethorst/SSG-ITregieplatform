import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { useT } from '../lib/i18n';
import { EmptyState } from '../components/ui';

export default function NotFound() {
  const t = useT();
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <EmptyState as="h1" icon={<Compass className="h-6 w-6" />} title={t('Deze pagina bestaat niet')}
        action={<Link to="/" className="inline-flex h-10 items-center rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700">{t('Naar het overzicht')}</Link>}>
        {t('Misschien is de link verouderd. Gebruik Ctrl+K om snel te zoeken.')}
      </EmptyState>
    </div>
  );
}
