-- #712: a notification marked read because its notice was archived is not a real read. The
-- participant still sees it as read; the operator's "읽음 M/N" leaves it out until the
-- participant actually opens it.
ALTER TABLE notifications ADD COLUMN read_on_archive boolean NOT NULL DEFAULT false;
