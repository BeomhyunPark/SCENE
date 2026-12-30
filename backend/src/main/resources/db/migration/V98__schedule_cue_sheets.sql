-- 집회 큐시트 (DEC-177): the running order inside one schedule item. Adds a table only; older server
-- code ignores it.

-- One row per item, written on the first save. cues is the whole list in order:
-- [{"cueId","title","person","minutes","note"}]. No clock is stored for a cue: the item's own start
-- plus the lengths before it gives each one. started holds the real start of the cues that ran,
-- {"<cueId>": "<instant>"}, kept apart from the plan so an edit while it runs changes neither.
-- version counts saves of cues only. The row goes with its item.
CREATE TABLE schedule_cue_sheets (
  item_id uuid PRIMARY KEY REFERENCES schedule_items (id) ON DELETE CASCADE,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  cues jsonb NOT NULL CHECK (jsonb_typeof(cues) = 'array'),
  started jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(started) = 'object'),
  version integer NOT NULL CHECK (version >= 1),
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL,
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);

CREATE INDEX schedule_cue_sheets_event ON schedule_cue_sheets (space_id, event_id);
