/** Development seed: platform admin + demo tenant. Usage: npm run seed */
import { sys, closePools } from './pool.js';
import { migrate } from './migrate.js';
import { hashPassword } from '../lib/crypto.js';
import { createTenant } from '../domain/tenants.js';

const email = process.env.SEED_EMAIL ?? 'admin@regie.local';
const password = process.env.SEED_PASSWORD ?? 'Welkom-regie-2026';

await migrate();
let user = (await sys('SELECT id FROM users WHERE email = $1', [email])).rows[0];
if (!user) {
  user = (await sys(`INSERT INTO users(email, name, password_hash, is_platform_admin) VALUES ($1, 'Platformbeheerder', $2, true) RETURNING id`, [email, await hashPassword(password)])).rows[0];
}
if (!(await sys(`SELECT 1 FROM tenants WHERE slug = 'gemeente-demo'`)).rowCount) {
  await createTenant({ name: 'Gemeente Demo', slug: 'gemeente-demo', ownerId: user.id, template: 'demo' });
}
console.log(`Seed klaar. Inloggen: ${email} / ${process.env.SEED_PASSWORD ? '(SEED_PASSWORD)' : password}  →  /t/gemeente-demo`);
await closePools();
