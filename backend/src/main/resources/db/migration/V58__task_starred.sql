-- #1138: one importance mark per task (a star), not a priority scale. Toggled like the title: no
-- version change and no audit row. Event copy carries it over.
ALTER TABLE tasks
  ADD COLUMN starred boolean NOT NULL DEFAULT false;
