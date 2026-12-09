-- #833. Optional wall-clock times on the task dates, in the event zone (Asia/Seoul), like the
-- dates. A time needs its date. Minutes are on a 10-minute step. A missing time is all day.
-- On one day with both times, the start must not be after the due.
ALTER TABLE tasks
  ADD COLUMN start_time time(0),
  ADD COLUMN due_time time(0),
  ADD CONSTRAINT tasks_start_time_date CHECK (start_time IS NULL OR start_date IS NOT NULL),
  ADD CONSTRAINT tasks_due_time_date CHECK (due_time IS NULL OR due_date IS NOT NULL),
  ADD CONSTRAINT tasks_time_step CHECK (
    (start_time IS NULL OR (extract(minute FROM start_time)::int % 10 = 0
      AND extract(second FROM start_time) = 0))
    AND (due_time IS NULL OR (extract(minute FROM due_time)::int % 10 = 0
      AND extract(second FROM due_time) = 0))),
  ADD CONSTRAINT tasks_time_range CHECK (
    start_time IS NULL OR due_time IS NULL OR start_date < due_date OR start_time <= due_time);
