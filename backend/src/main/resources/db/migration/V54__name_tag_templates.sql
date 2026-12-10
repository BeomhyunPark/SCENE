-- One name-tag template per event (명찰 편집기 #990, DEC-119 Follow-up). The document is the
-- checked template JSON (api.md "명찰 템플릿"): card size, the two sides and their elements, with
-- uploaded background and logo images inline as data URLs. No participant data is stored here: the
-- names are filled in on the screen when it prints. Writes compare the version.
-- V54: the integration PR #996 used V49–V52 and #973 used V53.
CREATE TABLE name_tag_templates (
  event_id uuid PRIMARY KEY,
  space_id uuid NOT NULL,
  document jsonb NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL,
  FOREIGN KEY (event_id, space_id) REFERENCES events (id, space_id)
);
