import { Router } from 'express';
import { experimentBody, finishBody, finishTrialBody, idParams, startTrialBody, trialParams } from '../lib/schemas.js';
import { parse } from '../middleware/validate.js';

export function experimentRoutes({ experiments, lessons }) {
  const router = Router();

  router.get('/', async (req, res) => res.json({ experiments: await experiments.list(req.user) }));
  router.get('/next', async (req, res) => res.json({ next: await lessons.next(req.user) }));

  router.post('/', async (req, res) => {
    res.status(201).json({ experiment: await experiments.create(req.user, parse(experimentBody, req.body)) });
  });
  router.patch('/:id', async (req, res) => {
    const { id } = parse(idParams, req.params);
    res.json({ experiment: await experiments.setFinished(req.user, id, parse(finishBody, req.body).finished) });
  });
  router.delete('/:id', async (req, res) => {
    await experiments.remove(req.user, parse(idParams, req.params).id);
    res.status(204).end();
  });

  router.post('/:id/trials', async (req, res) => {
    const { id } = parse(idParams, req.params);
    res.status(201).json(await experiments.startTrial(req.user, id, parse(startTrialBody, req.body)));
  });
  router.put('/:id/trials/:trialId/after', async (req, res) => {
    const { id, trialId } = parse(trialParams, req.params);
    res.json(await experiments.finishTrial(req.user, id, trialId, parse(finishTrialBody, req.body)));
  });
  router.delete('/:id/trials/:trialId', async (req, res) => {
    const { id, trialId } = parse(trialParams, req.params);
    await experiments.removeTrial(req.user, id, trialId);
    res.status(204).end();
  });

  return router;
}
