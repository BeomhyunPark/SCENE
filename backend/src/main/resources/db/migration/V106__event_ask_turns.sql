-- DEC-193 (#1524): AI에게 묻기. What one operator asked about one event and what the app answered, so
-- the conversation is still there after the app is closed, after signing in again and on another
-- device. Only its operator reads it. Additive only.
--
-- text: the ask as written. answer: what the screen shows. read_as: how the ask was read, for the next
-- ask of the same conversation ("그중에 2조는?"). outcome: what the screen did with it (고친 결과, 시트에
-- 넣은 것). read_areas: what the answer was made of, and team_id the asker's team then; one who may no longer read
-- these does not see the answer again. participant_ids: who is in it, so deleting a participant deletes the turn.
CREATE TABLE event_ask_turns (
  id uuid PRIMARY KEY,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users (id),
  text varchar(500) NOT NULL CHECK (btrim(text) <> ''),
  answer jsonb NOT NULL,
  read_as varchar(500),
  outcome jsonb,
  read_areas varchar(200) NOT NULL DEFAULT '',
  team_id uuid,
  participant_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL,
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);

CREATE INDEX event_ask_turns_by_user ON event_ask_turns (event_id, user_id, seq DESC);
CREATE INDEX event_ask_turns_by_account ON event_ask_turns (user_id);
CREATE INDEX event_ask_turns_by_participant ON event_ask_turns USING gin (participant_ids);
