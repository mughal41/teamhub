-- Development runtime application role: non-owner, no SUPERUSER, no BYPASSRLS.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'teamhub_app') THEN
        CREATE ROLE teamhub_app
            LOGIN
            NOSUPERUSER
            NOCREATEDB
            NOCREATEROLE
            NOINHERIT
            NOREPLICATION
            NOBYPASSRLS
            PASSWORD 'teamhub_app_dev';
    END IF;
END
$$;

GRANT CONNECT ON DATABASE teamhub TO teamhub_app;
GRANT USAGE ON SCHEMA public TO teamhub_app;

ALTER DEFAULT PRIVILEGES FOR ROLE teamhub_owner IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO teamhub_app;

ALTER DEFAULT PRIVILEGES FOR ROLE teamhub_owner IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO teamhub_app;
