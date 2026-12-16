import { Router } from 'express';
import { loginBody, registerBody } from '../lib/schemas.js';
import { parse } from '../middleware/validate.js';

export function authRoutes({ users, sessions, limiters, requireUser }) {
  const router = Router();

  router.post('/register', limiters.register, async (req, res) => {
    const user = await users.register(parse(registerBody, req.body));
    await sessions.start(res, user.id);
    res.status(201).json({ user });
  });

  router.post('/login', limiters.password, async (req, res) => {
    const user = await users.login(parse(loginBody, req.body));
    await sessions.start(res, user.id);
    res.json({ user });
  });

  router.post('/logout', async (req, res) => {
    await sessions.end(req, res);
    res.status(204).end();
  });

  router.get('/me', requireUser, (req, res) => res.json({ user: req.user }));

  return router;
}
