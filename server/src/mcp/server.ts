import type { FastifyInstance } from 'fastify';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { TOOLS, runTool } from '../tools/registry.js';
import { actorFromBearer } from '../auth/tokens.js';
import { withTenant } from '../db/pool.js';
import { config } from '../config.js';
import { AppError } from '../lib/errors.js';
import type { Actor } from '../auth/session.js';

const INSTRUCTIONS = `IT Regieplatform is the CMDB / application portfolio of one organisation (tenant).
Use search_applications and get_application to answer questions about applications, owners, vendors, costs, lifecycle and compliance.
Use find_duplicates, compliance_report, lifecycle_risks, contracts_expiring, cost_overview and impact_analysis for analysis.
Changes are never applied directly: propose_application_change / propose_new_application create change requests that a human approves.
Answer in the user's language (often Dutch).`;

function buildServer(actor: Actor & { clientName?: string }) {
  const server = new McpServer({ name: 'it-regieplatform', version: '1.0.0' }, { instructions: INSTRUCTIONS });
  for (const tool of TOOLS) {
    if (tool.scope === 'write' && !actor.scopes.includes('write')) continue;
    server.registerTool(tool.name, {
      title: tool.title,
      description: tool.description,
      inputSchema: tool.input,
      annotations: { readOnlyHint: tool.scope === 'read', destructiveHint: false, openWorldHint: false },
    }, async (args: any) => {
      try {
        const result = await withTenant(actor.tenantId, (db) => runTool({ db, actor, clientName: actor.clientName }, tool.name, args));
        return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        const msg = e instanceof AppError ? e.message : (e?.issues ? 'Ongeldige invoer: ' + JSON.stringify(e.issues) : 'Interne fout');
        return { isError: true, content: [{ type: 'text' as const, text: msg }] };
      }
    });
  }
  return server;
}

export async function registerMcp(app: FastifyInstance) {
  const resourceMetadata = `${config.publicUrl}/.well-known/oauth-protected-resource`;
  const handler = async (req: any, reply: any) => {
    const auth = String(req.headers.authorization ?? '');
    const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
    const actor = token ? await actorFromBearer(token, 'mcp') : null;
    if (!actor) {
      reply.header('WWW-Authenticate', `Bearer resource_metadata="${resourceMetadata}"`);
      return reply.code(401).send({ error: 'unauthorized', error_description: 'Geldig Bearer-token vereist (API-token of OAuth).' });
    }
    if (req.method !== 'POST') {
      return reply.code(405).header('Allow', 'POST').send({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed (stateless server)' }, id: null });
    }
    const server = buildServer(actor);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    reply.hijack();
    reply.raw.on('close', () => { transport.close().catch(() => {}); server.close().catch(() => {}); });
    await server.connect(transport);
    await transport.handleRequest(req.raw, reply.raw, req.body);
  };
  app.route({ method: ['GET', 'POST', 'DELETE'], url: '/mcp', handler });
}
