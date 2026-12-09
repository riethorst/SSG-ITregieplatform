import { buildApp } from './app.js';
import { config } from './config.js';
import { migrate } from './db/migrate.js';

if (process.env.MIGRATE_ON_START !== 'false') await migrate();
const app = await buildApp();
await app.listen({ port: config.port, host: config.host });
console.log(`IT Regieplatform listening on ${config.publicUrl}`);
