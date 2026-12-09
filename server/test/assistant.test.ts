/** In-app AI assistant against a fake Anthropic-compatible endpoint: tool loop, PII redaction, usage logging, outage handling. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import http from 'node:http';
import { login, makeTenant, makeUser, startServer, type Client } from './helpers.js';
import { closePools } from '../src/db/pool.js';

let app: FastifyInstance; let fake: http.Server; let owner: Client; let T: { slug: string };
const seen: any[] = [];
let mode: 'ok' | 'down' = 'ok';

beforeAll(async () => {
  app = await startServer();
  fake = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      const body = JSON.parse(b); seen.push({ headers: req.headers, body });
      if (mode === 'down') { res.writeHead(500); return res.end('{"error":"overloaded"}'); }
      const last = body.messages.at(-1);
      const out = Array.isArray(last.content) && last.content[0]?.type === 'tool_result'
        ? { content: [{ type: 'text', text: 'Er zijn meerdere zaaksystemen gevonden.' }], usage: { input_tokens: 50, output_tokens: 10 } }
        : { content: [{ type: 'tool_use', id: 'tu_1', name: 'search_applications', input: { query: 'zaak' } }], usage: { input_tokens: 100, output_tokens: 20 } };
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(out));
    });
  });
  await new Promise<void>((r) => fake.listen(4998, '127.0.0.1', () => r()));
  const o = await makeUser(); T = await makeTenant(o.id, 'demo'); owner = await login(o.email, o.password);
});
afterAll(async () => { await app.close(); fake.close(); await closePools(); });

describe('AI assistant', () => {
  it('explains how to enable AI when no provider is configured', async () => {
    const r = await owner.post(`/api/t/${T.slug}/assistant`, { messages: [{ role: 'user', content: 'hoi' }] });
    expect(r.json.code).toBe('AI_NOT_CONFIGURED');
  });

  it('stores the key encrypted and never returns it', async () => {
    const r = await owner.patch(`/api/t/${T.slug}/admin/settings`, { ai: { provider: 'anthropic', api_key: 'sk-ant-test-0123456789abcdef', base_url: 'http://127.0.0.1:4998', redact_pii: true } });
    expect(r.status).toBe(200);
    const s = await owner.get(`/api/t/${T.slug}/admin/settings`);
    expect(JSON.stringify(s.json)).not.toContain('sk-ant-test');
    expect(s.json.ai.has_api_key).toBe(true);
  });

  it('runs the tool loop on CMDB data and redacts PII before it leaves the platform', async () => {
    seen.length = 0;
    const r = await owner.post(`/api/t/${T.slug}/assistant`, { messages: [{ role: 'user', content: 'Welke zaaksystemen hebben we? Mail naar piet@gemeente.nl' }] });
    expect(r.status).toBe(200);
    expect(r.json.reply).toMatch(/zaaksystemen/);
    expect(r.json.tools).toEqual([{ tool: 'search_applications', ok: true }]);
    expect(r.json.usage).toMatchObject({ in: 150, out: 30 });
    expect(r.json.usage.redactions).toBeGreaterThanOrEqual(1);
    expect(seen[0].headers['x-api-key']).toBe('sk-ant-test-0123456789abcdef');
    expect(JSON.stringify(seen[0].body)).not.toContain('piet@gemeente.nl');
    expect(seen[0].body.tools.map((t: any) => t.name)).toContain('search_applications');
    const toolResult = seen[1].body.messages.at(-1).content[0].content;
    expect(toolResult).toMatch(/Zaak/i);
    const usage = await owner.get(`/api/t/${T.slug}/admin/ai-usage`);
    expect(JSON.stringify(usage.json)).toMatch(/150|tokens/);
  });

  it('degrades gracefully when the provider is down', async () => {
    mode = 'down';
    const r = await owner.post(`/api/t/${T.slug}/assistant`, { messages: [{ role: 'user', content: 'hoi' }] });
    mode = 'ok';
    expect(r.status).toBe(502);
    expect(r.json.message).toMatch(/Instellingen/);
    expect((await owner.get(`/api/t/${T.slug}/applications`)).status).toBe(200);
  });
});
