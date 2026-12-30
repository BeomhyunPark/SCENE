-- AI 디자인 시안 (DEC-190, #1528). Each row is one design made anew for the event: the scene Claude
-- wrote, the two pictures GPT Image painted for it (portrait first, landscape once the operator goes on
-- with the draft) and where the app lays its own words on them. Adds a table only; older server code
-- ignores it.
--
-- The rows are drafts: what an operator puts to use is saved where each piece already lives (the poster,
-- the name tag, the hall screen), so deleting a row changes nothing already in use. The pictures are in
-- the database so the daily encrypted backup and the event's deletion carry them; the server keeps the
-- newest few of an event. No participant data is stored here.
CREATE TABLE event_design_drafts (
  id uuid PRIMARY KEY,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  -- What the operator typed: how it should feel, and the verse the poster carries.
  wish text,
  verse text,
  title text NOT NULL,
  -- The scenes for the picture model, in English, without the event's name, days or place.
  prompt text NOT NULL,
  wide_prompt text NOT NULL,
  -- 고치기: the draft this one was changed from, whether its picture is painted over, and what to change
  -- in the letters. The other draft may be gone by now, so there is no key to it.
  from_draft uuid,
  repaint boolean NOT NULL DEFAULT false,
  note text,
  portrait bytea,
  landscape bytea,
  letters jsonb,
  wide_letters jsonb,
  -- How often the letters were laid again because the screen found something wrong with them.
  tries integer NOT NULL DEFAULT 0,
  -- A model is at work on the draft since then; the next step waits for it.
  working_since timestamptz,
  chosen_at timestamptz,
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL,
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);

CREATE INDEX event_design_drafts_event_idx ON event_design_drafts (space_id, event_id, created_at DESC);
