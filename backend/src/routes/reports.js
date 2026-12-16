import { Router } from 'express';
import { localDateTime, monthToDate, previousMonth } from '../lib/dates.js';
import { invalid } from '../lib/errors.js';
import { rangeQuery, reportQuery } from '../lib/schemas.js';
import { parse } from '../middleware/validate.js';
import { buildReport } from '../services/reports.js';

const PERIODS = {
  daily: (date) => ({ from: date, to: date }),
  'month-to-date': monthToDate,
  monthly: previousMonth, // the whole month before the one of the selected date
};

/** The reports of `patientOf(req)`: the logged-in patient, or the one a doctor is looking at. */
export function reportRoutes({ readings, reportCache, now, patientOf = (req) => req.user, includeNotes = true }) {
  const router = Router();

  async function send(req, res, type, period) {
    const patient = patientOf(req);
    const { targetLow, targetHigh } = patient;
    const name = [type, period.from, period.to, targetLow, targetHigh].join(':');
    const { report, hit } = await reportCache.get(patient.id, name, async () =>
      buildReport(type, period, await readings.listRange(patient.id, period), patient),
    );
    if (!includeNotes) report.readings = report.readings.map((reading) => ({ ...reading, notes: null }));
    res.set('X-Cache', hit ? 'HIT' : 'MISS').json({ report });
  }

  // Each report is relative to ?date=YYYY-MM-DD, which defaults to the patient's own today.
  for (const [type, periodFor] of Object.entries(PERIODS)) {
    router.get(`/${type}`, async (req, res) => {
      const today = localDateTime(patientOf(req).timezone, now()).date;
      const { date = today } = parse(reportQuery, req.query);
      if (date > today) throw invalid({ date: 'Date cannot be in the future.' });
      await send(req, res, type, periodFor(date));
    });
  }

  router.get('/range', async (req, res) => send(req, res, 'range', parse(rangeQuery, req.query)));

  return router;
}
