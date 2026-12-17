-- Read-only account for watching the production DB by hand (docs/devops/db-watch.md).
-- Not a Flyway migration: the schema does not change. Run through db-accounts.sh, which sets :pw.
-- Safe to run again: it resets the password and grants SELECT on tables added since.
--
-- What scene_ro can not do: write anything (no INSERT/UPDATE/DELETE/DDL grant), read the
-- operator login sessions (spring_session*), or read a participant's full phone number or PIN hash.

SET client_min_messages = warning;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'scene_ro') THEN
    CREATE ROLE scene_ro LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
  END IF;
END
$$;

ALTER ROLE scene_ro WITH LOGIN INHERIT PASSWORD :'pw' CONNECTION LIMIT 3;
-- Defaults for every session. Not the guard itself (the missing grants are), but a mistyped
-- UPDATE fails at once and a heavy query stops instead of slowing the app.
ALTER ROLE scene_ro SET default_transaction_read_only = on;
ALTER ROLE scene_ro SET statement_timeout = '30s';
ALTER ROLE scene_ro SET idle_in_transaction_session_timeout = '5min';
ALTER ROLE scene_ro SET timezone = 'Asia/Seoul';

GRANT CONNECT ON DATABASE scene TO scene_ro;
GRANT USAGE ON SCHEMA public TO scene_ro;
REVOKE CREATE ON SCHEMA public FROM scene_ro;
-- See every connection and running query in pg_stat_activity (queries 9 and 10).
GRANT pg_read_all_stats TO scene_ro;

-- Every table but the excluded ones, read only.
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename NOT IN ('spring_session', 'spring_session_attributes', 'participants')
  LOOP
    EXECUTE format('GRANT SELECT ON public.%I TO scene_ro', t.tablename);
  END LOOP;
END
$$;
REVOKE ALL ON public.spring_session, public.spring_session_attributes FROM scene_ro;

-- participants: every column but phone, phone_key and pin_hash (phone_last4 stays).
REVOKE ALL ON public.participants FROM scene_ro;
DO $$
DECLARE
  cols text;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO cols
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'participants'
    AND column_name NOT IN ('phone', 'phone_key', 'pin_hash');
  EXECUTE format('GRANT SELECT (%s) ON public.participants TO scene_ro', cols);
END
$$;

-- Tables the app adds later (Flyway runs as scene) are readable without running this again.
-- New participants columns are not: run db-accounts.sh ro again after such a migration.
ALTER DEFAULT PRIVILEGES FOR ROLE scene IN SCHEMA public GRANT SELECT ON TABLES TO scene_ro;
