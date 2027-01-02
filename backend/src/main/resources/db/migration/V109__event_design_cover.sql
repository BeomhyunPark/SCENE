-- AI 디자인 책자 뒤표지 (DEC-190 §15, #1541). The booklet's cover lying open, 1.42 : 1: the poster's picture
-- on the right and its continuation on the left, which is the back. Adds a column only; older server
-- code ignores it. A draft without one (made before this, or whose cover the model did not paint)
-- has the poster's picture mirrored on its back.
ALTER TABLE event_design_drafts
  ADD COLUMN cover bytea;
