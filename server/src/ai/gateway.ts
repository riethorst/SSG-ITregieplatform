/**
 * AI gateway (AI.Backbone principles): one provider-agnostic entry point for every LLM call.
 * - Sovereignty by configuration: anthropic | openai-compatible (Azure OpenAI, Mistral, Ollama/vLLM on-prem) | none
 * - Guardrails: PII/secret redaction before anything leaves the platform; tool-call results are redacted too
 * - Metering per tenant (AI FinOps); hard timeout; human-in-the-loop for writes (tools only propose changes)
 */
import { z } from 'zod';
import { decrypt, encrypt } from '../lib/crypto.js';
import { AppError } from '../lib/errors.js';

export const aiSettingsSchema = z.object({
  provider: z.enum(['none', 'anthropic', 'openai']),
  model: z.string().max(100).optional(),
  base_url: z.string().url().optional().or(z.literal('')),
  api_key: z.string().max(500).optional(), // write-only
  redact_pii: z.boolean().default(true),
});
export type AiSettings = { provider: 'none' | 'anthropic' | 'openai'; model?: string; base_url?: string; api_key_enc?: string; redact_pii: boolean };

export const DEFAULT_MODELS = { anthropic: 'claude-sonnet-5-5', openai: 'gpt-4.1-mini' } as const;

export function sealAiSettings(raw: unknown, prev?: AiSettings): AiSettings {
  const s = aiSettingsSchema.parse(raw);
  const out: AiSettings = { provider: s.provider, model: s.model || undefined, base_url: s.base_url || undefined, redact_pii: s.redact_pii };
  if (s.api_key) out.api_key_enc = encrypt(s.api_key);
  else if (prev?.api_key_enc && prev.provider === s.provider) out.api_key_enc = prev.api_key_enc;
  return out;
}
export function publicAiSettings(s?: AiSettings) {
  if (!s) return { provider: 'none', redact_pii: true, has_api_key: false };
  const { api_key_enc, ...rest } = s;
  return { ...rest, has_api_key: !!api_key_enc };
}

// ---------- Guardrails ----------
const PATTERNS: [RegExp, string][] = [
  [/\b[A-Z]{2}\d{2}[A-Z]{4}\d{10}\b/g, '[IBAN]'],
  [/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, '[E-MAIL]'],
  [/\b(?:\+31|0031|0)[1-9](?:[ -]?\d){8}\b/g, '[TELEFOON]'],
  [/\b\d{9}\b/g, '[NUMMER-9]'], // BSN-like
  [/\b(?:sk|rp_pat|rp_oat|rp_ort|ghp|xox[bp])[-_][A-Za-z0-9_-]{16,}\b/g, '[GEHEIM]'],
];
export function redact(text: string): { text: string; count: number } {
  let count = 0;
  let out = text;
  for (const [re, rep] of PATTERNS) out = out.replace(re, () => { count++; return rep; });
  return { text: out, count };
}

// ---------- Provider calls ----------
export interface ChatMessage { role: 'user' | 'assistant'; content: string }
export interface ToolSpec { name: string; description: string; parameters: Record<string, unknown> }
export interface ToolCall { id: string; name: string; args: unknown }
export interface LlmTurn { text: string; toolCalls: ToolCall[]; usage: { in: number; out: number } }

type ProviderMsg = any;

async function post(url: string, headers: Record<string, string>, body: unknown) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45_000);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
    const txt = await r.text();
    if (!r.ok) throw new AppError(502, 'AI_PROVIDER', `AI-provider gaf een fout (${r.status}). Controleer model en sleutel bij Instellingen → AI.`, txt.slice(0, 300));
    return JSON.parse(txt);
  } catch (e: any) {
    if (e instanceof AppError) throw e;
    throw new AppError(503, 'AI_UNAVAILABLE', 'De AI-provider is tijdelijk niet bereikbaar. De rest van IT Regieplatform werkt gewoon.');
  } finally { clearTimeout(timer); }
}

export function createLlm(settings: AiSettings) {
  if (settings.provider === 'none' || !settings.api_key_enc) throw new AppError(400, 'AI_NOT_CONFIGURED', 'Er is nog geen AI-provider ingesteld. Een beheerder kan dit doen via Instellingen → AI.');
  const key = decrypt(settings.api_key_enc);
  const model = settings.model || DEFAULT_MODELS[settings.provider];

  if (settings.provider === 'anthropic') {
    const base = (settings.base_url || 'https://api.anthropic.com').replace(/\/$/, '');
    return {
      model,
      async turn(system: string, history: ProviderMsg[], tools: ToolSpec[]): Promise<LlmTurn & { raw: ProviderMsg }> {
        const res = await post(`${base}/v1/messages`, { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, {
          model, max_tokens: 2048, system, messages: history,
          tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })),
        });
        const text = (res.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n');
        const toolCalls = (res.content ?? []).filter((c: any) => c.type === 'tool_use').map((c: any) => ({ id: c.id, name: c.name, args: c.input }));
        return { text, toolCalls, usage: { in: res.usage?.input_tokens ?? 0, out: res.usage?.output_tokens ?? 0 }, raw: { role: 'assistant', content: res.content } };
      },
      toolResults(results: { id: string; content: string }[]): ProviderMsg[] {
        return [{ role: 'user', content: results.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: r.content })) }];
      },
      user(text: string): ProviderMsg { return { role: 'user', content: text }; },
      assistant(text: string): ProviderMsg { return { role: 'assistant', content: text }; },
    };
  }
  const base = (settings.base_url || 'https://api.openai.com/v1').replace(/\/$/, '');
  return {
    model,
    async turn(system: string, history: ProviderMsg[], tools: ToolSpec[]): Promise<LlmTurn & { raw: ProviderMsg }> {
      const res = await post(`${base}/chat/completions`, { authorization: `Bearer ${key}`, 'api-key': key }, {
        model, messages: [{ role: 'system', content: system }, ...history],
        tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })),
      });
      const msg = res.choices?.[0]?.message ?? {};
      const toolCalls = (msg.tool_calls ?? []).map((c: any) => ({ id: c.id, name: c.function.name, args: JSON.parse(c.function.arguments || '{}') }));
      return { text: msg.content ?? '', toolCalls, usage: { in: res.usage?.prompt_tokens ?? 0, out: res.usage?.completion_tokens ?? 0 }, raw: msg };
    },
    toolResults(results: { id: string; content: string }[]): ProviderMsg[] {
      return results.map((r) => ({ role: 'tool', tool_call_id: r.id, content: r.content }));
    },
    user(text: string): ProviderMsg { return { role: 'user', content: text }; },
    assistant(text: string): ProviderMsg { return { role: 'assistant', content: text }; },
  };
}
