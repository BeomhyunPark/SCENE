-- 이용약관 동의 (#1398). An organization's representative agrees to the terms, which include
-- entrusting participant data to SCENE and SCENE passing it on to the providers in the privacy
-- policy (개인정보 보호법 제26조제6항). One row per agreement, never updated or deleted: a later
-- version adds a row. Like audit_logs it has no foreign keys and stays when the organization or the
-- account is deleted, as the record of who agreed to what and when. It holds no name or contact.
CREATE TABLE terms_agreements (
  id uuid PRIMARY KEY,
  space_id uuid NOT NULL,
  user_id uuid NOT NULL,
  version varchar(20) NOT NULL,
  agreed_at timestamptz NOT NULL,
  CONSTRAINT terms_agreements_once UNIQUE (space_id, version)
);
