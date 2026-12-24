-- 운영자 패스키 (#1406). 개인정보의 안전성 확보조치 기준 제6조 ②: an operator who reaches participants'
-- data over the internet confirms with a passkey (지문·얼굴·PIN on their own device) after Google.
-- Only the public key is kept; the fingerprint, face or PIN never leaves the device.
CREATE TABLE operator_passkeys (
  credential_id bytea PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  public_key_cose bytea NOT NULL,
  signature_count bigint NOT NULL DEFAULT 0,
  -- What the browser said the device is, cut to 60 characters. Shown so the operator can tell them apart.
  label varchar(60),
  created_at timestamptz NOT NULL,
  last_used_at timestamptz
);
CREATE INDEX operator_passkeys_user ON operator_passkeys (user_id);
