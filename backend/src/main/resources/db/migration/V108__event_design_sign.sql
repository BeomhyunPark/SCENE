-- AI 디자인 안내 표지 테두리 (DEC-190 §14, #1541). A sign keeps its middle for the room or the vehicle, so
-- it gets a scene and a picture of its own whose things stand along the four edges. Adds columns only;
-- older server code ignores them. A draft made before this has no sign scene: when it goes on, the
-- things of its wide scene are gathered at the edges instead. One that already has its wide letters
-- keeps its old signs.
ALTER TABLE event_design_drafts
  ADD COLUMN sign_prompt text,
  ADD COLUMN sign bytea;
