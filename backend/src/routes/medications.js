import { Router } from 'express';
import { idParams, medicationBody, tickBody, tickParams } from '../lib/schemas.js';
import { parse } from '../middleware/validate.js';

export function medicationRoutes({ medications }) {
  const router = Router();

  router.get('/', async (req, res) => res.json({ medications: await medications.list(req.user) }));
  router.post('/', async (req, res) => {
    res.status(201).json({ medication: await medications.create(req.user, parse(medicationBody, req.body)) });
  });
  router.delete('/:id', async (req, res) => {
    await medications.archive(req.user, parse(idParams, req.params).id);
    res.status(204).end();
  });
  router.put('/:id/ticks/:date', async (req, res) => {
    const { id, date } = parse(tickParams, req.params);
    await medications.tick(req.user, id, date, parse(tickBody, req.body).taken);
    res.status(204).end();
  });

  return router;
}
