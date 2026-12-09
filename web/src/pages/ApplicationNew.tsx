import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { useT } from '../lib/i18n';
import { api } from '../lib/api';
import { useTenant, useInvalidateTenant } from '../lib/session';
import { LIFECYCLE, lbl } from '../lib/labels';
import { useCes } from '../components/Layout';
import { Button, Card, PageHeader, useToast } from '../components/ui';
import { ApplicationForm, EMPTY_APP, fieldErrors, toPayload, type AppForm } from '../components/ApplicationForm';

export default function ApplicationNew() {
  const t = useT();
  const ctx = useTenant();
  const nav = useNavigate();
  const toast = useToast();
  const ces = useCes();
  const invalidate = useInvalidateTenant();
  const [form, setForm] = useState<AppForm>({ ...EMPTY_APP });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [similar, setSimilar] = useState<any[]>([]);

  useEffect(() => {
    const name = form.name.trim();
    if (name.length < 3) { setSimilar([]); return; }
    const h = setTimeout(() => api.get<any[]>(ctx.apiPath(`/applications/similar?name=${encodeURIComponent(name)}`)).then(setSimilar).catch(() => {}), 300);
    return () => clearTimeout(h);
  }, [form.name, ctx]);

  if (!ctx.canEdit) return <p>{t('Je hebt leesrechten; vraag een beheerder om bewerkrechten.')}</p>;
  const submit = async (e: FormEvent, again = false) => {
    e.preventDefault();
    if (!form.name.trim()) { setErrors({ name: t('Naam is verplicht') }); document.getElementById('name')?.focus(); return; }
    setBusy(true); setErrors({});
    try {
      const app = await api.post(ctx.apiPath('/applications'), toPayload(form));
      await invalidate();
      toast({ kind: 'success', text: t('"{n}" toegevoegd', { n: app.name }) });
      ces('create_application');
      if (again) { setForm({ ...EMPTY_APP }); window.scrollTo(0, 0); document.getElementById('name')?.focus(); }
      else nav(ctx.path(`/applications/${app.id}`));
    } catch (err: any) {
      setErrors(fieldErrors(err));
      toast({ kind: 'error', text: err.message });
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} noValidate>
      <PageHeader title={t('Applicatie toevoegen')} breadcrumb={<Link className="link" to={ctx.path('/applications')}>← {t('Applicaties')}</Link>}
        description={t('Alleen de naam is verplicht. Vul aan wat je weet; de kwaliteitsscore laat zien wat nog ontbreekt.')} />
      {similar.length > 0 && (
        <div role="status" className="mb-4 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm dark:border-amber-900 dark:bg-amber-950">
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-medium">{t('Bestaat deze applicatie al?')}</p>
            <ul className="mt-1 space-y-0.5">
              {similar.map((s) => <li key={s.id}><Link className="link" to={ctx.path(`/applications/${s.id}`)}>{s.name}</Link> <span className="text-slate-500">· {lbl(LIFECYCLE, s.lifecycle)}</span></li>)}
            </ul>
          </div>
        </div>
      )}
      <Card><ApplicationForm value={form} onChange={setForm} errors={errors} autoFocusName /></Card>
      <div className="sticky bottom-0 mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50/95 py-3 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
        <Button onClick={() => nav(-1)}>{t('Annuleren')}</Button>
        <Button onClick={(e) => submit(e as any, true)} disabled={busy}>{t('Opslaan en nog één')}</Button>
        <Button type="submit" variant="primary" loading={busy}>{t('Opslaan')}</Button>
      </div>
    </form>
  );
}
