import { Router } from 'express';
import { addDays, localDateTime } from '../lib/dates.js';
import { insightsQuery } from '../lib/schemas.js';
import { parse } from '../middleware/validate.js';
import { A1C_DAYS, buildInsights } from '../services/insights.js';

export function insightRoutes({ readings, now }) {
  const router = Router();

  // The last N days including today, compared with the N days before them.
  router.get('/', async (req, res) => {
    const { days } = parse(insightsQuery, req.query);
    const today = localDateTime(req.user.timezone, now()).date;
    const period = { from: addDays(today, 1 - days), to: today };
    const previousPeriod = { from: addDays(today, 1 - 2 * days), to: addDays(today, -days) };
    const [recent, a1cReadings, streak] = await Promise.all([
      readings.listRange(req.user.id, { from: previousPeriod.from, to: today }),
      readings.listRange(req.user.id, { from: addDays(today, 1 - A1C_DAYS), to: today }),
      readings.streak(req.user.id, today),
    ]);
    res.json({
      insights: buildInsights({ days, period, previousPeriod, readings: recent, a1cReadings, streak, user: req.user }),
    });
  });

  return router;
}
