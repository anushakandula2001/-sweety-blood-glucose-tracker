import { Router } from 'express';
import { doctorBody, idParams } from '../lib/schemas.js';
import { parse } from '../middleware/validate.js';
import { reportRoutes } from './reports.js';

/** What a doctor can do: see their patients and read their reports. There is no route that changes anything. */
export function doctorRoutes({ doctors, ...services }) {
  const router = Router();

  router.get('/patients', async (req, res) => res.json({ patients: await doctors.listPatients(req.user.id) }));

  // Checked again on every request, so access ends the moment the patient removes the doctor.
  router.use('/patients/:id', async (req, res, next) => {
    req.patient = await doctors.getPatient(req.user.id, parse(idParams, req.params).id);
    next();
  });
  router.get('/patients/:id', (req, res) => {
    const { id, fullName, timezone, unit, targetLow, targetHigh } = req.patient;
    res.json({ patient: { id, fullName, timezone, unit, targetLow, targetHigh } });
  });
  // Notes are personal, and the patient did not agree to share them.
  router.use('/patients/:id/reports', reportRoutes({ ...services, patientOf: (req) => req.patient, includeNotes: false }));

  return router;
}

/** The patient's side: choosing who may read their reports. */
export function myDoctorRoutes({ doctors }) {
  const router = Router();
  router.get('/', async (req, res) => res.json({ doctors: await doctors.listDoctors(req.user.id) }));
  router.post('/', async (req, res) => {
    res.status(201).json({ doctor: await doctors.assign(req.user.id, parse(doctorBody, req.body).email) });
  });
  router.delete('/:id', async (req, res) => {
    await doctors.unassign(req.user.id, parse(idParams, req.params).id);
    res.status(204).end();
  });
  return router;
}
