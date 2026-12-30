-- DEC-176 (#1496): counting people before a bus leaves or a group moves. Additive only.
-- The 담당 of a vehicle: one of its riders, who may count everyone in it. The row goes with the
-- vehicle.
CREATE TABLE ride_leads (
  ride_id uuid PRIMARY KEY REFERENCES rides (id) ON DELETE CASCADE,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL,
  FOREIGN KEY (space_id, event_id, participant_id) REFERENCES participants (space_id, event_id, id)
);

CREATE INDEX ride_leads_participant ON ride_leads (space_id, event_id, participant_id);

-- One row while a person is checked as here in the count of a vehicle or a group. Counting again
-- deletes the rows; there is no history. target_id is a published ride or group id and has no
-- foreign key. Not an arrival record: checkins stays the only source of who arrived.
CREATE TABLE headcount_marks (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  target varchar(8) NOT NULL CHECK (target IN ('RIDE', 'GROUP')),
  target_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  marked_at timestamptz NOT NULL,
  PRIMARY KEY (space_id, event_id, target, target_id, participant_id),
  FOREIGN KEY (space_id, event_id, participant_id) REFERENCES participants (space_id, event_id, id)
);

CREATE INDEX headcount_marks_participant ON headcount_marks (space_id, event_id, participant_id);
