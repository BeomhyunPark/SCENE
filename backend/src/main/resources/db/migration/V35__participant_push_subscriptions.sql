-- D7 (#582, DEC-096): web push subscriptions of participants, one row per browser (a participant may
-- have several phones). Additive only.
-- A row belongs to the participant session that saved it: logout and a six-digit reset delete the
-- session, and the subscription goes with it. The same browser signing in as someone else moves
-- the row (endpoint is unique). Rows the push service reports gone (404, 410) are deleted.
CREATE TABLE participant_push_subscriptions (
  id uuid PRIMARY KEY,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  session_id uuid NOT NULL,
  endpoint varchar(1024) NOT NULL,
  p256dh varchar(128) NOT NULL,
  auth varchar(64) NOT NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT participant_push_subscriptions_endpoint UNIQUE (endpoint),
  FOREIGN KEY (space_id, event_id, session_id)
    REFERENCES participant_sessions (space_id, event_id, id) ON DELETE CASCADE,
  FOREIGN KEY (space_id, event_id, participant_id)
    REFERENCES participants (space_id, event_id, id)
);

CREATE INDEX participant_push_subscriptions_participant
  ON participant_push_subscriptions (space_id, event_id, participant_id);
