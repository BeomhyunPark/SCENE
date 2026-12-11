-- DEC-123 (#1102, #1104): two participants that group auto assignment keeps in different groups.
-- Only the pair is stored: no reason, note, kind or author. The smaller id is participant_a, so a
-- pair is stored once whichever way round it was added. A withdraw deletes the person's rows.

CREATE TABLE group_separations (
  id uuid PRIMARY KEY,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  participant_a uuid NOT NULL,
  participant_b uuid NOT NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT group_separations_ordered CHECK (participant_a < participant_b),
  CONSTRAINT group_separations_pair UNIQUE (space_id, event_id, participant_a, participant_b),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id),
  FOREIGN KEY (space_id, event_id, participant_a)
    REFERENCES participants (space_id, event_id, id) ON DELETE CASCADE,
  FOREIGN KEY (space_id, event_id, participant_b)
    REFERENCES participants (space_id, event_id, id) ON DELETE CASCADE
);

CREATE INDEX group_separations_b ON group_separations (space_id, event_id, participant_b);
