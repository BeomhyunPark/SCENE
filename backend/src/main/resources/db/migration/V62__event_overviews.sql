-- #1208: what an event is for, who it is for and roughly what it may spend, in the operator's own
-- words. All three may be empty; an event without a row has no overview. The AI preparation plan
-- (DEC-100) reads it. Additive only: no existing table changes.
CREATE TABLE event_overviews (
  event_id uuid PRIMARY KEY,
  space_id uuid NOT NULL,
  purpose varchar(200),
  audience varchar(100),
  budget_won bigint CHECK (budget_won >= 0 AND budget_won <= 10000000000),
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL,
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);
