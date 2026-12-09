// End-to-end user journeys through the real UI. Each journey counts user interactions (click, type, key) and
// wall-clock time; the numbers feed the UX effort loop (research/autoresearch/ux). Fails loudly on any broken step.
// Usage: node e2e/journeys.mjs [baseUrl] [outTsv]
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = process.argv[2] ?? 'http://localhost:3000';
const OUT = process.argv[3];
const stamp = Date.now().toString(36);

function totp(secretB32, t = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = ''; for (const c of secretB32.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(t / 30000)));
  const h = crypto.createHmac('sha1', key).update(ctr).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
const page = await ctx.newPage();
page.setDefaultTimeout(6000);
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/401|Failed to load resource/.test(m.text())) pageErrors.push(m.text()); });

const results = [];
let current = null;
/** Interaction wrappers: every call is one user action. */
const ui = {
  click: async (loc) => { current.n++; const t = Date.now(); await loc.click(); if (process.env.DEBUG) console.log('   click →', page.url(), Date.now() - t, 'ms'); },
  fill: async (loc, v) => { current.n++; await loc.fill(v); },
  select: async (loc, v) => { current.n++; await loc.selectOption(v); },
  press: async (loc, k) => { current.n++; await loc.press(k); },
};
async function journey(key, title, fn) {
  current = { key, title, n: 0, t0: Date.now() };
  try {
    await fn();
    results.push({ ...current, ms: Date.now() - current.t0, ok: true });
    console.log(`ok   ${key.padEnd(22)} ${String(current.n).padStart(2)} interactions  ${Date.now() - current.t0} ms  ${title}`);
  } catch (e) {
    results.push({ ...current, ms: Date.now() - current.t0, ok: false, err: e.message });
    console.log(`FAIL ${key.padEnd(22)} ${title}\n     ${process.env.DEBUG ? e.message : e.message.split('\n')[0]}\n     at ${page.url()}  errors: ${pageErrors.slice(-3).join(' | ')}`);
    await page.screenshot({ path: `/tmp/journey-${key}.png` }).catch(() => {});
  }
}
const expectVisible = async (loc, timeout = 8000) => { const t = Date.now(); await loc.first().waitFor({ state: 'visible', timeout }); if (process.env.DEBUG) console.log('   visible after', Date.now() - t, 'ms'); };

// ---------------------------------------------------------------------------------------------
const email = `pilot-${stamp}@voorbeeld-${stamp}.nl`;
const password = 'Een-lange-zin-als-wachtwoord';
let slug = '';

await journey('signup', 'Nieuwe organisatie aanmelden (leeg begin)', async () => {
  await page.goto(BASE + '/signup');
  await ui.fill(page.getByLabel('Je naam'), 'Pilot Gebruiker');
  await ui.fill(page.getByLabel('Zakelijk e-mailadres'), email);
  await ui.fill(page.getByLabel('Wachtwoord'), password);
  await ui.fill(page.getByLabel('Organisatie'), `Gemeente Pilot ${stamp}`);
  await ui.select(page.getByLabel('Beginnen met'), 'gemma');
  await ui.click(page.getByRole('button', { name: 'Account aanmaken' }));
  await page.waitForURL(/\/t\/[^/]+/, { timeout: 10000 });
  slug = new URL(page.url()).pathname.split('/')[2];
  await expectVisible(page.getByText(/aan de slag|eerste stappen|welkom/i));
});

await journey('create_application', 'Applicatie toevoegen vanuit het overzicht', async () => {
  await page.goto(`${BASE}/t/${slug}/applications`);
  await ui.click(page.getByRole('link', { name: /toevoegen/i }).or(page.getByRole('button', { name: /toevoegen/i })).first());
  await ui.fill(page.getByLabel(/^Naam/).first(), 'Zaaksysteem Pilot');
  await ui.click(page.getByRole('button', { name: 'Opslaan', exact: true }));
  await expectVisible(page.getByRole('heading', { name: 'Zaaksysteem Pilot' }));
});

await journey('edit_application', 'Eigenaar en kritikaliteit aanvullen', async () => {
  await ui.click(page.getByRole('button', { name: /bewerken/i }).first());
  await ui.select(page.getByLabel('Kritikaliteit'), { index: 3 });
  await ui.click(page.getByRole('button', { name: 'Opslaan', exact: true }));
  await expectVisible(page.getByText(/opgeslagen/i));
});

