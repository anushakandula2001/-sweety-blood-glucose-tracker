import { Router } from 'express';
import { toCsv } from '../lib/csv.js';
import { exportQuery, idParams, newReadingBody, readingBody, readingsQuery } from '../lib/schemas.js';
import { parse } from '../middleware/validate.js';

export function readingRoutes({ readings, lessons }) {
  const router = Router();

  router.get('/', async (req, res) => {
    res.json(await readings.list(req.user, parse(readingsQuery, req.query)));
  });

  router.post('/', async (req, res) => {
    const reading = await readings.create(req.user, parse(newReadingBody, req.body));
    res.status(201).location(`/api/readings/${reading.id}`).json({ reading, lesson: await lessons.forReading(req.user, reading) });
  });

  router.get('/export', async (req, res) => {
    const rows = await readings.listRange(req.user.id, parse(exportQuery, req.query));
    res.attachment('sweety-readings.csv').type('text/csv').send(toCsv(rows, req.user));
  });

  router.get('/:id', async (req, res) => {
    const { id } = parse(idParams, req.params);
    res.json({ reading: await readings.get(req.user.id, id) });
  });

  router.get('/:id/lesson', async (req, res) => {
    const { id } = parse(idParams, req.params);
    res.json({ lesson: await lessons.forReading(req.user, await readings.get(req.user.id, id)) });
  });

  router.put('/:id', async (req, res) => {
    const { id } = parse(idParams, req.params);
    const reading = await readings.update(req.user, id, parse(readingBody, req.body));
    res.json({ reading, lesson: await lessons.forReading(req.user, reading) });
  });

  router.delete('/:id', async (req, res) => {
    const { id } = parse(idParams, req.params);
    await readings.remove(req.user.id, id);
    res.status(204).end();
  });

  return router;
}
