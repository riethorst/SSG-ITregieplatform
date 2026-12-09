// Frozen UX effort harness. Usage: node research/autoresearch/ux/measure.mjs [baseUrl]
// Prints per-task and per-screen estimated CES and a final line `min_est_ces: X`.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const BASE = process.argv[2] ?? 'http://localhost:3000';
const ideal = JSON.parse(readFileSync(path.join(here, 'tasks.json'), 'utf8'));
const axeSrc = readFileSync(require.resolve('axe-core/axe.min.js', { paths: [root, root + '/server'] }), 'utf8');

// 1) Core task journeys
const tsv = path.join(here, 'journeys.tsv');
try { execFileSync('node', [path.join(root, 'e2e/journeys.mjs'), BASE, tsv], { stdio: 'pipe', timeout: 300_000 }); } catch { /* failures are scored below */ }
const tasks = readFileSync(tsv, 'utf8').trim().split('\n').slice(1).map((l) => { const [key, n, ms, ok] = l.split('\t'); return { key, n: +n, ms: +ms, ok: ok === 'true' }; });
const taskScores = tasks.map((t) => {
  const over = Math.max(0, t.n - (ideal[t.key] ?? t.n));
  const slow = Math.max(0, (t.ms - 1500) / 1000);
  const est = Math.max(1, Math.min(10, 10 - 0.5 * over - 0.5 * slow - (t.ok ? 0 : 6)));
  return { kind: 'task', key: t.key, est: +est.toFixed(2), detail: `${t.n} interacties (ideaal ${ideal[t.key]}), ${t.ms} ms${t.ok ? '' : ', FAALT'}` };
});

// 2) Screen audit, desktop + mobile
const T = '/t/gemeente-demo';
const ROUTES = ['', '/tasks', '/applications', '/applications/new', '/import', '/vendors', '/contracts', '/components', '/relations', '/org-units', '/capabilities',
  '/harmonisation', '/tech-radar', '/time', '/initiatives', '/costs', '/compliance', '/campaigns', '/changes', '/assistant', '/audit', '/settings',
  '/settings?tab=members', '/settings?tab=security', '/settings?tab=sso', '/settings?tab=integrations', '/settings?tab=ai', '/settings?tab=fields', '/settings?tab=ces'].map((r) => T + r).concat(['/account', '/platform']);
