-- AI 디자인 현수막 그림 (DEC-190 §13, #1541). A banner is 5.5 times as wide as it is high, so it gets a
-- picture of its own that runs its whole width. Adds a column only; older server code ignores it. A
-- draft made before this keeps its old banner, painted from the landscape.
ALTER TABLE event_design_drafts ADD COLUMN banner bytea;
