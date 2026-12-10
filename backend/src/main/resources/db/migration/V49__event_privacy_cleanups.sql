-- 행사 후 참가자 개인정보 삭제 (DEC-113, #12 J12, #970). One row per run. Holds only who ran it,
-- when, how many rows went, and the anonymous numbers kept for the event (head counts, meals per
-- slot, groups, rooms). No name, phone, answer or participant id is stored here.
CREATE TABLE event_privacy_cleanups (
  id uuid PRIMARY KEY,
  space_id uuid NOT NULL,
  event_id uuid NOT NULL,
  executed_by uuid NOT NULL REFERENCES users (id),
  executed_at timestamptz NOT NULL,
  deleted jsonb NOT NULL,
  kept jsonb NOT NULL,
  CONSTRAINT event_privacy_cleanups_deleted_object CHECK (jsonb_typeof(deleted) = 'object'),
  CONSTRAINT event_privacy_cleanups_kept_object CHECK (jsonb_typeof(kept) = 'object'),
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);

CREATE INDEX event_privacy_cleanups_event
  ON event_privacy_cleanups (space_id, event_id, executed_at DESC);
