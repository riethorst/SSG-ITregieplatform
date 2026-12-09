import { useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, FileSpreadsheet, UploadCloud, AlertTriangle, XCircle, Download, ArrowRight, Wand2 } from 'lucide-react';
import { useT } from '../lib/i18n';
import { api } from '../lib/api';
import { useTenant, useInvalidateTenant } from '../lib/session';
import { useCes } from '../components/Layout';
import { Badge, Button, Card, Field, PageHeader, Select, Textarea, useToast } from '../components/ui';

const FIELD_LABELS: Record<string, string> = {
  name: 'Naam', short_description: 'Korte omschrijving', description: 'Omschrijving', lifecycle: 'Levenscyclus', criticality: 'Kritikaliteit',
  hosting: 'Hosting', vendor: 'Leverancier', business_owner: 'Eigenaar (e-mail)', technical_owner: 'Technisch eigenaar (e-mail)', org_unit: 'Afdeling',
  capabilities: 'Capabilities', user_count: 'Aantal gebruikers', annual_cost: 'Jaarkosten', url: 'URL', version_label: 'Versie',
  go_live_date: 'In gebruik sinds', end_of_life_date: 'Einddatum', bio_level: 'BIO-classificatie', personal_data: 'Persoonsgegevens',
  dpa_status: 'Verwerkersovereenkomst', is_ai_system: 'AI-systeem', tags: 'Tags',
};
const TEMPLATE = '﻿Naam;Omschrijving;Leverancier;Eigenaar;Afdeling;Status;Kritikaliteit;Hosting;Jaarkosten;Persoonsgegevens;BIO\n' +
  'Zaaksysteem;Registratie en afhandeling van zaken;Voorbeeld BV;naam@organisatie.nl;Dienstverlening;In productie;Hoog;SaaS;45000;Ja;BBN2\n';

type Step = 'upload' | 'map' | 'preview' | 'done';

