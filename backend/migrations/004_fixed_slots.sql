-- A day has four fixed slots, and each holds at most one reading. Until now a reading had one of five free
-- categories ("context") and a place number from 1 to 4, so every existing day fits without losing a reading.

-- 1 = morning, 2 = after breakfast, 3 = after lunch, 4 = after dinner.
CREATE FUNCTION pg_temp.slot_name(place int) RETURNS text LANGUAGE sql IMMUTABLE AS
$$ SELECT (ARRAY['morning', 'after_breakfast', 'after_lunch', 'after_dinner'])[place] $$;

-- Where a reading belongs when nothing else is in the way. "Before lunch" is the end of "after breakfast".
CREATE FUNCTION pg_temp.preferred_slot(context text, at time) RETURNS int LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN context = 'fasting' THEN 1
    WHEN context = 'bedtime' THEN 4
    WHEN context = 'after_meal' THEN CASE WHEN at < '11:30' THEN 2 WHEN at < '17:30' THEN 3 ELSE 4 END
    ELSE CASE WHEN at < '09:00' THEN 1 WHEN at < '14:00' THEN 2 WHEN at < '20:00' THEN 3 ELSE 4 END
  END
$$;

-- Gives up to four items, in time order, different slots in the same order, as close as possible to what they prefer.
CREATE FUNCTION pg_temp.assign_slots(preferred int[]) RETURNS int[] LANGUAGE sql IMMUTABLE AS $$
  SELECT slots
    FROM (VALUES ('{1}'::int[]), ('{2}'), ('{3}'), ('{4}'),
                 ('{1,2}'), ('{1,3}'), ('{1,4}'), ('{2,3}'), ('{2,4}'), ('{3,4}'),
                 ('{1,2,3}'), ('{1,2,4}'), ('{1,3,4}'), ('{2,3,4}'), ('{1,2,3,4}')) AS choices (slots)
   WHERE cardinality(slots) = cardinality(preferred)
   ORDER BY (SELECT sum(abs(want - slots[place])) FROM unnest(preferred) WITH ORDINALITY AS item (want, place)), slots
   LIMIT 1
$$;

-- What the patient chose originally, so that the conversion can be checked or undone. The app does not read it.
CREATE TABLE reading_old_contexts AS SELECT id AS reading_id, context FROM readings;
ALTER TABLE reading_old_contexts
  ADD PRIMARY KEY (reading_id),
  ADD FOREIGN KEY (reading_id) REFERENCES readings (id) ON DELETE CASCADE;

ALTER TABLE readings RENAME COLUMN slot TO place;
ALTER TABLE readings ADD COLUMN slot text;
UPDATE readings
   SET slot = pg_temp.slot_name(days.slots[array_position(days.ids, readings.id)])
  FROM (SELECT array_agg(id ORDER BY reading_time, place) AS ids,
               pg_temp.assign_slots(array_agg(pg_temp.preferred_slot(context, reading_time) ORDER BY reading_time, place)) AS slots
          FROM readings GROUP BY user_id, reading_date) AS days
 WHERE readings.id = ANY (days.ids);

ALTER TABLE readings
  DROP COLUMN place, -- and with it the old unique constraint
  DROP COLUMN context,
  ALTER COLUMN slot SET NOT NULL,
  ADD CHECK (slot IN ('morning', 'after_breakfast', 'after_lunch', 'after_dinner')),
  -- One reading per slot and day. With four slots this also limits a day to four readings, even if requests race.
  -- Its index serves every query by user and date range.
  ADD CONSTRAINT readings_one_per_slot UNIQUE (user_id, reading_date, slot),
  DROP CONSTRAINT readings_value_mgdl_check,
  -- NOT VALID: applies to new and changed readings, and leaves older ones from 20 to 39 as they were recorded.
  ADD CONSTRAINT readings_value_range CHECK (value_mgdl BETWEEN 40 AND 600) NOT VALID;

-- The daily plan has the same slots: [{"time": "07:00", "slot": "morning"}, ...]
UPDATE users
   SET plan = (
     SELECT jsonb_agg(jsonb_build_object('time', times[place], 'slot', pg_temp.slot_name(slots[place])) ORDER BY place)
       FROM (SELECT array_agg(item ->> 'time' ORDER BY item ->> 'time') AS times,
                    pg_temp.assign_slots(array_agg(pg_temp.preferred_slot(item ->> 'context', (item ->> 'time')::time) ORDER BY item ->> 'time')) AS slots
               FROM jsonb_array_elements(plan) AS item) AS checks,
            generate_series(1, jsonb_array_length(plan)) AS place)
 WHERE jsonb_array_length(plan) > 0;

DROP FUNCTION pg_temp.slot_name, pg_temp.preferred_slot, pg_temp.assign_slots;
