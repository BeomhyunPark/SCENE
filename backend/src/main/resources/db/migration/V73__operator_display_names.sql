-- Each operator may rename themselves per organization (members) and per event (event_users).
-- Shown name: event name, else organization name, else the Google name in users.
ALTER TABLE members ADD COLUMN display_name varchar(50);
ALTER TABLE event_users ADD COLUMN display_name varchar(50);

CREATE FUNCTION member_name(p_user uuid, p_event uuid) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    (SELECT eu.display_name FROM event_users eu WHERE eu.event_id = p_event AND eu.user_id = p_user),
    (SELECT m.display_name FROM members m JOIN events e ON e.space_id = m.space_id
      WHERE e.id = p_event AND m.user_id = p_user),
    (SELECT u.display_name FROM users u WHERE u.id = p_user))
$$;
