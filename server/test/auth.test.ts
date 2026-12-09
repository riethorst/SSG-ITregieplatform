import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { Client, login, makeTenant, makeUser, startServer, totp, uniq } from './helpers.js';
import { sys, closePools } from '../src/db/pool.js';

let app: FastifyInstance;
beforeAll(async () => { app = await startServer(); });
afterAll(async () => { await app.close(); await closePools(); });

describe('signup & login', () => {
  it('signs up, creates a tenant and returns the session', async () => {
    const c = new Client();
    const email = `${uniq('signup')}@test.local`;
    const r = await c.post('/api/auth/signup', { name: 'Anne', email, password: 'Lang-genoeg-123', organization: 'Gemeente Test', template: 'empty' });
    expect(r.status).toBe(200);
    expect(r.json.tenant.slug).toMatch(/gemeente-test/);
    const me = await c.get('/api/auth/me');
    expect(me.json.user.email).toBe(email);
    expect(me.json.tenants[0].role).toBe('owner');
    expect(me.json.tenants[0].access).toBe('OK');
  });

  it('rejects duplicate e-mail and weak passwords', async () => {
    const u = await makeUser();
    const c = new Client();
    expect((await c.post('/api/auth/signup', { name: 'X', email: u.email, password: 'Lang-genoeg-123', organization: 'Dup org' })).json.code).toBe('EMAIL_TAKEN');
    expect((await c.post('/api/auth/signup', { name: 'X', email: `${uniq()}@t.nl`, password: 'kort', organization: 'Org' })).status).toBe(400);
  });

  it('refuses wrong passwords without revealing whether the user exists', async () => {
    const u = await makeUser();
    const a = await new Client().post('/api/auth/login', { email: u.email, password: 'fout-wachtwoord' });
    const b = await new Client().post('/api/auth/login', { email: 'bestaat-niet@test.local', password: 'fout-wachtwoord' });
    expect(a.status).toBe(401); expect(b.status).toBe(401);
    expect(a.json.message).toBe(b.json.message);
  });

  it('logout destroys the session', async () => {
    const u = await makeUser();
    const c = await login(u.email, u.password);
    expect((await c.get('/api/auth/me')).status).toBe(200);
    await c.post('/api/auth/logout');
    expect((await c.get('/api/auth/me')).status).toBe(401);
  });
});

describe('MFA (TOTP + recovery codes)', () => {
  it('enables MFA, then requires a second factor at login', async () => {
    const u = await makeUser();
    const c = await login(u.email, u.password);
    const setup = await c.post('/api/auth/mfa/setup');
    expect(setup.json.secret).toMatch(/^[A-Z2-7]+$/);
    expect(setup.json.qr).toMatch(/^data:image\/png/);
    expect((await c.post('/api/auth/mfa/enable', { code: '000000' })).status).toBe(400);
    const en = await c.post('/api/auth/mfa/enable', { code: totp(setup.json.secret) });
    expect(en.status).toBe(200);
    expect(en.json.recoveryCodes).toHaveLength(10);

    // fresh login: session is MFA-pending and has no tenant data access
    const c2 = await login(u.email, u.password);
    const me = await c2.get('/api/auth/me');
    expect(me.json).toEqual({ mfaPending: true });
    expect((await c2.post('/api/auth/mfa/verify', { code: '123456' })).json.code).toBe('MFA_INVALID');
    const ok = await c2.post('/api/auth/mfa/verify', { code: totp(setup.json.secret) });
    expect(ok.status).toBe(200);
    expect((await c2.get('/api/auth/me')).json.session.amr).toContain('mfa');

    // recovery code works once
    const rc = en.json.recoveryCodes[0];
    const c3 = await login(u.email, u.password);
    expect((await c3.post('/api/auth/mfa/verify', { code: rc })).json.usedRecovery).toBe(true);
    const c4 = await login(u.email, u.password);
    expect((await c4.post('/api/auth/mfa/verify', { code: rc })).status).toBe(401);
  });

  it('blocks tenant access while MFA is pending', async () => {
    const u = await makeUser();
    const t = await makeTenant(u.id);
    const c = await login(u.email, u.password);
    const s = await c.post('/api/auth/mfa/setup');
    await c.post('/api/auth/mfa/enable', { code: totp(s.json.secret) });
    const c2 = await login(u.email, u.password);
    const r = await c2.get(`/api/t/${t.slug}/applications`);
    expect([401, 403]).toContain(r.status);
  });

  it('tenant policy require_mfa forces enrolment before data access', async () => {
    const u = await makeUser();
    const t = await makeTenant(u.id);
    await sys('UPDATE tenants SET require_mfa = true WHERE id = $1', [t.id]);
    const c = await login(u.email, u.password);
    const me = await c.get('/api/auth/me');
    expect(me.json.tenants.find((x: any) => x.slug === t.slug).access).not.toBe('OK');
    expect((await c.get(`/api/t/${t.slug}/applications`)).status).toBe(403);
    const s = await c.post('/api/auth/mfa/setup');
    await c.post('/api/auth/mfa/enable', { code: totp(s.json.secret) });
    expect((await c.get(`/api/t/${t.slug}/applications`)).status).toBe(200);
  });
});

describe('sessions & password', () => {
  it('lists and revokes other sessions; password change works', async () => {
    const u = await makeUser();
    const a = await login(u.email, u.password);
    const b = await login(u.email, u.password);
    const list = await a.get('/api/auth/sessions');
    expect(list.json.length ?? list.json.sessions?.length).toBeGreaterThanOrEqual(2);
    const sessions = list.json.sessions ?? list.json;
    const other = sessions.find((s: any) => !s.current);
    expect((await a.del(`/api/auth/sessions/${other.id}`)).status).toBe(200);
    expect((await b.get('/api/auth/me')).status).toBe(401);
    expect((await a.post('/api/auth/password', { current: 'fout', password: 'Nieuw-wachtwoord-1' })).status).toBeGreaterThanOrEqual(400);
  });
});

describe('rate limiting', () => {
  it('throttles login attempts', async () => {
    await app.close();
    app = await startServer({ rateLimit: true });
    const statuses: number[] = [];
    let last: any;
    for (let i = 0; i < 6; i++) { last = await new Client().post('/api/auth/login', { email: 'brute@test.local', password: 'x' }); statuses.push(last.status); }
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(statuses[5]).toBe(429);
    expect(last.json.message).toMatch(/Te veel/);
    // another account from the same IP is not affected
    expect((await new Client().post('/api/auth/login', { email: 'collega@test.local', password: 'x' })).status).toBe(401);
    await app.close();
    app = await startServer();
  });
});
