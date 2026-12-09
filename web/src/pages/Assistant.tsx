import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Bot, Send, Sparkles, Trash2, User, Wrench } from 'lucide-react';
import { useT } from '../lib/i18n';
import { api } from '../lib/api';
import { useTenant } from '../lib/session';
import { Button, Card, EmptyState, PageHeader, Spinner } from '../components/ui';

type Msg = { role: 'user' | 'assistant'; content: string; tools?: string[]; error?: boolean };

/** Minimal, safe rendering: paragraphs, bullet lists and **bold** — no HTML injection. */
function Rich({ text }: { text: string }) {
  const inline = (s: string): ReactNode[] => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => p.startsWith('**') && p.endsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : p);
  const blocks = text.trim().split(/\n{2,}/);
  return <>{blocks.map((b, i) => {
    const lines = b.split('\n');
    if (lines.every((l) => /^\s*([-*•]|\d+\.)\s/.test(l))) return <ul key={i} className="my-2 list-disc space-y-0.5 pl-5">{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*([-*•]|\d+\.)\s/, ''))}</li>)}</ul>;
    return <p key={i} className="my-2 whitespace-pre-line first:mt-0 last:mb-0">{inline(b)}</p>;
  })}</>;
}

export default function Assistant() {
  const t = useT();
  const ctx = useTenant();
  const key = `rp-chat-${ctx.tenant.id}`;
  const [msgs, setMsgs] = useState<Msg[]>(() => JSON.parse(sessionStorage.getItem(key) ?? '[]'));
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { sessionStorage.setItem(key, JSON.stringify(msgs)); end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, key]);

  const ask = async (text: string) => {
    if (!text.trim() || busy) return;
    const next: Msg[] = [...msgs, { role: 'user', content: text.trim() }];
    setMsgs(next); setInput(''); setBusy(true);
    try {
      const r = await api.post<{ reply: string; tools: string[] }>(ctx.apiPath('/assistant'), { messages: next.filter((m) => !m.error).slice(-20).map(({ role, content }) => ({ role, content })) });
      setMsgs([...next, { role: 'assistant', content: r.reply, tools: r.tools }]);
    } catch (e: any) { setMsgs([...next, { role: 'assistant', content: e.message, error: true }]); }
    finally { setBusy(false); setTimeout(() => inputRef.current?.focus(), 0); }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); ask(input); };
  const examples = [t('Welke applicaties verwerken bijzondere persoonsgegevens zonder verwerkersovereenkomst?'), t('Waar hebben we overlap in applicaties en wat kan dat besparen?'),
    t('Welke contracten moeten we binnen 3 maanden opzeggen?'), t('Wat is de impact als het zaaksysteem uitvalt?')];

  if (!ctx.tenant.ai_enabled) return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t('AI-assistent')} />
      <Card><EmptyState icon={<Sparkles className="h-6 w-6" />} title={t('De ingebouwde assistent is nog niet ingeschakeld')}
        action={ctx.isAdmin ? <Link to={ctx.path('/settings?tab=ai')} className="inline-flex h-10 items-center rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700">{t('AI-model instellen')}</Link> : undefined}>
        <p>{ctx.isAdmin ? t('Kies een AI-model (bijv. via jullie eigen Azure OpenAI of Anthropic-account). Persoonsgegevens worden standaard gemaskeerd.') : t('Vraag een beheerder om de assistent in te schakelen.')}</p>
        <p className="mt-3">{t('Werk je al met Claude, ChatGPT of Copilot? Koppel die direct via MCP:')} <Link className="link" to={ctx.path(ctx.isAdmin ? '/settings?tab=integrations' : '/account')}>{t('instructies')}</Link></p>
      </EmptyState></Card>
    </div>
  );

  return (
    <div className="mx-auto flex h-[calc(100vh-8rem)] max-w-3xl flex-col">
      <PageHeader title={t('AI-assistent')} description={t('Stel vragen over je applicatielandschap. Antwoorden zijn gebaseerd op de actuele gegevens in dit register.')}
        actions={msgs.length > 0 && <Button variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => setMsgs([])}>{t('Nieuw gesprek')}</Button>} />
      <div className="flex-1 overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900" aria-live="polite">
        {!msgs.length ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <Bot className="mb-3 h-10 w-10 text-brand-600" />
            <p className="font-medium">{t('Waar kan ik je mee helpen?')}</p>
            <div className="mt-5 grid w-full gap-2 sm:grid-cols-2">
              {examples.map((e) => <button key={e} onClick={() => ask(e)} className="rounded-lg border border-slate-200 p-3 text-left text-sm hover:border-brand-300 hover:bg-brand-50 dark:border-slate-700 dark:hover:bg-brand-950">{e}</button>)}
            </div>
          </div>
        ) : (
          <ol className="space-y-5">
            {msgs.map((m, i) => (
              <li key={i} className="flex gap-3">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${m.role === 'user' ? 'bg-slate-200 dark:bg-slate-700' : 'bg-brand-600 text-white'}`} aria-hidden>{m.role === 'user' ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}</span>
                <div className="min-w-0 flex-1 text-sm leading-relaxed">
                  <span className="sr-only">{m.role === 'user' ? t('Jij') : t('Assistent')}:</span>
                  {m.error ? <p className="text-red-600">{m.content}</p> : <Rich text={m.content} />}
                  {!!m.tools?.length && <p className="mt-1.5 flex flex-wrap items-center gap-1 text-xs text-slate-500"><Wrench className="h-3 w-3" />{t('Gebruikte bronnen')}: {[...new Set(m.tools)].join(', ')}</p>}
                </div>
              </li>
            ))}
            {busy && <li className="flex items-center gap-3 text-sm text-slate-500"><Spinner className="h-4 w-4" />{t('Even zoeken in het register…')}</li>}
          </ol>
        )}
        <div ref={end} />
      </div>
      <form onSubmit={submit} className="mt-3 flex items-end gap-2">
        <label htmlFor="chat-input" className="sr-only">{t('Je vraag')}</label>
        <textarea id="chat-input" ref={inputRef} rows={1} className="input max-h-40 min-h-[42px] flex-1 resize-none" placeholder={t('Stel een vraag… (Enter om te versturen)')} value={input}
          onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(input); } }} autoFocus />
        <Button type="submit" variant="primary" disabled={!input.trim() || busy} aria-label={t('Versturen')} icon={<Send className="h-4 w-4" />} />
      </form>
      <p className="mt-1.5 text-center text-xs text-slate-500">{t('De assistent kan fouten maken. Wijzigingen worden altijd als voorstel ter beoordeling aangeboden.')}</p>
    </div>
  );
}
