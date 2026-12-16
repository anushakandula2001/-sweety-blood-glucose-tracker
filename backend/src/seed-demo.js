// Creates a demo account with three months of invented readings and two experiments, replacing any earlier one.
import { loadConfig } from './config.js';
import { createPool } from './db.js';
import { addDays, localDateTime } from './lib/dates.js';
import { migrate } from './migrate.js';
import { createExperimentService } from './services/experiments.js';
import { createMedicationService } from './services/medications.js';
import { createReadingService } from './services/readings.js';
import { createUserService } from './services/users.js';
import { createVisitService } from './services/visit.js';

const EMAIL = 'demo@sweety.example';
const PASSWORD = 'sweety demo account';
const DAYS = 100;
const PLAN = [
  { time: '07:00', context: 'fasting' },
  { time: '13:00', context: 'before_meal' },
  { time: '20:30', context: 'after_meal' },
  { time: '22:30', context: 'bedtime' },
];
const TYPICAL = { fasting: 108, before_meal: 118, after_meal: 168, bedtime: 136 };
const NOTES = ['Walked for 30 minutes after dinner', 'Slept badly', 'Ate out with friends', 'Skipped the afternoon snack'];

const config = loadConfig();
if (config.production) {
  console.error('Demo data is for development only.');
  process.exit(1);
}

const pool = createPool(config);
const now = () => new Date();
// Meals tried out on past days: [days ago, time, rise after the meal], one list per condition.
const EXPERIMENTS = [
  {
    title: 'Does a walk after eating help?',
    conditionA: 'Same meal, no walk',
    conditionB: 'Same meal, then a walk',
    tries: 3,
    a: [[24, '13:05', 71], [20, '13:10', 64], [16, '12:55', 78]],
    b: [[22, '13:00', 33], [18, '13:15', 41], [14, '13:05', 29]],
  },
  { title: 'What does rice do to me?', conditionA: 'A meal with rice', conditionB: null, tries: 3, a: [[9, '13:00', 68], [6, '13:10', 82]], b: [] },
];
const TRIAL_DAYS = new Set(EXPERIMENTS.flatMap(({ a, b }) => [...a, ...b].map(([ago]) => ago)));
const jitter = (spread) => (Math.random() + Math.random() - 1) * spread;

try {
  await migrate(pool);
  const users = createUserService(pool);
  const readings = createReadingService(pool, now);
  await pool.query('DELETE FROM users WHERE lower(email) = $1', [EMAIL]);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { id } = await users.register({ fullName: 'Maya Demo', email: EMAIL, password: PASSWORD, timezone });
  const user = await users.updatePreferences(id, { unit: 'mg/dL', targetLow: 70, targetHigh: 180, plan: PLAN });

  const clock = localDateTime(timezone, now());
  let count = 0;
  for (let ago = DAYS; ago >= 0; ago -= 1) {
    const date = addDays(clock.date, -ago);
    const improvement = (ago / DAYS) * 26; // the averages come down over time, so trends have something to show
    for (const { time, context } of PLAN) {
      // These two come from the experiment on such a day.
      if (TRIAL_DAYS.has(ago) && (context === 'before_meal' || context === 'after_meal')) continue;
      if (Math.random() < 0.18 && ago > 9) continue; // some checks are missed
      const [hour, minute] = time.split(':').map(Number);
      const total = hour * 60 + minute + Math.round(jitter(25));
      const at = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
      if (ago === 0 && at > clock.time) continue;
      const tags = context === 'after_meal' && Math.random() < 0.35 ? ['active'] : [];
      const value = Math.round(Math.max(52, TYPICAL[context] + improvement + jitter(62) - tags.length * 38));
      const notes = Math.random() < 0.08 ? NOTES[Math.floor(Math.random() * NOTES.length)] : null;
      await readings.create(user, { value, date, time: at, context, notes, tags });
      count += 1;
    }
  }

  const experiments = createExperimentService(pool, now, readings);
  for (const { a, b, ...plan } of EXPERIMENTS) {
    const { id: experimentId } = await experiments.create(user, plan);
    for (const [condition, trials] of [['a', a], ['b', b]]) {
      for (const [ago, time, rise] of trials) {
        const start = Math.round(110 + jitter(14));
        const check = { date: addDays(clock.date, -ago), notes: null, tags: [] };
        const before = await readings.create(user, { ...check, value: start, time, context: 'before_meal' });
        const later = `${String(Number(time.slice(0, 2)) + 2).padStart(2, '0')}${time.slice(2)}`;
        const after = await readings.create(user, { ...check, value: start + rise, time: later, context: 'after_meal' });
        // Straight into the table, because the service only starts tries with a recent reading.
        await pool.query(
          'INSERT INTO trials (experiment_id, condition, before_reading_id, after_reading_id) VALUES ($1, $2, $3, $4)',
          [experimentId, condition, before.id, after.id],
        );
        count += 2;
      }
    }
  }
  const medications = createMedicationService(pool, now);
  const medicine = await medications.create(user, { name: 'Metformin', moment: 'morning' });
  await pool.query('UPDATE medications SET started_on = $2 WHERE id = $1', [medicine.id, addDays(clock.date, -DAYS)]);
  for (let ago = DAYS; ago > 0; ago -= 1) {
    if (Math.random() < 0.92) await medications.tick(user, medicine.id, addDays(clock.date, -ago), true);
  }
  await createVisitService(pool, now, {}).addQuestion(id, 'Why am I often high after dinner?');

  console.log(`Demo account ready with ${count} readings.\n  Email:    ${EMAIL}\n  Password: ${PASSWORD}`);
} catch (error) {
  console.error('Could not create the demo account:', error.message || error.code);
  process.exitCode = 1;
} finally {
  await pool.end();
}
