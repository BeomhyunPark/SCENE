-- DEC-158 (#1425): 정원과 대기. Additive only: an event with no event_capacities row takes everyone
-- as before, and no existing application changes status.

-- WAITING is an application that holds no seat yet. It is the current row of its person like
-- SUBMITTED (edits, withdraw, sign-in), but every count, board, check-in and fee that reads
-- SUBMITTED leaves it out without a change.
ALTER TABLE applications DROP CONSTRAINT applications_status_check;
ALTER TABLE applications ADD CONSTRAINT applications_status_check
  CHECK (status IN ('SUBMITTED', 'SUPERSEDED', 'WITHDRAWN', 'WAITING'));

-- One current row per person, seated or waiting.
CREATE UNIQUE INDEX applications_one_current_per_participant
  ON applications (space_id, event_id, participant_id) WHERE status IN ('SUBMITTED', 'WAITING');

-- The event's seats and how they are given. FIRST_COME seats people in order and waits the rest;
-- LOTTERY waits everyone until an operator draws once; MANUAL waits everyone until an operator
-- confirms them. drawn_at and drawn_by are set together, by the draw only.
CREATE TABLE event_capacities (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  seats integer NOT NULL CHECK (seats BETWEEN 1 AND 100000),
  method varchar(16) NOT NULL CHECK (method IN ('FIRST_COME', 'LOTTERY', 'MANUAL')),
  drawn_at timestamptz,
  drawn_by uuid REFERENCES users (id),
  version integer NOT NULL CHECK (version >= 1),
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (space_id, event_id),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id),
  CONSTRAINT event_capacities_drawn CHECK ((drawn_at IS NULL) = (drawn_by IS NULL))
);

-- The waiting order: smaller first. Set when a person starts waiting (FIRST_COME, MANUAL, or after a
-- draw) and by the draw; NULL while a lottery has not been drawn, and once seated.
ALTER TABLE participants ADD COLUMN wait_rank bigint;
