import { Router } from 'express';
import { changePasswordBody, deleteAccountBody, preferencesBody, profileBody } from '../lib/schemas.js';
import { parse } from '../middleware/validate.js';

export function accountRoutes({ users, sessions, reportCache, limiters }) {
  const router = Router();

  router.put('/profile', async (req, res) => {
    res.json({ user: await users.updateProfile(req.user.id, parse(profileBody, req.body)) });
  });

  router.put('/preferences', async (req, res) => {
    res.json({ user: await users.updatePreferences(req.user.id, parse(preferencesBody, req.body)) });
  });

  router.put('/password', limiters.password, async (req, res) => {
    await users.changePassword(req.user.id, parse(changePasswordBody, req.body));
    await sessions.start(res, req.user.id);
    res.status(204).end();
  });

  router.delete('/', limiters.password, async (req, res) => {
    await users.deleteAccount(req.user.id, parse(deleteAccountBody, req.body));
    await reportCache.clear(req.user.id);
    sessions.clearCookie(res);
    res.status(204).end();
  });

  return router;
}
