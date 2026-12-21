-- #1324: an event on days apart (1월 9·10일과 17일). Such an event stores every event date here, in
-- order, the first equal to start_date and the last to end_date; day n of the schedule, the form
-- setup and 날마다 도착·귀가 is the nth date. An event on every day of its period keeps NULL, which is
-- every existing event: start_date and end_date alone, as before (수련회 included). Additive only.
ALTER TABLE events
  ADD COLUMN event_dates date[],
  ADD CONSTRAINT events_event_dates CHECK (
    event_dates IS NULL OR (
      cardinality(event_dates) >= 2
      AND start_date IS NOT NULL AND end_date IS NOT NULL
      AND event_dates[1] = start_date
      AND event_dates[cardinality(event_dates)] = end_date));
