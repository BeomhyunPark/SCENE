-- AI 디자인 현수막 그림 (DEC-190 §13, #1541). A banner is 5.5 times as wide as it is high, so it gets a
-- scene and a picture of its own that run its whole width. Adds columns only; older server code ignores
-- them. A draft made before this has no banner scene: when it goes on, its wide scene is spread out
-- instead. One that already has its wide letters keeps its old banner, painted from the landscape.
ALTER TABLE event_design_drafts
  ADD COLUMN banner_prompt text,
  ADD COLUMN banner bytea;
