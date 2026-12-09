import { z } from 'zod';
import type { Db } from '../db/pool.js';
import type { Actor } from '../auth/session.js';
import { TOOLS, runTool } from '../tools/registry.js';
import { createLlm, redact, type AiSettings, type ChatMessage } from './gateway.js';
import { AppError } from '../lib/errors.js';

export const chatSchema = z.object({
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(8000) })).min(1).max(30),
});

const SYSTEM = (tenant: string, locale: string) => `Je bent de AI-assistent van IT Regieplatform voor de organisatie "${tenant}".
Je beantwoordt vragen over het applicatielandschap uitsluitend op basis van de tools (de CMDB). Verzin niets; zeg het als gegevens ontbreken.
Wijzigingen voer je nooit zelf door: gebruik propose_application_change of propose_new_application; een mens keurt goed.
Antwoord kort, concreet en in het ${locale === 'en' ? 'Engels' : 'Nederlands'}. Noem applicaties bij naam. Gebruik opsommingen voor lijsten.
Dit antwoord is gegenereerd door AI (transparantieplicht AI Act).`;

export async function chat(db: Db, actor: Actor, settings: AiSettings, tenantName: string, locale: string, raw: unknown) {
  const { messages } = chatSchema.parse(raw);
  const llm = createLlm(settings);
  let redactions = 0;
  const clean = (s: string) => { if (!settings.redact_pii) return s; const r = redact(s); redactions += r.count; return r.text; };
  const tools = TOOLS.filter((t) => t.scope === 'read' || actor.scopes.includes('write')).map((t) => ({
    name: t.name, description: t.description, parameters: z.toJSONSchema(z.object(t.input)) as Record<string, unknown>,
  }));
  const history: any[] = messages.map((m: ChatMessage) => (m.role === 'user' ? llm.user(clean(m.content)) : llm.assistant(m.content)));
  const used: { tool: string; ok: boolean }[] = [];
  let usageIn = 0, usageOut = 0;
  for (let step = 0; step < 6; step++) {
    const turn = await llm.turn(SYSTEM(tenantName, locale), history, tools);
    usageIn += turn.usage.in; usageOut += turn.usage.out;
    if (!turn.toolCalls.length) {
      return { reply: turn.text, tools: used, usage: { in: usageIn, out: usageOut, model: llm.model, redactions } };
    }
    history.push(turn.raw);
    const results = [];
    for (const call of turn.toolCalls) {
      try {
        const out = await runTool({ db, actor: { ...actor, channel: 'ai' }, clientName: 'In-app assistent' }, call.name, call.args);
        results.push({ id: call.id, content: clean(JSON.stringify(out).slice(0, 30_000)) });
        used.push({ tool: call.name, ok: true });
      } catch (e: any) {
        results.push({ id: call.id, content: `Fout: ${e instanceof AppError ? e.message : 'ongeldige invoer'}` });
        used.push({ tool: call.name, ok: false });
      }
    }
    history.push(...llm.toolResults(results));
  }
  return { reply: 'Ik heb te veel stappen nodig gehad voor deze vraag. Kun je hem specifieker maken?', tools: used, usage: { in: usageIn, out: usageOut, model: llm.model, redactions } };
}
