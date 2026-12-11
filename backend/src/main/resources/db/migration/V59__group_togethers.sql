-- DEC-126 §11 (#1134, #1136): two participants that group auto assignment always puts in one group.
-- No secret: every operator with GROUP_WRITE sees and edits them. Only the pair is stored (no reason),
-- the smaller id first, once per two people. Kept apart from group_separations (DEC-125) on purpose.

CREATE TABLE group_togethers (
  id uuid PRIMARY KEY,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  participant_a uuid NOT NULL,
  participant_b uuid NOT NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT group_togethers_ordered CHECK (participant_a < participant_b),
  CONSTRAINT group_togethers_pair UNIQUE (space_id, event_id, participant_a, participant_b),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id),
  FOREIGN KEY (space_id, event_id, participant_a)
    REFERENCES participants (space_id, event_id, id) ON DELETE CASCADE,
  FOREIGN KEY (space_id, event_id, participant_b)
    REFERENCES participants (space_id, event_id, id) ON DELETE CASCADE
);

CREATE INDEX group_togethers_b ON group_togethers (space_id, event_id, participant_b);
