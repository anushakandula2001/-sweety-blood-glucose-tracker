import { scryptSync } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { client, createTestApp, createTestPool, PASSWORD, reading, registeredClient, reset } from './helpers.js';

let pool;
let app;
beforeAll(async () => {
  pool = await createTestPool();
  app = createTestApp(pool);
});
beforeEach(() => reset(pool));
afterAll(() => pool?.end());

const account = { fullName: 'Asha Rao', email: 'asha@example.com', password: PASSWORD, timezone: 'Asia/Kolkata' };

describe('registration', () => {
  it('creates an account, logs in and never returns the password', async () => {
    const agent = client(app);
    const response = await agent.post('/api/auth/register').send({ ...account, email: ' Asha@Example.com ' }).expect(201);
    expect(response.body.user).toEqual({
      id: expect.any(String),
      fullName: 'Asha Rao',
      email: 'asha@example.com',
      role: 'patient',
      timezone: 'Asia/Kolkata',
      unit: 'mg/dL',
      targetLow: 70,
      targetHigh: 180,
      plan: [],
    });
    await agent.get('/api/auth/me').expect(200);
  });

  it('stores neither the password nor the session token in plain form', async () => {
    const response = await client(app).post('/api/auth/register').send(account).expect(201);
    const cookie = response.headers['set-cookie'][0];
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    const token = cookie.match(/sweety_session=([^;]+)/)[1];
    const { rows } = await pool.query('SELECT password_hash, token_hash FROM users JOIN sessions ON user_id = users.id');
    expect(rows[0].password_hash).toMatch(/^\$2b\$12\$/); // bcrypt
    expect(rows[0].password_hash).not.toContain(PASSWORD);
    expect(rows[0].token_hash.toString('utf8')).not.toContain(token);
  });

  it('marks the cookie Secure when configured', async () => {
    const secureApp = createTestApp(pool, { config: { cookieSecure: true } });
    const response = await client(secureApp).post('/api/auth/register').send(account).expect(201);
    expect(response.headers['set-cookie'][0]).toMatch(/Secure/);
  });

  it('refuses a second account with the same email, ignoring case', async () => {
    await client(app).post('/api/auth/register').send(account).expect(201);
    const response = await client(app).post('/api/auth/register').send({ ...account, email: 'ASHA@example.com' }).expect(409);
    expect(response.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('reports every invalid field', async () => {
    const response = await client(app)
      .post('/api/auth/register')
      .send({ fullName: ' ', email: 'nope', password: 'short', timezone: 'Mars/Olympus' })
      .expect(400);
    expect(Object.keys(response.body.error.fields).sort()).toEqual(['email', 'fullName', 'password', 'timezone']);
  });

  it('rejects a name holding a NUL character instead of failing', async () => {
    await client(app).post('/api/auth/register').send({ ...account, fullName: 'A\0B' }).expect(400);
  });
});

describe('login and logout', () => {
  it('gives the same answer for a wrong password and an unknown email', async () => {
    const { email } = await registeredClient(app);
    const wrong = await client(app).post('/api/auth/login').send({ email, password: 'not the password' }).expect(401);
    const unknown = await client(app).post('/api/auth/login').send({ email: 'x@example.com', password: PASSWORD }).expect(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('ends the session on the server at logout', async () => {
    const { email } = await registeredClient(app);
    const login = await client(app).post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    await request(app).get('/api/auth/me').set('Cookie', cookie).expect(200);
    await request(app).post('/api/auth/logout').set('Cookie', cookie).set('X-Requested-With', 'sweety').expect(204);
    // A copied cookie no longer works.
    await request(app).get('/api/auth/me').set('Cookie', cookie).expect(401);
  });

  it('rejects an expired session', async () => {
    const { agent } = await registeredClient(app);
    await pool.query(`UPDATE sessions SET expires_at = now() - interval '1 second'`);
    await agent.get('/api/auth/me').expect(401);
  });

  it('lets accounts from before bcrypt log in, and upgrades their hash', async () => {
    const { email } = await registeredClient(app);
    const salt = Buffer.alloc(16, 7);
    const key = scryptSync(PASSWORD, salt, 32, { N: 1024, r: 8, p: 1 });
    const old = ['scrypt', 1024, 8, 1, salt.toString('base64'), key.toString('base64')].join('$');
    await pool.query('UPDATE users SET password_hash = $1', [old]);
    await client(app).post('/api/auth/login').send({ email, password: 'not the password' }).expect(401);
    await client(app).post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
    expect((await pool.query('SELECT password_hash FROM users')).rows[0].password_hash).toMatch(/^\$2b\$/);
    await client(app).post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
  });

  it('limits repeated failed logins', async () => {
    const limitedApp = createTestApp(pool, { config: { rateLimits: true } });
    const attempt = () => client(limitedApp).post('/api/auth/login').send({ email: 'x@example.com', password: 'wrong' });
    for (let i = 0; i < 10; i++) await attempt().expect(401);
    const blocked = await attempt().expect(429);
    expect(blocked.body.error.code).toBe('TOO_MANY_REQUESTS');
  });
});

describe('request protection', () => {
  it.each([
    ['get', '/api/auth/me'],
    ['get', '/api/readings'],
    ['post', '/api/readings'],
    ['get', '/api/reports/daily'],
    ['get', '/api/insights'],
    ['get', '/api/experiments'],
    ['get', '/api/medications'],
    ['get', '/api/visit'],
    ['get', '/api/visit/links'],
    ['get', '/api/doctor/patients'],
    ['get', '/api/account/doctors'],
    ['get', '/api/readings/export'],
    ['put', '/api/account/profile'],
    ['delete', '/api/account'],
  ])('requires login for %s %s', async (method, path) => {
    await client(app)[method](path).expect(401);
  });

  it('refuses writes without the app header (CSRF)', async () => {
    const response = await request(app).post('/api/auth/login').send({ email: 'x@example.com', password: 'x' }).expect(403);
    expect(response.body.error.code).toBe('CSRF_HEADER_MISSING');
  });

  it('answers malformed JSON and unknown endpoints cleanly', async () => {
    const bad = await client(app).post('/api/auth/login').type('json').send('{"email":').expect(400);
    expect(bad.body.error.code).toBe('INVALID_JSON');
    const missing = await client(app).get('/api/nothing').expect(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });

  it('sends security and no-cache headers', async () => {
    const response = await request(app).get('/api/health').expect(200);
    expect(response.headers['content-security-policy']).toBeDefined();
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});

describe('account', () => {
  it('updates the name and time zone', async () => {
    const { agent } = await registeredClient(app);
    await agent.put('/api/account/profile').send({ fullName: 'Asha R', timezone: 'Europe/London' }).expect(200);
    const me = await agent.get('/api/auth/me').expect(200);
    expect(me.body.user).toMatchObject({ fullName: 'Asha R', timezone: 'Europe/London' });
  });

  it('saves preferences, with the plan in time order', async () => {
    const { agent } = await registeredClient(app);
    const preferences = {
      unit: 'mmol/L',
      targetLow: 80,
      targetHigh: 160,
      plan: [{ time: '22:00', slot: 'after_dinner' }, { time: '07:00', slot: 'morning' }],
    };
    await agent.put('/api/account/preferences').send(preferences).expect(200);
    const me = await agent.get('/api/auth/me').expect(200);
    expect(me.body.user).toMatchObject({ ...preferences, plan: preferences.plan.toReversed() });
  });

  it.each([
    ['unit', { unit: 'g/L' }],
    ['targetLow', { targetLow: 40 }],
    ['targetHigh', { targetLow: 130, targetHigh: 120 }],
    ['plan', { plan: Array.from({ length: 5 }, (_, i) => ({ time: `0${i}:00`, slot: 'morning' })) }],
    ['plan', { plan: [{ time: '07:00', slot: 'morning' }, { time: '07:00', slot: 'after_lunch' }] }],
    ['plan', { plan: [{ time: '07:00', slot: 'morning' }, { time: '08:00', slot: 'morning' }] }],
    ['plan.0.time', { plan: [{ time: '7am', slot: 'morning' }] }],
  ])('rejects an invalid %s preference', async (field, changes) => {
    const { agent } = await registeredClient(app);
    const response = await agent
      .put('/api/account/preferences')
      .send({ unit: 'mg/dL', targetLow: 70, targetHigh: 180, plan: [], ...changes })
      .expect(400);
    expect(response.body.error.fields).toHaveProperty([field]);
  });

  it('changes the password and logs out other devices', async () => {
    const { agent, email } = await registeredClient(app);
    const otherDevice = client(app);
    await otherDevice.post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);

    const wrong = await agent
      .put('/api/account/password')
      .send({ currentPassword: 'wrong', newPassword: 'another long one' })
      .expect(400);
    expect(wrong.body.error.fields.currentPassword).toBeDefined();

    await agent.put('/api/account/password').send({ currentPassword: PASSWORD, newPassword: 'another long one' }).expect(204);
    await agent.get('/api/auth/me').expect(200);
    await otherDevice.get('/api/auth/me').expect(401);
    await client(app).post('/api/auth/login').send({ email, password: PASSWORD }).expect(401);
    await client(app).post('/api/auth/login').send({ email, password: 'another long one' }).expect(200);
  });

  it('deletes the account with its readings, and only with the right password', async () => {
    const { agent } = await registeredClient(app);
    await agent.post('/api/readings').send(reading()).expect(201);
    await agent.delete('/api/account').send({ password: 'wrong' }).expect(400);
    await agent.delete('/api/account').send({ password: PASSWORD }).expect(204);
    await agent.get('/api/auth/me').expect(401);
    const { rows } = await pool.query('SELECT (SELECT count(*) FROM users)::int AS users, (SELECT count(*) FROM readings)::int AS readings');
    expect(rows[0]).toEqual({ users: 0, readings: 0 });
  });
});
