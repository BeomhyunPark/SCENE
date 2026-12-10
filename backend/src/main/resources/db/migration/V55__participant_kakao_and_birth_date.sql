-- DEC-120 (#822). Participants apply and sign in with Kakao; the exception path is name + phone +
-- birth date. Additive only, so the previous code still runs on this schema.

-- Kakao member number (ID token sub). One Kakao account is one participant in an event.
-- Birth date: bcrypt hash of YYYYMMDD, only for people who applied without Kakao.
ALTER TABLE participants
  ADD COLUMN kakao_user_id varchar(64),
  ADD COLUMN birth_date_hash varchar(100);

CREATE UNIQUE INDEX participants_kakao_user
  ON participants (space_id, event_id, kakao_user_id) WHERE kakao_user_id IS NOT NULL;

-- The six-digit number and the temporary-number session are gone. pin_hash and pin_temporary stay
-- as columns and are no longer written. No session stays restricted to "set a new number".
UPDATE participants SET pin_temporary = false WHERE pin_temporary;
