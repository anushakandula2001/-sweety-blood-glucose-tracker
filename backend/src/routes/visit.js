import { Router } from 'express';
import { idParams, questionBody, shareBody, sharedBody, visitQuery } from '../lib/schemas.js';
import { parse } from '../middleware/validate.js';

/** Preparing a doctor's visit, and managing links for doctors and family. */
export function visitRoutes({ visits }) {
  const router = Router();

  router.get('/', async (req, res) => {
    res.json({ visit: await visits.preview(req.user, parse(visitQuery, req.query).days) });
  });

  router.get('/questions', async (req, res) => res.json({ questions: await visits.listQuestions(req.user.id) }));
  router.post('/questions', async (req, res) => {
    res.status(201).json({ question: await visits.addQuestion(req.user.id, parse(questionBody, req.body).text) });
  });
  router.delete('/questions/:id', async (req, res) => {
    await visits.removeQuestion(req.user.id, parse(idParams, req.params).id);
    res.status(204).end();
  });

  router.get('/links', async (req, res) => res.json({ links: await visits.listLinks(req.user.id) }));
  router.post('/links', async (req, res) => {
    res.status(201).json(await visits.createLink(req.user, parse(shareBody, req.body)));
  });
  router.delete('/links/:id', async (req, res) => {
    await visits.removeLink(req.user.id, parse(idParams, req.params).id);
    res.status(204).end();
  });

  return router;
}

/** Opening a link. The token arrives in the body, so it never ends up in server logs. */
export function sharedRoutes({ visits }) {
  const router = Router();
  router.post('/', async (req, res) => res.json({ shared: await visits.open(parse(sharedBody, req.body).token) }));
  return router;
}