export default function ImportPage() {
  const t = useT();
  const ctx = useTenant();
  const toast = useToast();
  const ces = useCes();
  const invalidate = useInvalidateTenant();
  const [step, setStep] = useState<Step>('upload');
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [mapping, setMapping] = useState<Record<string, string | null>>({});
  const [fields, setFields] = useState<string[]>([]);
  const [duplicates, setDuplicates] = useState<'skip' | 'update' | 'create'>('skip');
  const [preview, setPreview] = useState<any>(null);
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [paste, setPaste] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!ctx.canEdit) return <p>{t('Je hebt bewerkrechten nodig om te importeren.')}</p>;

  const readFile = async (f: File) => {
    if (/\.xlsx?$/i.test(f.name)) { toast({ kind: 'info', text: t('Sla je Excel-bestand op als CSV (Bestand → Opslaan als → CSV) en upload dat bestand.') }); return; }
    if (f.size > 5_000_000) { toast({ kind: 'error', text: t('Bestand is groter dan 5 MB') }); return; }
    const buf = await f.arrayBuffer();
    let text = new TextDecoder('utf-8').decode(buf);
    if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buf); // Excel "CSV (gescheiden door lijstscheidingsteken)"
    setFileName(f.name); await analyse(text);
  };
  const analyse = async (text: string) => {
    const first = text.replace(/^﻿/, '').split(/\r?\n/)[0] ?? '';
    const delim = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    const headers = first.split(delim).map((h) => h.replace(/^"|"$/g, '').trim()).filter(Boolean);
    if (!headers.length) { toast({ kind: 'error', text: t('Geen kolommen gevonden. Is de eerste regel een kopregel?') }); return; }
    setBusy(true);
    try {
      const r = await api.post<{ mapping: Record<string, string | null>; fields: string[] }>(ctx.apiPath('/import/automap'), { headers });
      setCsv(text); setMapping(r.mapping); setFields(r.fields); setStep('map');
    } catch (e: any) { toast({ kind: 'error', text: e.message }); } finally { setBusy(false); }
  };
  const runPreview = async () => {
    setBusy(true);
    try { setPreview(await api.post(ctx.apiPath('/import'), { csv, mapping, duplicates, commit: false })); setStep('preview'); }
    catch (e: any) { toast({ kind: 'error', text: e.message }); } finally { setBusy(false); }
  };
  const commit = async () => {
    setBusy(true);
    try {
      const r = await api.post(ctx.apiPath('/import'), { csv, mapping, duplicates, commit: true });
      setResult(r.summary); setStep('done'); await invalidate(); ces('import');
    } catch (e: any) { toast({ kind: 'error', text: e.message }); } finally { setBusy(false); }
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) readFile(f); };
  const mappedName = Object.values(mapping).includes('name');
  const used = new Set(Object.values(mapping).filter(Boolean));
  const steps: [Step, string][] = [['upload', t('Bestand')], ['map', t('Kolommen')], ['preview', t('Controleren')], ['done', t('Klaar')]];
  const idx = steps.findIndex(([s]) => s === step);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={t('Applicaties importeren')} description={t('Van Excel-lijst naar levend register. We herkennen kolommen automatisch en tonen eerst wat er gebeurt.')} />
      <ol className="mb-6 flex items-center gap-2 text-sm" aria-label={t('Stappen')}>
        {steps.map(([s, label], i) => (
          <li key={s} className="flex items-center gap-2" aria-current={i === idx ? 'step' : undefined}>
            <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${i < idx ? 'bg-emerald-600 text-white' : i === idx ? 'bg-brand-600 text-white' : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'}`}>{i < idx ? '✓' : i + 1}</span>
            <span className={i === idx ? 'font-medium' : 'text-slate-500'}>{label}</span>
            {i < steps.length - 1 && <span className="mx-1 h-px w-6 bg-slate-300 dark:bg-slate-700" />}
          </li>
        ))}
      </ol>

      {step === 'upload' && (
        <Card>
          <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-14 text-center transition ${drag ? 'border-brand-500 bg-brand-50 dark:bg-brand-950' : 'border-slate-300 dark:border-slate-700'}`}>
            <UploadCloud className="mb-3 h-10 w-10 text-brand-600" />
            <p className="font-medium">{t('Sleep je CSV-bestand hierheen')}</p>
            <p className="mt-1 text-sm text-slate-500">{t('Komma, puntkomma of tab; UTF-8 of Excel-CSV. Maximaal 5 MB.')}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button variant="primary" loading={busy} onClick={() => fileRef.current?.click()} icon={<FileSpreadsheet className="h-4 w-4" />}>{t('Bestand kiezen')}</Button>
              <Button onClick={() => setPaste(!paste)}>{t('Tekst plakken')}</Button>
            </div>
            <input ref={fileRef} type="file" accept=".csv,.txt,.tsv,.xlsx,.xls" className="sr-only" aria-label={t('Bestand kiezen')} onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])} />
          </div>
          {paste && (
            <div className="mt-4 space-y-2">
              <label className="label" htmlFor="paste">{t('Plak hier de cellen uit Excel (inclusief kopregel)')}</label>
              <Textarea id="paste" rows={6} onChange={(e) => setCsv(e.target.value)} value={csv} />
              <Button variant="primary" disabled={!csv.trim()} loading={busy} onClick={() => { setFileName(t('geplakte tekst')); analyse(csv); }}>{t('Verder')}</Button>
            </div>
          )}
          <p className="mt-4 text-sm text-slate-600 dark:text-slate-400">
            {t('Geen lijst bij de hand?')} <a className="link inline-flex items-center gap-1" download="import-sjabloon.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE)}`}><Download className="h-3.5 w-3.5" />{t('Download het sjabloon')}</a>
          </p>
        </Card>
      )}

      {step === 'map' && (
        <Card title={<span className="flex items-center gap-2"><Wand2 className="h-4 w-4 text-brand-600" />{t('{n} van {m} kolommen automatisch herkend', { n: Object.values(mapping).filter(Boolean).length, m: Object.keys(mapping).length })}</span>}>
          <p className="mb-4 text-sm text-slate-600 dark:text-slate-400">{t('Controleer de koppeling. Kolommen die je op "Overslaan" zet, worden niet geïmporteerd.')} <span className="text-slate-500">({fileName})</span></p>
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
            {Object.entries(mapping).map(([h, f]) => (
              <div key={h} className="grid items-center gap-2 px-4 py-2.5 sm:grid-cols-[1fr_auto_1fr]">
                <label htmlFor={`m-${h}`} className="truncate font-medium">{h}</label>
                <ArrowRight className="hidden h-4 w-4 text-slate-400 sm:block" aria-hidden />
                <Select id={`m-${h}`} value={f ?? ''} onChange={(e) => setMapping({ ...mapping, [h]: e.target.value || null })} placeholder={t('— Overslaan —')}
                  options={fields.filter((x) => x === f || !used.has(x)).map((x) => ({ value: x, label: t(FIELD_LABELS[x] ?? x) }))} />
              </div>
            ))}
          </div>
          {!mappedName && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{t('Koppel één kolom aan "Naam" om verder te gaan.')}</p>}
          <Field label={t('Als een applicatie al bestaat')} htmlFor="dups" className="mt-5 max-w-md">
            <Select id="dups" value={duplicates} onChange={(e) => setDuplicates(e.target.value as any)} options={[
              { value: 'skip', label: t('Overslaan (aanbevolen)') }, { value: 'update', label: t('Bijwerken met gegevens uit het bestand') }, { value: 'create', label: t('Toch als nieuwe toevoegen') }]} />
          </Field>
          <div className="mt-6 flex justify-between gap-2">
            <Button onClick={() => setStep('upload')}>{t('Terug')}</Button>
            <Button variant="primary" disabled={!mappedName} loading={busy} onClick={runPreview}>{t('Controleren')}</Button>
          </div>
        </Card>
      )}

      {step === 'preview' && preview && (
        <Card padded={false}>
          <div className="grid grid-cols-2 gap-4 border-b border-slate-100 p-5 dark:border-slate-800 sm:grid-cols-4">
            <div><p className="text-sm text-slate-500">{t('Nieuw')}</p><p className="text-2xl font-semibold text-emerald-600">{preview.summary.toCreate}</p></div>
            <div><p className="text-sm text-slate-500">{t('Bijwerken')}</p><p className="text-2xl font-semibold">{preview.summary.toUpdate}</p></div>
            <div><p className="text-sm text-slate-500">{t('Overslaan (bestaat al)')}</p><p className="text-2xl font-semibold">{preview.summary.toSkip}</p></div>
            <div><p className="text-sm text-slate-500">{t('Met fouten')}</p><p className={`text-2xl font-semibold ${preview.summary.errors ? 'text-red-600' : ''}`}>{preview.summary.errors}</p></div>
          </div>
          <div className="max-h-[50vh] overflow-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">{t('Voorbeeld van de import')}</caption>
              <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase text-slate-500 dark:bg-slate-900"><tr><th className="px-4 py-2">{t('Rij')}</th><th className="px-4 py-2">{t('Naam')}</th><th className="px-4 py-2">{t('Actie')}</th><th className="px-4 py-2">{t('Opmerkingen')}</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {preview.rows.map((r: any) => (
                  <tr key={r.row}>
                    <td className="px-4 py-2 tabular-nums text-slate-500">{r.row}</td>
                    <td className="px-4 py-2 font-medium">{r.data.name ?? <span className="text-slate-400">—</span>}{r.duplicateOf && <span className="block text-xs font-normal text-slate-500">{t('Bestaat als')} "{r.duplicateOf.name}"</span>}</td>
                    <td className="px-4 py-2"><Badge tone={r.action === 'create' ? 'green' : r.action === 'update' ? 'blue' : r.action === 'error' ? 'red' : 'slate'}>
                      {r.action === 'create' ? t('Nieuw') : r.action === 'update' ? t('Bijwerken') : r.action === 'error' ? t('Fout') : t('Overslaan')}</Badge></td>
                    <td className="px-4 py-2 text-xs">
                      {r.errors.map((e: string, i: number) => <p key={i} className="flex items-center gap-1 text-red-600"><XCircle className="h-3.5 w-3.5" />{e}</p>)}
                      {r.warnings.map((w: string, i: number) => <p key={i} className="flex items-center gap-1 text-amber-700 dark:text-amber-400"><AlertTriangle className="h-3.5 w-3.5" />{w}</p>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 p-4 dark:border-slate-800">
            <p className="text-sm text-slate-600 dark:text-slate-400">{t('Nieuwe leveranciers, afdelingen en capabilities worden automatisch aangemaakt.')}</p>
            <div className="flex gap-2">
              <Button onClick={() => setStep('map')}>{t('Terug')}</Button>
              <Button variant="primary" loading={busy} disabled={!preview.summary.toCreate && !preview.summary.toUpdate} onClick={commit}>
                {t('{n} applicaties importeren', { n: preview.summary.toCreate + preview.summary.toUpdate })}</Button>
            </div>
          </div>
        </Card>
      )}

      {step === 'done' && result && (
        <Card>
          <div className="flex flex-col items-center py-8 text-center">
            <CheckCircle2 className="mb-3 h-12 w-12 text-emerald-600" />
            <h2 className="text-xl font-semibold">{t('Import voltooid')}</h2>
            <p className="mt-1 text-slate-600 dark:text-slate-400">{t('{c} toegevoegd, {u} bijgewerkt.', { c: result.created, u: result.updated })}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Link to={ctx.path('/applications?sort=quality')} className="inline-flex h-10 items-center rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700">{t('Bekijk applicaties')}</Link>
              <Link to={ctx.path('/harmonisation')} className="inline-flex h-10 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium hover:bg-slate-50 dark:border-slate-700">{t('Zoek dubbelingen')}</Link>
              <Button onClick={() => { setStep('upload'); setCsv(''); setPreview(null); setResult(null); }}>{t('Nog een bestand')}</Button>
            </div>
            {ctx.isAdmin && <p className="mt-6 max-w-md text-sm text-slate-500">{t('Tip: start een verificatiecampagne zodat eigenaren hun gegevens controleren.')} <Link className="link" to={ctx.path('/campaigns')}>{t('Campagne starten')}</Link></p>}
          </div>
        </Card>
      )}
    </div>
  );
}
