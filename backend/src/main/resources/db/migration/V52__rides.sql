-- DEC-118 (#961): vehicles, the per-person vehicle assignment, its history and publications, and
-- the participants' rides refresh value. Additive only. Separate from groups and rooms (data-model
-- "no generic assignments table"). leg is the direction: January uses OUTBOUND ("갈 때") only;
-- RETURN ("올 때") is the same column later.

CREATE TABLE ride_boards (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  version bigint NOT NULL CHECK (version >= 0),
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (space_id, event_id),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);

-- departure_day is the event day from 1 and departure_time a local time in the event zone, like
-- schedule_items. driver_note is for operators only.
CREATE TABLE rides (
  id uuid PRIMARY KEY,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  leg varchar(8) NOT NULL DEFAULT 'OUTBOUND' CHECK (leg IN ('OUTBOUND', 'RETURN')),
  name varchar(50) NOT NULL,
  meeting_point varchar(100),
  departure_day smallint CHECK (departure_day IS NULL OR departure_day BETWEEN 1 AND 366),
  departure_time time,
  capacity smallint CHECK (capacity IS NULL OR capacity BETWEEN 1 AND 100),
  driver_note varchar(200),
  sort_order integer NOT NULL CHECK (sort_order >= 0),
  version integer NOT NULL CHECK (version >= 0),
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT rides_event_leg UNIQUE (space_id, event_id, id, leg),
  CONSTRAINT rides_name_per_leg UNIQUE (space_id, event_id, leg, name),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);

-- Assigned people only; no row is unassigned. One vehicle per person and direction.
CREATE TABLE ride_assignments (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  leg varchar(8) NOT NULL DEFAULT 'OUTBOUND' CHECK (leg IN ('OUTBOUND', 'RETURN')),
  ride_id uuid NOT NULL,
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (space_id, event_id, participant_id, leg),
  FOREIGN KEY (space_id, event_id, participant_id) REFERENCES participants (space_id, event_id, id),
  FOREIGN KEY (space_id, event_id, ride_id, leg) REFERENCES rides (space_id, event_id, id, leg)
);

CREATE INDEX ride_assignments_ride ON ride_assignments (space_id, event_id, ride_id);

-- Append-only history. Ride ids have no foreign key so a deleted vehicle keeps its history.
-- actor_user_id is null only for a withdraw the participant made themselves.
CREATE TABLE ride_assignment_logs (
  id uuid PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  leg varchar(8) NOT NULL DEFAULT 'OUTBOUND',
  from_ride_id uuid,
  to_ride_id uuid,
  cause varchar(16) NOT NULL CHECK (cause IN ('MOVE', 'RIDE_DELETED', 'WITHDRAWN')),
  actor_user_id uuid REFERENCES users (id),
  created_at timestamptz NOT NULL,
  CONSTRAINT ride_assignment_logs_actor CHECK (cause = 'WITHDRAWN' OR actor_user_id IS NOT NULL),
  FOREIGN KEY (space_id, event_id, participant_id) REFERENCES participants (space_id, event_id, id)
);

CREATE INDEX ride_assignment_logs_participant
  ON ride_assignment_logs (space_id, event_id, participant_id, seq);

-- Publication snapshot:
-- { rides: [ { rideId, leg, name, meetingPoint, departureDay, departureTime, capacity, sortOrder,
--   memberIds } ] }. No driver note.
CREATE TABLE ride_publications (
  id uuid PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  board_version bigint NOT NULL CHECK (board_version >= 0),
  snapshot jsonb NOT NULL,
  published_by uuid NOT NULL REFERENCES users (id),
  published_at timestamptz NOT NULL,
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);

CREATE INDEX ride_publications_latest ON ride_publications (space_id, event_id, seq DESC);

-- DEC-080 §4: participants reload the ride card when this moves.
ALTER TABLE participant_feed_versions ADD COLUMN rides bigint NOT NULL DEFAULT 0;
