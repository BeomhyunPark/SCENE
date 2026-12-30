-- 선택 특강 (DEC-189): what participants pick from inside one schedule item, each with its own seats.
-- Adds two tables only; older server code ignores them.

-- One row per item, written on the first save. choices is the whole list in order:
-- [{"choiceId","title","speaker","place","capacity"}]. The day and time are the item's alone. This
-- row is the lock for the last seat: everyone who picks takes it before counting. version counts
-- saves of choices only, so opening and picking never clash with an edit. Goes with its item.
CREATE TABLE schedule_choices (
  item_id uuid PRIMARY KEY REFERENCES schedule_items (id) ON DELETE CASCADE,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  open boolean NOT NULL DEFAULT false,
  choices jsonb NOT NULL CHECK (jsonb_typeof(choices) = 'array'),
  version integer NOT NULL CHECK (version >= 1),
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL,
  UNIQUE (space_id, event_id, item_id),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);

-- What each participant picked, one per item. choice_id is an entry of the row above.
CREATE TABLE schedule_choice_picks (
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  item_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  choice_id uuid NOT NULL,
  picked_at timestamptz NOT NULL,
  PRIMARY KEY (item_id, participant_id),
  FOREIGN KEY (space_id, event_id, item_id)
    REFERENCES schedule_choices (space_id, event_id, item_id) ON DELETE CASCADE,
  FOREIGN KEY (space_id, event_id, participant_id)
    REFERENCES participants (space_id, event_id, id)
);

CREATE INDEX schedule_choice_picks_person
  ON schedule_choice_picks (space_id, event_id, participant_id);
