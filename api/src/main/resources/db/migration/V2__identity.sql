-- Identity: users, workspaces (the tenant) and who belongs to which, plus the database-side tenant isolation.
--
-- Two roles: this migration runs as the schema owner (Flyway); the API connects as plannu_app, which owns nothing and
-- has NOBYPASSRLS, so the policies below apply to it. The owner role is created by the Postgres image (local) or by
-- the operator (production); plannu_app is created by infra/postgres/init/02-app-role.sh (or the equivalent in prod).

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'plannu_app') THEN
        RAISE EXCEPTION 'role plannu_app does not exist: create it before migrating (see infra/postgres/init/02-app-role.sh)';
    END IF;
END
$$;

-- Access for the app role: everything that exists now and every table the owner creates from now on.
GRANT USAGE ON SCHEMA public TO plannu_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO plannu_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO plannu_app;
REVOKE ALL ON flyway_schema_history FROM plannu_app;

-- The workspace the current transaction works for. The API sets it with set_config('app.workspace_id', id, true)
-- (transaction-local) when each transaction begins. Absent or empty means "no workspace": every policy then matches nothing.
CREATE FUNCTION app_current_workspace() RETURNS uuid
    LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('app.workspace_id', true), '')::uuid $$;

CREATE TABLE workspaces (
    id         UUID                     NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
    name       TEXT                     NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE TABLE users (
    id                    UUID                     NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
    keycloak_subject      TEXT                     NOT NULL UNIQUE,
    email                 TEXT                     NOT NULL,
    name                  TEXT                     NOT NULL,
    personal_workspace_id UUID                     NOT NULL,
    created_at            TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    -- Deferred: a user and their workspace are inserted in the same transaction, in either order.
    CONSTRAINT users_personal_workspace_fk FOREIGN KEY (personal_workspace_id) REFERENCES workspaces (id)
        DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE workspace_members (
    workspace_id UUID NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    user_id      UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    role         TEXT NOT NULL CHECK (role IN ('OWNER', 'MEMBER')),
    PRIMARY KEY (workspace_id, user_id)
);

CREATE INDEX workspace_members_by_user_idx ON workspace_members (user_id);

-- users is global (a person, not a tenant's data): the app role cannot touch it directly, only through the
-- SECURITY DEFINER function below. That keeps one tenant's request from ever listing other people's e-mails.
REVOKE ALL ON users FROM plannu_app;

-- Row Level Security. FORCE makes the policies apply to the table owner too, not only to plannu_app.
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspaces FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON workspaces
    USING (id = app_current_workspace())
    WITH CHECK (id = app_current_workspace());

ALTER TABLE workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_members FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON workspace_members
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());

-- Just-in-time provisioning, safe under concurrent first requests.
-- Why a SECURITY DEFINER function: there is no workspace to filter by before the user exists, so the app role cannot
-- (and must not be able to) read or write users freely. The function runs as the owner, does only this one job, and
-- returns only the caller's own row. Inside it, the new workspace id is set as the current workspace so that the
-- FORCEd policies are satisfied even when the owner is not a superuser; the previous value is restored afterwards.
-- Concurrency: the unique key on keycloak_subject makes the second INSERT wait for the first transaction; after it
-- commits, ON CONFLICT DO NOTHING inserts nothing and the final SELECT returns the row the winner created.
CREATE FUNCTION identity_provision_user(p_subject TEXT, p_email TEXT, p_name TEXT)
    RETURNS TABLE (user_id UUID, email TEXT, name TEXT, personal_workspace_id UUID)
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
    v_user     UUID := gen_random_uuid();
    v_workspace UUID := gen_random_uuid();
    v_inserted UUID;
    v_previous TEXT;
BEGIN
    INSERT INTO users (id, keycloak_subject, email, name, personal_workspace_id)
    VALUES (v_user, p_subject, p_email, p_name, v_workspace)
    ON CONFLICT (keycloak_subject) DO NOTHING
    RETURNING id INTO v_inserted;

    IF v_inserted IS NOT NULL THEN
        v_previous := current_setting('app.workspace_id', true);
        PERFORM set_config('app.workspace_id', v_workspace::text, true);
        INSERT INTO workspaces (id, name) VALUES (v_workspace, 'Pessoal');
        INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (v_workspace, v_user, 'OWNER');
        PERFORM set_config('app.workspace_id', coalesce(v_previous, ''), true);
    END IF;

    RETURN QUERY
        SELECT u.id, u.email, u.name, u.personal_workspace_id FROM users u WHERE u.keycloak_subject = p_subject;
END
$$;

REVOKE ALL ON FUNCTION identity_provision_user(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION identity_provision_user(TEXT, TEXT, TEXT) TO plannu_app;
