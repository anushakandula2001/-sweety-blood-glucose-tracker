import { Router } from 'express';
import { localDateTime, monthToDate, previousMonth } from '../lib/dates.js';
import { invalid } from '../lib/errors.js';
import { rangeQuery, reportQuery } from '../lib/schemas.js';
import { parse } from '../middleware/validate.js';
import { buildReport } from '../services/reports.js';

const PERIODS = {
  daily: (date) => ({ from: date, to: date }),
  'month-to-date': monthToDate,
  'previous-month': previousMonth,
};

export function reportRoutes({ readings, now }) {
  const router = Router();

  // Each report is relative to ?date=YYYY-MM-DD, which defaults to the patient's own today.
  for (const [type, periodFor] of Object.entries(PERIODS)) {
    router.get(`/${type}`, async (req, res) => {
      const today = localDateTime(req.user.timezone, now()).date;
      const { date = today } = parse(reportQuery, req.query);
      if (date > today) throw invalid({ date: 'The date cannot be in the future.' });
      const period = periodFor(date);
      res.json({ report: buildReport(type, period, await readings.listRange(req.user.id, period), req.user) });
    });
  }

  router.get('/range', async (req, res) => {
    const period = parse(rangeQuery, req.query);
    res.json({ report: buildReport('range', period, await readings.listRange(req.user.id, period), req.user) });
  });

  return router;
}
