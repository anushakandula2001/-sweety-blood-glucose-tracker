ALTER TABLE users
  -- Display only: values are always stored in mg/dL.
  ADD COLUMN unit text NOT NULL DEFAULT 'mg/dL' CHECK (unit IN ('mg/dL', 'mmol/L')),
  -- Personal target range in mg/dL, both ends included.
  ADD COLUMN target_low smallint NOT NULL DEFAULT 70 CHECK (target_low BETWEEN 50 AND 130),
  ADD COLUMN target_high smallint NOT NULL DEFAULT 180 CHECK (target_high BETWEEN 100 AND 300),
  -- Up to four planned checks: [{"time": "07:00", "context": "fasting"}, ...]
  ADD COLUMN plan jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(plan) = 'array' AND jsonb_array_length(plan) <= 4),
  ADD CONSTRAINT users_target_order CHECK (target_low < target_high);
