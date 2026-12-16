CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name     text NOT NULL CHECK (char_length(full_name) BETWEEN 1 AND 100),
  email         text NOT NULL CHECK (char_length(email) <= 254),
  password_hash text NOT NULL,
  -- IANA name. Decides what "today" means for this patient.
  timezone      text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_unique ON users (lower(email));

CREATE TABLE sessions (
  -- SHA-256 of the cookie token: a leaked table cannot be used to log in.
  token_hash bytea PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_id ON sessions (user_id);
CREATE INDEX sessions_expires_at ON sessions (expires_at);

CREATE TABLE readings (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- Date and time as shown on the patient's clock, deliberately without a time zone.
  reading_date date NOT NULL,
  reading_time time(0) NOT NULL,
  -- Internal: one of the day's four places. With the unique constraint below this makes
  -- a fifth reading impossible, even if requests race. It does not imply time order.
  slot         smallint NOT NULL CHECK (slot BETWEEN 1 AND 4),
  value_mgdl   smallint NOT NULL CHECK (value_mgdl BETWEEN 20 AND 600),
  context      text NOT NULL CHECK (context IN ('fasting', 'before_meal', 'after_meal', 'bedtime', 'other')),
  notes        text CHECK (char_length(notes) <= 500),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  -- Also serves every query by user and date range.
  CONSTRAINT readings_four_per_day UNIQUE (user_id, reading_date, slot)
);
