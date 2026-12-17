-- Parameterised role provisioning template for V1-DocStor environments.
-- Run as PostgreSQL superuser / cloud project admin during environment bootstrap.
-- Replace placeholder passwords in a secure external vault; NEVER commit credentials.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_migrator') THEN
    CREATE ROLE v1_docstor_migrator
      LOGIN
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      PASSWORD 'REPLACE_WITH_MIGRATOR_SECRET';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_app') THEN
    CREATE ROLE v1_docstor_app
      LOGIN
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOBYPASSRLS
      PASSWORD 'REPLACE_WITH_RUNTIME_SECRET';
  END IF;
END
$$;

GRANT CREATE ON DATABASE v1_docstor_dev TO v1_docstor_migrator;
GRANT CONNECT ON DATABASE v1_docstor_dev TO v1_docstor_app;
