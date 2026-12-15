-- DEC-130 (#1226). A guardian applies for several people with one phone or one Kakao account. In an
-- event a person is now the phone with the name (and, for Kakao, the account with the name), so the
-- same phone or Kakao account can hold several participants with different names. One person still
-- cannot apply twice.
--
-- name_key is the folded name the code compares (ParticipantSecrets.nameKey): Unicode NFC, ASCII
-- whitespace removed, lower case. The code writes it on every insert and name change. Existing rows
-- get it here. Existing rows have unique phones and unique Kakao accounts per event, so the new,
-- wider constraints always hold for them. The column stays nullable so a rollback to the previous
-- code (which does not write it) still inserts; such rows are only held by the old phone rule then.
ALTER TABLE participants ADD COLUMN name_key varchar(200);

UPDATE participants
SET name_key = lower(regexp_replace(normalize(name, NFC), '[ \t\n\r\f\v]+', '', 'g'));

-- The phone rule (V19) becomes phone + name.
ALTER TABLE participants
  ADD CONSTRAINT participants_phone_name_key UNIQUE (space_id, event_id, phone_key, name_key);
ALTER TABLE participants DROP CONSTRAINT participants_phone_key;

-- Lookups by phone alone (sign-in, apply, operator add) keep an index.
CREATE INDEX participants_phone ON participants (space_id, event_id, phone_key);

-- The Kakao rule (V56) becomes Kakao account + name.
CREATE UNIQUE INDEX participants_kakao_user_name
  ON participants (space_id, event_id, kakao_user_id, name_key) WHERE kakao_user_id IS NOT NULL;
DROP INDEX participants_kakao_user;
CREATE INDEX participants_kakao_user
  ON participants (space_id, event_id, kakao_user_id) WHERE kakao_user_id IS NOT NULL;
