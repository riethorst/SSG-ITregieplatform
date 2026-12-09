import Fastify, { type FastifyError } from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import formbody from '@fastify/formbody';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZodError } from 'zod';
import { config } from './config.js';
import { AppError } from './lib/errors.js';
import { sysPool, appPool } from './db/pool.js';
import { registerAuth } from './auth/routes.js';
import { registerSso } from './auth/sso.js';
import { registerTenantRoutes } from './routes/tenant.js';
import { registerPlatformRoutes } from './routes/platform.js';
import { registerMcp } from './mcp/server.js';
import { registerOAuth } from './oauth/routes.js';

export async function buildApp(opts: { logger?: boolean; rateLimit?: boolean } = {}) {
  const app = Fastify({
    logger: opts.logger === false ? false : { level: config.logLevel, redact: ['req.headers.authorization', 'req.headers.cookie'] },
    trustProxy: true,
    bodyLimit: 6 * 1024 * 1024,
    genReqId: () => Math.random().toString(36).slice(2, 10),
  });
  await app.register(cookie);
  await app.register(formbody);
  if (opts.rateLimit !== false) await app.register(rateLimit, { global: false });

  app.addHook('onSend', async (req, reply, payload) => {
    reply.header('x-request-id', req.id);
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'strict-origin-when-cross-origin');
    if (!req.url.startsWith('/mcp') && !req.url.startsWith('/oauth') && !req.url.startsWith('/.well-known')) reply.header('x-frame-options', 'DENY');
    if (req.url.startsWith('/api/')) reply.header('cache-control', 'no-store');
    return payload;
  });

  app.setErrorHandler((err: FastifyError | AppError | ZodError | Error, req, reply) => {
    if (err instanceof AppError) return reply.code(err.status).send({ code: err.code, message: err.message, details: err.details, requestId: req.id });
    if (err instanceof ZodError) {
      return reply.code(400).send({ code: 'VALIDATION', message: err.issues[0]?.message ?? 'Ongeldige invoer',
        fields: Object.fromEntries(err.issues.map((i) => [i.path.join('.'), i.message])), requestId: req.id });
    }
    const anyErr = err as any;
    if (anyErr.statusCode === 429) return reply.code(429).send({ code: 'RATE_LIMIT', message: 'Te veel pogingen. Wacht een minuut en probeer opnieuw.', requestId: req.id });
    if (anyErr.code === '23505') return reply.code(409).send({ code: 'DUPLICATE', message: 'Dit bestaat al (naam moet uniek zijn)', requestId: req.id });
    if (anyErr.code === '23503') return reply.code(409).send({ code: 'IN_USE', message: 'Dit item wordt nog gebruikt en kan niet worden verwijderd', requestId: req.id });
    if (anyErr.code === '22P02') return reply.code(400).send({ code: 'BAD_ID', message: 'Ongeldige id', requestId: req.id });
    if (anyErr.statusCode && anyErr.statusCode < 500) return reply.code(anyErr.statusCode).send({ code: anyErr.code ?? 'BAD_REQUEST', message: anyErr.message, requestId: req.id });
    req.log.error({ err }, 'unhandled');
    return reply.code(500).send({ code: 'INTERNAL', message: 'Er ging iets mis aan onze kant. Probeer het opnieuw; blijft het misgaan, noem dan code ' + req.id, requestId: req.id });
  });

  app.get('/healthz', async () => ({ ok: true }));
  app.get('/readyz', async (_req, reply) => {
    try { await sysPool.query('SELECT 1'); await appPool.query('SELECT 1'); return { ok: true }; }
    catch { return reply.code(503).send({ ok: false }); }
  });

  await registerAuth(app);
  await registerSso(app);
  await registerOAuth(app);
  await registerMcp(app);
  await registerTenantRoutes(app);
  await registerPlatformRoutes(app);

  // SPA (production build)
  const webDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');
  if (!process.env.VERCEL && fs.existsSync(webDist)) {
    // Loaded lazily: on serverless (Vercel) the CDN serves the SPA and this module is never needed.
    const { default: fastifyStatic } = await import('@fastify/static');
    await app.register(fastifyStatic, { root: webDist, prefix: '/', wildcard: false, index: false, cacheControl: false });
    app.addHook('onSend', async (req, reply) => {
      if (req.url.startsWith('/assets/') && reply.statusCode === 200) reply.header('cache-control', 'public, max-age=31536000, immutable');
    });
    const indexHtml = fs.readFileSync(path.join(webDist, 'index.html'), 'utf8');
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/') || req.url.startsWith('/mcp') || req.url.startsWith('/oauth/') || req.url.startsWith('/assets/')) return reply.code(404).send({ code: 'NOT_FOUND', message: 'Niet gevonden' });
      return reply.type('text/html').header('cache-control', 'no-cache').send(indexHtml);
    });
  }
  return app;
}
