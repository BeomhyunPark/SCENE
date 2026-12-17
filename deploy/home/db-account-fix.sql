-- Account for fixing data by hand during an event (docs/devops/db-watch.md §4).
-- Not a Flyway migration: the schema does not change. Run through db-accounts.sh, which sets :pw.
-- Safe to run again: it resets the password and grants on tables added since.
--
-- scene_fix may read and change rows. It may not: drop, create or alter tables (not the owner,
-- no CREATE), touch Flyway's history, or read the operator login sessions (spring_session*).
-- A transaction left open over 5 minutes is rolled back, so a forgotten COMMIT never holds locks
-- that stop the app.

SET client_min_messages = warning;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'scene_fix') THEN
    CREATE ROLE scene_fix LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
  END IF;
END
$$;

ALTER ROLE scene_fix WITH LOGIN INHERIT PASSWORD :'pw' CONNECTION LIMIT 2;
ALTER ROLE scene_fix SET statement_timeout = '30s';
-- Wait at most 5 seconds for a row the app is using, then fail instead of queueing the app behind.
ALTER ROLE scene_fix SET lock_timeout = '5s';
ALTER ROLE scene_fix SET idle_in_transaction_session_timeout = '5min';
ALTER ROLE scene_fix SET timezone = 'Asia/Seoul';

GRANT CONNECT ON DATABASE scene TO scene_fix;
GRANT USAGE ON SCHEMA public TO scene_fix;
REVOKE CREATE ON SCHEMA public FROM scene_fix;

DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename NOT IN ('spring_session', 'spring_session_attributes', 'flyway_schema_history')
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO scene_fix', t.tablename);
  END LOOP;
END
$$;
REVOKE ALL ON public.spring_session, public.spring_session_attributes FROM scene_fix;
DO $$
BEGIN
  IF to_regclass('public.flyway_schema_history') IS NOT NULL THEN
    REVOKE ALL ON public.flyway_schema_history FROM scene_fix;
    GRANT SELECT ON public.flyway_schema_history TO scene_fix;
  END IF;
END
$$;
-- Identity columns (seq) need the sequence for INSERT.
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO scene_fix;

ALTER DEFAULT PRIVILEGES FOR ROLE scene IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO scene_fix;
ALTER DEFAULT PRIVILEGES FOR ROLE scene IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO scene_fix;
