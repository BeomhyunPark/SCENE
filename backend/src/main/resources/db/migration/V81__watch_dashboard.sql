-- 조직 현황 as a dashboard (#1392, DEC-152). Additive only.

-- When an event and its form were made. Nothing kept these, so rows that exist now stay NULL.
ALTER TABLE events ADD COLUMN created_at timestamptz;
ALTER TABLE events ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE forms ADD COLUMN created_at timestamptz;
ALTER TABLE forms ALTER COLUMN created_at SET DEFAULT now();
-- When "신청 받기" was first turned on.
ALTER TABLE forms ADD COLUMN first_opened_at timestamptz;

-- Failures the server answered with a 5xx, one row per organization, event and place in the code, so
-- a repeating failure counts up instead of filling the table. It holds where it broke, never what was
-- sent: route is the pattern ("/events/{eventId}/groups"), error a class or code name, place a
-- "Class.method:line". No exception message, address, name or answer. No foreign keys: a row is
-- written after the request failed and must not hold up deleting an event or an organization.
CREATE TABLE app_errors (
  id uuid PRIMARY KEY,
  space_id uuid,
  event_id uuid,
  method varchar(8) NOT NULL,
  route varchar(200) NOT NULL,
  error varchar(100) NOT NULL,
  place varchar(200) NOT NULL,
  times integer NOT NULL DEFAULT 1 CHECK (times >= 1),
  first_at timestamptz NOT NULL,
  last_at timestamptz NOT NULL,
  CONSTRAINT app_errors_one UNIQUE NULLS NOT DISTINCT
    (space_id, event_id, method, route, error, place)
);
CREATE INDEX app_errors_last ON app_errors (last_at);
