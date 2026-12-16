import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, createTestPool, reading, registeredClient, reset } from './helpers.js';

let pool;
let app;
let patient;
let doctor;
beforeAll(async () => {
  pool = await createTestPool();
  app = createTestApp(pool);
});
beforeEach(async () => {
  await reset(pool);
  patient = await registeredClient(app);
  doctor = await registeredClient(app, { fullName: 'Dr Mehta', role: 'doctor' });
  await patient.agent.post('/api/readings').send(reading({ value: 190, notes: 'private thought' })).expect(201);
});
afterAll(() => pool?.end());

const assign = (as = patient, email = doctor.email) => as.agent.post('/api/account/doctors').send({ email });
const reportUrl = (type = 'daily', id = patient.user.id) => `/api/doctor/patients/${id}/reports/${type}`;

describe('doctors', () => {
  it('see the reports of a patient who added them, in all report types', async () => {
    expect(doctor.user.role).toBe('doctor');
    expect((await assign(patient, ` ${doctor.email.toUpperCase()} `).expect(201)).body.doctor).toMatchObject({ fullName: 'Dr Mehta' });
    const { patients } = (await doctor.agent.get('/api/doctor/patients').expect(200)).body;
    expect(patients).toEqual([
      {
        id: patient.user.id, fullName: 'Asha Rao', unit: 'mg/dL', targetLow: 70, targetHigh: 180,
        latestReading: { date: '2025-06-15', slot: 'morning', value: 190 },
      },
    ]);
    const own = (await patient.agent.get('/api/reports/daily')).body.report;
    const seen = (await doctor.agent.get(reportUrl()).expect(200)).body.report;
    expect(seen.summary).toEqual(own.summary);
    expect(seen.readings[0]).toMatchObject({ value: 190, slot: 'morning', notes: null });
    for (const type of ['month-to-date', 'monthly', 'range?from=2025-06-01&to=2025-06-15']) await doctor.agent.get(reportUrl(type)).expect(200);
    expect(JSON.stringify([patients, seen])).not.toMatch(/private thought|@example\.com/);
  });

  it('see nobody else, and nothing any more once the patient removes them', async () => {
    const stranger = await registeredClient(app);
    await doctor.agent.get(reportUrl()).expect(404);
    await assign().expect(201);
    await assign().expect(201); // twice changes nothing
    expect((await patient.agent.get('/api/account/doctors')).body.doctors).toHaveLength(1);
    await doctor.agent.get(reportUrl()).expect(200);
    await doctor.agent.get(reportUrl('daily', stranger.user.id)).expect(404);
    const colleague = await registeredClient(app, { role: 'doctor' });
    await colleague.agent.get(reportUrl()).expect(404);

    await stranger.agent.delete(`/api/account/doctors/${doctor.user.id}`).expect(404);
    await patient.agent.delete(`/api/account/doctors/${doctor.user.id}`).expect(204);
    await doctor.agent.get(reportUrl()).expect(404);
    expect((await doctor.agent.get('/api/doctor/patients')).body.patients).toEqual([]);
  });

  it('have no readings of their own and cannot change a patient’s', async () => {
    await assign().expect(201);
    for (const path of ['readings', 'reports/daily', 'insights', 'experiments', 'medications', 'visit', 'account/doctors']) {
      expect((await doctor.agent.get(`/api/${path}`).expect(403)).body.error.code).toBe('FORBIDDEN');
    }
    await doctor.agent.post('/api/readings').send(reading()).expect(403);
    const { id } = (await patient.agent.get('/api/readings')).body.readings[0];
    await doctor.agent.delete(`/api/readings/${id}`).expect(403);
    await doctor.agent.post(reportUrl()).expect(404);
  });

  it('are found only if the account belongs to a doctor', async () => {
    const other = await registeredClient(app);
    for (const email of ['nobody@example.com', other.email]) {
      expect((await assign(patient, email).expect(404)).body.error.fields).toHaveProperty('email');
    }
    await assign(patient, 'nope').expect(400);
    await patient.agent.get('/api/doctor/patients').expect(403);
    await other.agent.post('/api/auth/register').send({ fullName: 'X', email: 'x@example.com', password: 'a long password', timezone: 'UTC', role: 'admin' }).expect(400);
  });
});
