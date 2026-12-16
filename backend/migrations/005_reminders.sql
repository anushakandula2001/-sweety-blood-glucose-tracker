-- Written by the daily job: patients who had fewer than four readings in the evening. At most one line per day.
CREATE TABLE reminders (
  user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  reminder_date date NOT NULL,
  reading_count smallint NOT NULL CHECK (reading_count BETWEEN 0 AND 3),
  missing_slots text[] NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, reminder_date)
);
