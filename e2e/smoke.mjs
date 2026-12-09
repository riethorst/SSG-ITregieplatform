// Route smoke + accessibility audit: every screen loads, no console/page errors, no failed API calls,
// and axe-core reports 0 serious/critical violations. Usage: node e2e/smoke.mjs [baseUrl] [screenshotDir]
import { createRequire as cr } from 'node:module';
const { chromium } = cr(import.meta.url)('playwright');
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const axeSrc = readFileSync(require.resolve('axe-core/axe.min.js', { paths: [process.cwd(), process.cwd() + '/server'] }), 'utf8');
const BASE = process.argv[2] ?? 'http://localhost:3000';
const SHOTS = process.argv[3];
const EMAIL = process.env.E2E_EMAIL ?? 'admin@regie.local';
const PASSWORD = process.env.E2E_PASSWORD ?? 'Welkom-regie-2026';
const T = '/t/gemeente-demo';
const ROUTES = ['', '/tasks', '/applications', '/applications/new', '/import', '/vendors', '/contracts', '/components', '/relations', '/org-units', '/capabilities',
  '/harmonisation', '/tech-radar', '/time', '/initiatives', '/costs', '/compliance', '/campaigns', '/changes', '/assistant', '/audit',
  '/settings', '/settings?tab=members', '/settings?tab=security', '/settings?tab=sso', '/settings?tab=integrations', '/settings?tab=ai', '/settings?tab=fields', '/settings?tab=ces'].map((r) => T + r)
  .concat(['/account', '/platform', '/select', '/does-not-exist']);
const THEMES = (process.env.E2E_THEMES ?? 'light').split(',');

const browser = await chromium.launch();
const results = [];
for (const theme of THEMES) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, colorScheme: theme === 'dark' ? 'dark' : 'light' });
  await ctx.addInitScript((th) => localStorage.setItem('rp-theme', th), theme);
  const page = await ctx.newPage();
  let errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400 && !r.url().endsWith('/api/auth/me')) errors.push(`http ${r.status()} ${r.url()}`); });

  // Login through the real UI (email discovery → password)
  await page.goto(BASE + '/login');
  await page.getByLabel(/e-mail/i).fill(EMAIL);
  await page.getByRole('button', { name: /doorgaan|continue/i }).click();
  await page.getByLabel(/wachtwoord|password/i).first().fill(PASSWORD);
  await page.getByRole('button', { name: /inloggen|sign in|log in/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 10000 });
  errors = [];

  for (const r of ROUTES) {
    errors = [];
    const t0 = Date.now();
    await page.goto(BASE + r);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(150);
    const ms = Date.now() - t0;
    const h1 = await page.locator('h1').first().textContent().catch(() => null);
    await page.addScriptTag({ content: axeSrc });
    const axe = await page.evaluate(async () => {
      const res = await window.axe.run(document, { resultTypes: ['violations'], runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] } });
      return res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, target: v.nodes[0]?.target?.join(' '), html: v.nodes[0]?.html?.slice(0, 160) }));
    });
    if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/${theme}-${r.replace(/[^a-z0-9]+/gi, '_') || 'root'}.png`, fullPage: false }); }
    results.push({ theme, route: r, ms, h1, errors: [...errors], axe });
    console.log(`${errors.length || axe.length ? 'FAIL' : 'ok  '} [${theme}] ${r} (${ms}ms) h1="${h1}" errors=${errors.length} axe=${axe.length}`);
    for (const e of errors) console.log('     ' + e);
    for (const a of axe) console.log(`     axe ${a.impact} ${a.id} x${a.n} ${a.target} ${a.html}`);
  }
  // Client-side navigation through the sidebar (catches render loops that block route transitions,
  // which full page loads never exercise).
  await page.goto(BASE + T); await page.waitForLoadState('networkidle');
  const nav = page.getByRole('navigation', { name: /hoofdnavigatie|main navigation/i });
  const links = await nav.getByRole('link').evaluateAll((els) => els.map((e) => ({ href: e.getAttribute('href'), text: e.textContent.trim() })).filter((l) => l.href?.startsWith('/t/')));
  for (const l of links) {
    errors = [];
    await nav.locator(`a[href="${l.href}"]`).first().click();
    const okNav = await page.waitForFunction((h) => location.pathname === h && document.querySelector(`nav a[href="${h}"][aria-current="page"]`), l.href, { timeout: 4000 }).then(() => true, () => false);
    const h1 = await page.locator('h1').first().textContent({ timeout: 4000 }).catch(() => null);
    const bad = !okNav || !h1;
    results.push({ theme, route: 'nav→' + l.href, ms: 0, h1, errors: bad ? ['navigation did not render'] : [...errors], axe: [] });
    if (bad || errors.length) console.log(`FAIL [${theme}] nav→${l.href} h1="${h1}" ${bad ? 'navigation did not render' : errors.join(' | ')}`);
  }
  console.log(`ok   [${theme}] sidebar navigation (${links.length} links)`);
  await ctx.close();
}
await browser.close();
const failed = results.filter((r) => r.errors.length || r.axe.length);
console.log(`\n${results.length - failed.length}/${results.length} routes clean`);
process.exit(failed.length ? 1 : 0);
