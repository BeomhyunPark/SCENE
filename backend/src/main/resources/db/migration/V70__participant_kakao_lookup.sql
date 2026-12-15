-- #1240. "카카오로 들어가기" on the landing finds a Kakao account's events without the event's address,
-- so participants are looked up by the Kakao account alone. Index only; no data changes.
CREATE INDEX participants_kakao_account
  ON participants (kakao_user_id) WHERE kakao_user_id IS NOT NULL;