await journey('import', 'Excel-lijst plakken en importeren', async () => {
  await page.goto(`${BASE}/t/${slug}/import`);
  await ui.click(page.getByRole('button', { name: /tekst plakken/i }).or(page.getByRole('tab', { name: /tekst plakken/i })).first());
  const rows = ['Applicatienaam\tLeverancier\tStatus\tJaarkosten', 'Burgerzaken Pilot\tCivica\tIn productie\t12000', 'Belastingen Pilot\tTaxatie BV\tIn productie\t8000', 'Zaaksysteem Pilot\tExisting\tIn productie\t1000'];
  await ui.fill(page.getByLabel(/plak hier/i), rows.join('\n'));
  await ui.click(page.getByRole('button', { name: /^verder|controleren/i }).first());
  await expectVisible(page.getByText(/automatisch herkend/i));
  await ui.click(page.getByRole('button', { name: /^verder|controleren/i }).first());
  await expectVisible(page.getByText(/voorbeeld van de import/i));
  await ui.click(page.getByRole('button', { name: /importeren/i }).last());
  await expectVisible(page.getByText(/import voltooid/i));
  await expectVisible(page.getByText(/2 toegevoegd/i));
});

await journey('start_campaign', 'Verificatieronde starten', async () => {
  await page.goto(`${BASE}/t/${slug}/campaigns`);
  await ui.click(page.getByRole('button', { name: /ronde starten/i }).first());
  await ui.click(page.getByLabel(/alle applicaties/i));
  await ui.click(page.getByRole('button', { name: /^starten$/i }));
  await expectVisible(page.getByText(/verificatieronde/i));
});

await journey('claim_owner', 'Eigenaarloze applicatie claimen vanuit Mijn taken (1 klik)', async () => {
  await page.goto(`${BASE}/t/${slug}/tasks`);
  await expectVisible(page.getByRole('button', { name: 'Ik ben eigenaar' }));
  const before = await page.getByRole('button', { name: 'Ik ben eigenaar' }).count();
  await ui.click(page.getByRole('button', { name: 'Ik ben eigenaar' }).first());
  await page.waitForFunction((b) => [...document.querySelectorAll('button')].filter((x) => x.textContent?.trim() === 'Ik ben eigenaar').length < b, before);
  // claim the rest too (setup for the next journey; not counted)
  const n0 = current.n;
  while (await page.getByRole('button', { name: 'Ik ben eigenaar' }).count()) {
    const c = await page.getByRole('button', { name: 'Ik ben eigenaar' }).count();
    await page.getByRole('button', { name: 'Ik ben eigenaar' }).first().click();
    await page.waitForFunction((b) => [...document.querySelectorAll('button')].filter((x) => x.textContent?.trim() === 'Ik ben eigenaar').length < b, c);
  }
  current.n = n0;
});

