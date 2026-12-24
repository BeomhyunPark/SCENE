-- Start notice an operator writes on the form (#1374). Plain text shown on the apply page under the
-- event's name, before the first question (fee, deadline, what to bring). Null means no notice, which
-- is every existing form. Same rules as completion_notice (V18). Additive only.

ALTER TABLE forms ADD COLUMN start_notice text;

ALTER TABLE forms
  ADD CONSTRAINT forms_start_notice_length
  CHECK (start_notice IS NULL OR char_length(start_notice) BETWEEN 1 AND 1000);
