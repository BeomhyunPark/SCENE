-- Departure check (#964, DEC-113): the second check point after the arrival check-in (roadmap §3
-- structure 7). Same shape as checkins/checkin_logs (V12): one current row per participant and an
-- append-only history. Cancelling changes the current row and adds a history row; recording again
-- reuses the same row. Kept in its own tables so every arrival read (counts, groups, meal counts,
-- table states) stays as it is. Names and phone numbers are not copied here.

CREATE TABLE departures (
  id uuid PRIMARY KEY,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  status varchar(16) NOT NULL CHECK (status IN ('DEPARTED', 'CANCELLED')),
  method varchar(16) NOT NULL CHECK (method IN ('QR', 'MANUAL')),
  departed_at timestamptz NOT NULL,
  departed_by uuid NOT NULL REFERENCES users (id),
  cancelled_at timestamptz,
  cancelled_by uuid REFERENCES users (id),
  cancel_reason varchar(200),
  CONSTRAINT departures_event_space UNIQUE (space_id, event_id, id),
  CONSTRAINT departures_one_per_participant UNIQUE (space_id, event_id, participant_id),
  CONSTRAINT departures_cancel_shape CHECK (
    (status = 'DEPARTED'
      AND cancelled_at IS NULL AND cancelled_by IS NULL AND cancel_reason IS NULL)
    OR (status = 'CANCELLED' AND cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL)),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id),
  FOREIGN KEY (space_id, event_id, participant_id)
    REFERENCES participants (space_id, event_id, id)
);

-- method is null on CANCELLED, reason on DEPARTED. The Idempotency-Key is unique inside the event.
CREATE TABLE departure_logs (
  id uuid PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  departure_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  action varchar(16) NOT NULL CHECK (action IN ('DEPARTED', 'CANCELLED')),
  method varchar(16) CHECK (method IN ('QR', 'MANUAL')),
  actor_user_id uuid NOT NULL REFERENCES users (id),
  reason varchar(200),
  idempotency_key varchar(100) NOT NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT departure_logs_shape CHECK (
    (action = 'DEPARTED' AND method IS NOT NULL AND reason IS NULL)
    OR (action = 'CANCELLED' AND method IS NULL)),
  CONSTRAINT departure_logs_idempotency UNIQUE (space_id, event_id, idempotency_key),
  FOREIGN KEY (space_id, event_id, departure_id) REFERENCES departures (space_id, event_id, id),
  FOREIGN KEY (space_id, event_id, participant_id)
    REFERENCES participants (space_id, event_id, id)
);

CREATE INDEX departure_logs_participant
  ON departure_logs (space_id, event_id, participant_id, seq);
