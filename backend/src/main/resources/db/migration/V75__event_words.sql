-- #1302: the words an event uses for the 또래 question, the 집회 slot and its 조 (조장·부조장·조원).
-- Additive only. NULL is the word every event used until now (또래, 집회, 조), so every existing
-- event, the 2월 수련회 included, reads exactly as before. The kind picked at create proposes the
-- first values on the screen; the server stores and follows them and never reads the type for them.
ALTER TABLE events
  ADD COLUMN cohort_word varchar(16) NULL,
  ADD COLUMN meeting_word varchar(16) NULL,
  ADD COLUMN group_word varchar(16) NULL;

ALTER TABLE events ADD CONSTRAINT events_cohort_word_check
  CHECK (cohort_word IS NULL OR cohort_word IN ('AGE', 'GRADE', 'AFFILIATION'));
ALTER TABLE events ADD CONSTRAINT events_meeting_word_check
  CHECK (meeting_word IS NULL OR meeting_word IN ('WORSHIP', 'SESSION', 'MEETING'));
ALTER TABLE events ADD CONSTRAINT events_group_word_check
  CHECK (group_word IS NULL OR group_word IN ('CLASS', 'TEAM'));