await journey('complete_task', 'Eigen applicatie verifiëren vanuit Mijn taken (SC-002: ≤ 3 interacties)', async () => {
  // a fresh verification round now assigns "verify" tasks to the owner
  const r = await page.evaluate(async (s) => (await fetch(`/api/t/${s}/campaigns`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-regie-csrf': '1' }, body: JSON.stringify({ name: 'Ronde 2', scope: 'all' }) })).status, slug);
  if (r !== 200) throw new Error('campaign start via API failed: ' + r);
  await page.goto(`${BASE}/t/${slug}/tasks`);
  await expectVisible(page.getByRole('button', { name: 'Klopt nog' }));
  const before = await page.getByRole('button', { name: 'Klopt nog' }).count();
  await ui.click(page.getByRole('button', { name: 'Klopt nog' }).first());
  await page.waitForFunction((b) => [...document.querySelectorAll('button')].filter((x) => x.textContent?.trim() === 'Klopt nog').length < b, before);
  if (current.n > 3) throw new Error(`verifiëren kostte ${current.n} interacties (> 3)`);
});

await journey('search_palette', 'Applicatie vinden via Ctrl+K', async () => {
  await page.goto(`${BASE}/t/${slug}`);
  await expectVisible(page.getByRole('heading', { level: 1 }));
  current.n++; await page.keyboard.press('Control+k');
  await ui.fill(page.getByRole('combobox').or(page.getByPlaceholder(/zoek/i)).last(), 'Burgerzaken');
  await ui.press(page.getByRole('combobox').or(page.getByPlaceholder(/zoek/i)).last(), 'Enter');
  await expectVisible(page.getByRole('heading', { name: 'Burgerzaken Pilot' }));
});

await journey('mfa_enrol', 'Tweestapsverificatie instellen', async () => {
  await page.goto(`${BASE}/account`);
  const resp = page.waitForResponse((r) => r.url().endsWith('/api/auth/mfa/setup')); resp.catch(() => {});
  await ui.click(page.getByRole('button', { name: 'Instellen' }));
  const { secret } = await (await resp).json();
  await ui.fill(page.getByLabel(/code/i).first(), totp(secret));
  await ui.click(page.getByRole('button', { name: 'Activeren' }));
  await expectVisible(page.getByText(/herstelcodes/i));
  await ui.click(page.getByRole('button', { name: /bewaard|klaar|sluiten/i }).first());
  globalThis.__secret = secret;
});

await journey('login_mfa', 'Uitloggen en inloggen met MFA', async () => {
  await page.goto(`${BASE}/t/${slug}`);
  await ui.click(page.getByRole('button', { name: /gebruikersmenu/i }));
  await ui.click(page.getByRole('button', { name: 'Uitloggen' }));
  await page.waitForURL(/\/login/);
  await ui.fill(page.getByLabel(/e-mail/i), email);
  await ui.click(page.getByRole('button', { name: 'Doorgaan' }));
  await ui.fill(page.getByLabel(/wachtwoord/i).first(), password);
  await ui.click(page.getByRole('button', { name: 'Inloggen' }));
  await page.waitForURL(/\/mfa/, { timeout: 8000 });
  await ui.fill(page.getByLabel(/code/i).first(), totp(globalThis.__secret)); // auto-submits at 6 digits
  await page.waitForURL(new RegExp(`/t/${slug}`), { timeout: 8000 });
});

await journey('connect_ai', 'API-token voor Copilot/Claude maken', async () => {
  await page.goto(`${BASE}/t/${slug}/settings?tab=integrations`);
  await ui.click(page.getByRole('button', { name: 'Token aanmaken' }));
  await ui.fill(page.getByLabel('Naam'), 'Copilot Studio');
  await ui.click(page.getByRole('button', { name: 'Aanmaken', exact: true }));
  await expectVisible(page.getByText(/rp_pat_/));
});

await journey('validation_recovery', 'Formulier zonder naam opslaan en direct herstellen', async () => {
  await page.goto(`${BASE}/t/${slug}/applications/new`);
  await expectVisible(page.getByRole('heading', { level: 1 }));
  await ui.click(page.getByRole('button', { name: 'Opslaan', exact: true }));
  await expectVisible(page.getByRole('alert'));
  // the error must be announced and focus must land on the field to fix; otherwise the user needs an extra click
  const focused = await page.evaluate(() => document.activeElement?.id);
  if (focused !== 'name') { current.n++; await page.getByLabel(/^Naam/).first().click(); }
  await ui.fill(page.getByLabel(/^Naam/).first(), 'Herstelde applicatie');
  await ui.click(page.getByRole('button', { name: 'Opslaan', exact: true }));
  await expectVisible(page.getByRole('heading', { name: 'Herstelde applicatie' }));
});

await journey('mobile_nav', 'Op mobiel via het menu naar Applicaties', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/t/${slug}`);
  await expectVisible(page.getByRole('heading', { level: 1 }));
  await ui.click(page.getByRole('button', { name: /menu openen|open menu|navigatie/i }).first());
  await ui.click(page.getByRole('link', { name: 'Applicaties', exact: true }).last());
  await expectVisible(page.getByRole('heading', { name: 'Applicaties' }));
  await page.setViewportSize({ width: 1360, height: 900 });
});

await browser.close();
if (pageErrors.length) { console.log('\nPage errors:'); for (const e of [...new Set(pageErrors)]) console.log('  ' + e); }
if (OUT) {
  mkdirSync(path.dirname(OUT), { recursive: true });
  writeFileSync(OUT, 'journey\tinteractions\tms\tok\ttitle\n' + results.map((r) => [r.key, r.n, r.ms, r.ok, r.title].join('\t')).join('\n') + '\n');
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} journeys passed`);
process.exit(failed || pageErrors.length ? 1 : 0);
