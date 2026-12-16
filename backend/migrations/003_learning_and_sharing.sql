ALTER TABLE readings
  ADD COLUMN tags text[] NOT NULL DEFAULT '{}'
    CHECK (tags <@ ARRAY['active', 'large_meal', 'sweet_food', 'poor_sleep', 'stress', 'unwell']),
  -- Chosen by the device, so a reading sent twice after a lost connection is stored once.
  ADD COLUMN client_id uuid,
  ADD CONSTRAINT readings_client_id UNIQUE (user_id, client_id);

-- "What does rice do to me?" (one condition) or "Does a walk help?" (two, compared).
CREATE TABLE experiments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title       text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 100),
  condition_a text NOT NULL CHECK (char_length(condition_a) BETWEEN 1 AND 60),
  condition_b text CHECK (char_length(condition_b) BETWEEN 1 AND 60),
  tries       smallint NOT NULL DEFAULT 3 CHECK (tries BETWEEN 2 AND 5), -- wanted for each condition
  created_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX experiments_user_id ON experiments (user_id);

-- One try: a reading before and a reading after. Both are ordinary readings and count towards the daily four.
CREATE TABLE trials (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  experiment_id     uuid NOT NULL REFERENCES experiments (id) ON DELETE CASCADE,
  condition         text NOT NULL CHECK (condition IN ('a', 'b')),
  before_reading_id uuid NOT NULL UNIQUE REFERENCES readings (id) ON DELETE CASCADE,
  after_reading_id  uuid UNIQUE REFERENCES readings (id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (before_reading_id <> after_reading_id)
);
CREATE INDEX trials_experiment_id ON trials (experiment_id);

-- Names only: Sweety never stores or suggests doses.
CREATE TABLE medications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  moment      text NOT NULL CHECK (moment IN ('morning', 'midday', 'evening', 'bedtime')),
  started_on  date NOT NULL,
  archived_at timestamptz
);
CREATE INDEX medications_user_id ON medications (user_id);
CREATE TABLE medication_ticks (
  medication_id uuid NOT NULL REFERENCES medications (id) ON DELETE CASCADE,
  taken_on      date NOT NULL,
  PRIMARY KEY (medication_id, taken_on)
);

CREATE TABLE questions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  text       text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX questions_user_id ON questions (user_id);

CREATE TABLE share_links (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- SHA-256 of the token in the link; the link itself is shown once and never stored.
  token_hash     bytea NOT NULL UNIQUE,
  kind           text NOT NULL CHECK (kind IN ('doctor', 'family')),
  label          text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 60),
  -- A doctor link covers a fixed period. A family link always shows the latest days.
  period_from    date,
  period_to      date,
  include_notes  boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL,
  view_count     integer NOT NULL DEFAULT 0,
  last_viewed_at timestamptz,
  CHECK ((kind = 'doctor') = (period_from IS NOT NULL AND period_to IS NOT NULL))
);
CREATE INDEX share_links_user_id ON share_links (user_id);