const browser = await chromium.launch();
const screens = new Map();
const stamp = Date.now().toString(36);
const emptyUser = { email: `leeg-${stamp}@leeg-${stamp}.nl`, password: 'Lege-organisatie-123' };
for (const vp of [{ name: 'desktop', width: 1360, height: 900 }, { name: 'mobile', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: 'desktop-leeg', width: 1360, height: 900, empty: true }, { name: 'mobile-leeg', width: 390, height: 844, isMobile: true, hasTouch: true, empty: true }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch });
  const page = await ctx.newPage();
  let errors = 0;
  page.on('pageerror', () => errors++);
  page.on('console', (m) => { if (m.type() === 'error' && !/401/.test(m.text())) errors++; });
  let routes = ROUTES;
  if (vp.empty) {
    if (!emptyUser.slug) {
      const r = await page.request.post(BASE + '/api/auth/signup', { data: { name: 'Lege Org', email: emptyUser.email, password: emptyUser.password, organization: `Leeg ${stamp}`, template: 'empty' } });
      emptyUser.slug = (await r.json()).tenant.slug;
    } else {
      await page.request.post(BASE + '/api/auth/login', { data: { email: emptyUser.email, password: emptyUser.password } });
    }
    routes = ROUTES.filter((r) => r.startsWith(T)).map((r) => r.replace(T, `/t/${emptyUser.slug}`));
  } else {
    await page.goto(BASE + '/login');
    await page.getByLabel(/e-mail/i).fill(process.env.E2E_EMAIL ?? 'admin@regie.local');
    await page.getByRole('button', { name: /doorgaan/i }).click();
    await page.getByLabel(/wachtwoord/i).first().fill(process.env.E2E_PASSWORD ?? 'Welkom-regie-2026');
    await page.getByRole('button', { name: /inloggen/i }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  }
  for (const r of routes) {
    errors = 0;
    const t0 = Date.now();
    await page.goto(BASE + r); await page.waitForLoadState('networkidle');
    const ms = Date.now() - t0;
    const m = await page.evaluate(() => {
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
      // WCAG 2.2 SC 2.5.8 (AA): a target is a problem when < 24x24 AND its 24px circle hits another target
      // (spacing exception). Visually hidden (sr-only, 1x1) and inline text links are exempt.
      const els = [...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=tab],[role=option]')].map((e) => ({ e, b: e.getBoundingClientRect() }))
        .filter(({ e, b }) => b.width > 1 && b.height > 1 && getComputedStyle(e).visibility !== 'hidden');
      const undersized = els.filter(({ e, b }) => (b.width < 24 || b.height < 24) && !(e.tagName === 'A' && e.closest('p, li > span, td') && b.height >= 16));
      const hits = (cx, cy, r) => (o) => { const dx = Math.max(o.b.left - cx, 0, cx - o.b.right); const dy = Math.max(o.b.top - cy, 0, cy - o.b.bottom); return dx * dx + dy * dy < r * r; };
      const small = undersized.filter((u) => {
        const cx = u.b.left + u.b.width / 2, cy = u.b.top + u.b.height / 2;
        return els.some((o) => o !== u && !o.e.contains(u.e) && !u.e.contains(o.e) && hits(cx, cy, 12)(o))
          || undersized.some((o) => o !== u && Math.hypot((o.b.left + o.b.width / 2) - cx, (o.b.top + o.b.height / 2) - cy) < 24);
      }).length;
      const main = document.querySelector('main') ?? document.body;
      const text = main.innerText;
      const broken = /\b(undefined|NaN|\[object Object\])\b|Invalid Date/.test(text);
      const actionable = main.querySelectorAll('a[href],button:not([disabled]),input,select,textarea').length;
      return { overflow, small, h1: !!document.querySelector('h1'), broken, actionable, textLen: text.trim().length };
    });
    await page.addScriptTag({ content: axeSrc });
    const axe = await page.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').length);
    const pen = (m.broken ? 2 : 0) + (vp.empty && (!m.actionable || m.textLen < 40) ? 1.5 : 0) + (vp.name.startsWith('mobile') && m.overflow ? 2 : 0) + Math.min(2, 0.5 * Math.floor(m.small / 5)) + 2 * axe + (m.h1 ? 0 : 1) + (ms > 2000 ? 1 : 0) + (errors ? 1 : 0);
    const key = (vp.empty ? 'leeg:' : '') + (r.replace(/^\/t\/[^/?]+/, '') || '/');
    const prev = screens.get(key) ?? { kind: 'screen', key, est: 10, detail: [] };
    prev.est = Math.min(prev.est, +(Math.max(1, 10 - pen)).toFixed(2));
    if (pen) prev.detail.push(`${vp.name}: ${[m.broken ? 'kapotte tekst (undefined/NaN)' : '', vp.empty && (!m.actionable || m.textLen < 40) ? 'lege staat zonder uitleg/actie' : '', m.overflow && vp.name.startsWith('mobile') ? 'overflow' : '', m.small >= 5 ? `${m.small} kleine tapdoelen` : '', axe ? `${axe} axe` : '', !m.h1 ? 'geen h1' : '', ms > 2000 ? `${ms}ms` : '', errors ? 'fouten' : ''].filter(Boolean).join(', ')}`);
    screens.set(key, prev);
  }
  await ctx.close();
}
await browser.close();

const all = [...taskScores, ...[...screens.values()].map((s) => ({ ...s, detail: s.detail.join(' | ') }))];
for (const s of all.sort((a, b) => a.est - b.est)) console.log(`${s.est.toFixed(2).padStart(5)}  ${s.kind.padEnd(6)} ${s.key.padEnd(28)} ${s.detail}`);
const min = Math.min(...all.map((s) => s.est)); const mean = all.reduce((a, s) => a + s.est, 0) / all.length;
const worst = all.sort((a, b) => a.est - b.est)[0];
writeFileSync(path.join(here, 'last-run.json'), JSON.stringify({ min, mean, items: all }, null, 2));
console.log(`\nmean_est_ces: ${mean.toFixed(3)}\nmin_est_ces: ${min.toFixed(2)}\nworst: ${worst.kind}:${worst.key}`);
