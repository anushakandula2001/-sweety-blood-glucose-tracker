// Runs the reminder job once, now, whatever the hour: to try it out without Redis or waiting for the evening.
import { loadConfig } from './config.js';
import { createPool } from './db.js';
import { SLOT_NAMES } from './lib/slots.js';
import { migrate } from './migrate.js';
import { createReminderService } from './services/reminders.js';

const pool = createPool(loadConfig());
try {
  await migrate(pool);
  const added = await createReminderService(pool, () => new Date()).logDue(0);
  console.log(`${added.length} new line(s) in the reminder log.`);
  for (const { userId, date, readingCount, missingSlots } of added) {
    console.log(`  ${date}  patient ${userId}: ${readingCount} of 4 readings, missing ${missingSlots.map((slot) => SLOT_NAMES[slot]).join(', ')}`);
  }
} catch (error) {
  console.error('The reminder log could not be written:', error.message || error.code);
  process.exitCode = 1;
} finally {
  await pool.end();
}
