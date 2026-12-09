// Vercel serverless entry: the Fastify app (REST API, /mcp, OAuth, health) behind one function.
// The SPA in web/dist is served by Vercel's CDN; see vercel.json for the routing.
import { buildApp } from '../server/dist/app.js';

let ready;
export default async function handler(req, res) {
  ready ??= buildApp().then(async (app) => { await app.ready(); return app; });
  const app = await ready;
  app.server.emit('request', req, res);
}
