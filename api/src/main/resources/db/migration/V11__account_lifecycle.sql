-- The account lifecycle moves from the web's control database to the API: the person's name, the terms they accepted and the
-- deletion of the account (requested, waited out, then done by a job).
--
-- users is global and closed to the app role (see V2), so everything below is reached through SECURITY DEFINER functions that
-- take the id of the person asking, exactly like identity_provision_user. Each one runs as the owner with a fixed search_path,
-- and PUBLIC cannot execute it.

ALTER TABLE users
    -- The Termos de uso and Política de privacidade the person accepted: the version (chronological text, such as 2026-12-22)
    -- and when. Null for everyone who signed up before this migration: they accept once more, which is the point of the field.
    ADD COLUMN terms_version           TEXT,
    ADD COLUMN terms_accepted_at       TIMESTAMP WITH TIME ZONE,
    -- Deletion. The person asked at deletion_requested_at and the data goes at deletion_scheduled_for. While it is set the
    -- API refuses everything except reading the account, exporting and restoring.
    ADD COLUMN deletion_ref            UUID,
    ADD COLUMN deletion_requested_at   TIMESTAMP WITH TIME ZONE,
    ADD COLUMN deletion_scheduled_for  TIMESTAMP WITH TIME ZONE,
    -- Set by the job the first time it takes the account. From then on restoring is refused: the person's login may be gone.
    ADD COLUMN purge_started_at        TIMESTAMP WITH TIME ZONE,
    -- Both a lease (a job that took the account owns it until then, so a crashed one is resumed by the next run, on any
    -- instance) and the time of the next attempt after a failure or a planned wait.
    ADD COLUMN purge_retry_at          TIMESTAMP WITH TIME ZONE,
    ADD COLUMN purge_attempts          INTEGER NOT NULL DEFAULT 0,
    -- A short code (KEYCLOAK_UNAVAILABLE, ASAAS_UNAVAILABLE, FAILED), never a message that could carry personal data.
    ADD COLUMN purge_last_error        TEXT,
    -- The login was removed from Keycloak at this time; the database rows go only after the access tokens it issued expire.
    ADD COLUMN identity_removed_at     TIMESTAMP WITH TIME ZONE,
    ADD CONSTRAINT users_deletion_consistent CHECK (
        (deletion_scheduled_for IS NULL) = (deletion_requested_at IS NULL)
        AND (deletion_scheduled_for IS NULL) = (deletion_ref IS NULL)
        AND (purge_started_at IS NULL OR deletion_scheduled_for IS NOT NULL)
        AND (identity_removed_at IS NULL OR purge_started_at IS NOT NULL));

CREATE INDEX users_deletion_due_idx ON users (deletion_scheduled_for) WHERE deletion_scheduled_for IS NOT NULL;

-- One line per finished deletion, with nothing that says who it was: a random reference (the one the job logged while it
-- worked), the timestamps and counts. Kept to prove that deletions happen and when, and to watch the job.
CREATE TABLE account_deletion_audit (
    id                     UUID                     NOT NULL PRIMARY KEY,
    requested_at           TIMESTAMP WITH TIME ZONE NOT NULL,
    completed_at           TIMESTAMP WITH TIME ZONE NOT NULL,
    attempts               INTEGER                  NOT NULL,
    -- Workspaces that went away with the person, and shared ones that stayed with the members that remained.
    workspaces_erased      INTEGER                  NOT NULL,
    workspaces_handed_over INTEGER                  NOT NULL
);
REVOKE ALL ON account_deletion_audit FROM plannu_app;

-- What the law makes us keep about charges, with no name, e-mail or CPF and no link to the user (see docs/account-deletion.md
-- for what each column is for). One row per Asaas subscription the account ever had. The app can add a row and see which
-- subscriptions are there (ON CONFLICT needs that), never read the rest back: only the operator reads this table.
CREATE TABLE billing_retained_records (
    id                    UUID                     NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
    asaas_subscription_id TEXT                     NOT NULL UNIQUE,
    -- Where the payer's name and CPF are: Asaas, which keeps its own records. This is the only way back to them.
    asaas_customer_id     TEXT,
    plan                  TEXT,
    charge_cents          BIGINT,
    last_status           TEXT,
    period_end            DATE,
    erased_at             TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    -- The day after which the record may be deleted (five years after the account was deleted).
    retain_until          DATE                     NOT NULL
);
REVOKE ALL ON billing_retained_records FROM plannu_app;
GRANT INSERT ON billing_retained_records TO plannu_app;
GRANT SELECT (asaas_subscription_id) ON billing_retained_records TO plannu_app;

-- The functions below run as the owner, which FORCEd Row Level Security still binds. These policies (for the owner role only, the
-- way V7 did for the admin panel) let them see who shares a workspace, hand it over and delete what is left of it. plannu_app is
-- another role: none of this applies to a query of the API.
CREATE POLICY owner_read ON workspace_members FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY owner_write ON workspace_members FOR UPDATE TO CURRENT_USER USING (true) WITH CHECK (true);
CREATE POLICY owner_delete ON workspace_members FOR DELETE TO CURRENT_USER USING (true);
CREATE POLICY owner_read ON workspaces FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY owner_delete ON workspaces FOR DELETE TO CURRENT_USER USING (true);

-- ---- reading and changing the account ----

CREATE FUNCTION identity_account(p_user UUID)
    RETURNS TABLE (name TEXT, terms_version TEXT, terms_accepted_at TIMESTAMP WITH TIME ZONE,
                   deletion_requested_at TIMESTAMP WITH TIME ZONE, deletion_scheduled_for TIMESTAMP WITH TIME ZONE,
                   purge_started_at TIMESTAMP WITH TIME ZONE)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    SELECT u.name, u.terms_version, u.terms_accepted_at, u.deletion_requested_at, u.deletion_scheduled_for, u.purge_started_at
    FROM users u WHERE u.id = p_user
$$;

CREATE FUNCTION identity_rename(p_user UUID, p_name TEXT) RETURNS VOID
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$ UPDATE users SET name = p_name WHERE id = p_user $$;

-- Records the acceptance once: accepting the same version again keeps the first time. Answers true when this is the very first
-- acceptance of the person (the moment the account is "created": the welcome e-mail goes then, once).
CREATE FUNCTION identity_accept_terms(p_user UUID, p_version TEXT, p_at TIMESTAMP WITH TIME ZONE) RETURNS BOOLEAN
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_before TEXT;
BEGIN
    SELECT terms_version INTO v_before FROM users WHERE id = p_user FOR UPDATE;
    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;
    UPDATE users SET terms_version = p_version, terms_accepted_at = p_at
    WHERE id = p_user AND terms_version IS DISTINCT FROM p_version;
    RETURN v_before IS NULL;
END
$$;

-- Schedules the deletion. Asking again keeps the first date (the wait never moves). Answers the date in force.
CREATE FUNCTION identity_schedule_deletion(p_user UUID, p_now TIMESTAMP WITH TIME ZONE, p_scheduled_for TIMESTAMP WITH TIME ZONE)
    RETURNS TIMESTAMP WITH TIME ZONE
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    UPDATE users SET deletion_ref = coalesce(deletion_ref, gen_random_uuid()),
                     deletion_requested_at = coalesce(deletion_requested_at, p_now),
                     deletion_scheduled_for = coalesce(deletion_scheduled_for, p_scheduled_for)
    WHERE id = p_user
    RETURNING deletion_scheduled_for
$$;

-- Takes the deletion back. NOT_SCHEDULED when there is nothing to take back, TOO_LATE once the job has taken the account
-- (the row is locked by the update, so this and the job's claim never both win).
CREATE FUNCTION identity_restore(p_user UUID) RETURNS TEXT
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_scheduled TIMESTAMP WITH TIME ZONE;
    v_started   TIMESTAMP WITH TIME ZONE;
BEGIN
    SELECT u.deletion_scheduled_for, u.purge_started_at INTO v_scheduled, v_started FROM users u WHERE u.id = p_user FOR UPDATE;
    IF v_scheduled IS NULL THEN
        RETURN 'NOT_SCHEDULED';
    END IF;
    IF v_started IS NOT NULL THEN
        RETURN 'TOO_LATE';
    END IF;
    UPDATE users SET deletion_ref = NULL, deletion_requested_at = NULL, deletion_scheduled_for = NULL,
                     purge_retry_at = NULL, purge_attempts = 0, purge_last_error = NULL
    WHERE id = p_user;
    RETURN 'RESTORED';
END
$$;

-- ---- the job that deletes what is due ----

-- Takes the accounts that are due (the date passed and no other run holds them), for at most p_lease_seconds each. SKIP LOCKED
-- makes two instances take different accounts; the lease makes a crashed run resumable by the next one.
CREATE FUNCTION identity_claim_due_deletions(p_now TIMESTAMP WITH TIME ZONE, p_limit INTEGER, p_lease_seconds INTEGER)
    RETURNS TABLE (user_id UUID, keycloak_subject TEXT, email TEXT, name TEXT, personal_workspace_id UUID, deletion_ref UUID,
                   attempts INTEGER, identity_removed_at TIMESTAMP WITH TIME ZONE)
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    WITH due AS (
        SELECT u.id FROM users u
        WHERE u.deletion_scheduled_for IS NOT NULL AND u.deletion_scheduled_for <= p_now
          AND (u.purge_retry_at IS NULL OR u.purge_retry_at <= p_now)
        ORDER BY u.deletion_scheduled_for, u.id
        LIMIT p_limit
        FOR UPDATE SKIP LOCKED
    )
    UPDATE users u SET purge_started_at = coalesce(u.purge_started_at, p_now),
                       purge_retry_at = p_now + make_interval(secs => p_lease_seconds),
                       purge_attempts = u.purge_attempts + 1
    FROM due
    WHERE u.id = due.id
    RETURNING u.id, u.keycloak_subject, u.email, u.name, u.personal_workspace_id, u.deletion_ref, u.purge_attempts,
              u.identity_removed_at
$$;

-- The workspaces that go away with the person: the ones where nobody else is a member. A workspace shared with other
-- people is not in this list; it stays with them (see identity_finish_deletion).
CREATE FUNCTION identity_workspaces_to_erase(p_user UUID) RETURNS SETOF UUID
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    SELECT m.workspace_id FROM workspace_members m
    WHERE m.user_id = p_user
      AND NOT EXISTS (SELECT 1 FROM workspace_members o WHERE o.workspace_id = m.workspace_id AND o.user_id <> p_user)
    ORDER BY m.workspace_id
$$;

-- The login is gone from Keycloak. The rows wait until p_retry_at (the access tokens it issued must expire first, or a late
-- request would create a new empty account for the same subject).
CREATE FUNCTION identity_mark_identity_removed(p_user UUID, p_now TIMESTAMP WITH TIME ZONE, p_retry_at TIMESTAMP WITH TIME ZONE)
    RETURNS VOID
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    UPDATE users SET identity_removed_at = coalesce(identity_removed_at, p_now), purge_retry_at = p_retry_at,
                     purge_last_error = NULL
    WHERE id = p_user
$$;

CREATE FUNCTION identity_record_purge_failure(p_user UUID, p_error TEXT, p_retry_at TIMESTAMP WITH TIME ZONE) RETURNS VOID
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$ UPDATE users SET purge_last_error = p_error, purge_retry_at = p_retry_at WHERE id = p_user $$;

-- The last step, one transaction: for each workspace of the person, either it is theirs alone and goes (the workspace rows
-- must already be erased by the modules: the foreign keys refuse otherwise, so a module that forgot a table makes this fail
-- loudly instead of losing data), or others share it and it stays with them.
-- The last owner of a shared workspace: when nobody else owns it, an existing owner, or else the member whose account is oldest, becomes
-- owner, so a workspace never ends up with no owner. Then the person goes, and one audit line is written.
-- Answers the audit id, or null when the account is already gone (a second run after a crash).
CREATE FUNCTION identity_finish_deletion(p_user UUID, p_now TIMESTAMP WITH TIME ZONE) RETURNS UUID
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
    v_user    users%ROWTYPE;
    v_member  RECORD;
    v_heir    UUID;
    v_erased  INTEGER := 0;
    v_handed  INTEGER := 0;
BEGIN
    SELECT * INTO v_user FROM users WHERE id = p_user FOR UPDATE;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;
    IF v_user.deletion_scheduled_for IS NULL OR v_user.identity_removed_at IS NULL THEN
        RAISE EXCEPTION 'The deletion of this account is not ready to finish';
    END IF;

    FOR v_member IN SELECT m.workspace_id, m.role FROM workspace_members m WHERE m.user_id = p_user ORDER BY m.workspace_id LOOP
        SELECT m.user_id INTO v_heir
        FROM workspace_members m JOIN users u ON u.id = m.user_id
        WHERE m.workspace_id = v_member.workspace_id AND m.user_id <> p_user
        ORDER BY (m.role = 'OWNER') DESC, u.created_at, u.id
        LIMIT 1;

        IF v_heir IS NULL THEN
            DELETE FROM workspace_members WHERE workspace_id = v_member.workspace_id;
            DELETE FROM workspaces WHERE id = v_member.workspace_id;
            v_erased := v_erased + 1;
        ELSE
            IF v_member.role = 'OWNER' AND NOT EXISTS (
                    SELECT 1 FROM workspace_members o
                    WHERE o.workspace_id = v_member.workspace_id AND o.user_id <> p_user AND o.role = 'OWNER') THEN
                UPDATE workspace_members SET role = 'OWNER' WHERE workspace_id = v_member.workspace_id AND user_id = v_heir;
            END IF;
            DELETE FROM workspace_members WHERE workspace_id = v_member.workspace_id AND user_id = p_user;
            v_handed := v_handed + 1;
        END IF;
    END LOOP;

    DELETE FROM users WHERE id = p_user;

    INSERT INTO account_deletion_audit (id, requested_at, completed_at, attempts, workspaces_erased, workspaces_handed_over)
    VALUES (v_user.deletion_ref, v_user.deletion_requested_at, p_now, v_user.purge_attempts, v_erased, v_handed);
    RETURN v_user.deletion_ref;
END
$$;

REVOKE ALL ON FUNCTION identity_account(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION identity_rename(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION identity_accept_terms(UUID, TEXT, TIMESTAMP WITH TIME ZONE) FROM PUBLIC;
REVOKE ALL ON FUNCTION identity_schedule_deletion(UUID, TIMESTAMP WITH TIME ZONE, TIMESTAMP WITH TIME ZONE) FROM PUBLIC;
REVOKE ALL ON FUNCTION identity_restore(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION identity_claim_due_deletions(TIMESTAMP WITH TIME ZONE, INTEGER, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION identity_workspaces_to_erase(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION identity_mark_identity_removed(UUID, TIMESTAMP WITH TIME ZONE, TIMESTAMP WITH TIME ZONE) FROM PUBLIC;
REVOKE ALL ON FUNCTION identity_record_purge_failure(UUID, TEXT, TIMESTAMP WITH TIME ZONE) FROM PUBLIC;
REVOKE ALL ON FUNCTION identity_finish_deletion(UUID, TIMESTAMP WITH TIME ZONE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION identity_account(UUID) TO plannu_app;
GRANT EXECUTE ON FUNCTION identity_rename(UUID, TEXT) TO plannu_app;
GRANT EXECUTE ON FUNCTION identity_accept_terms(UUID, TEXT, TIMESTAMP WITH TIME ZONE) TO plannu_app;
GRANT EXECUTE ON FUNCTION identity_schedule_deletion(UUID, TIMESTAMP WITH TIME ZONE, TIMESTAMP WITH TIME ZONE) TO plannu_app;
GRANT EXECUTE ON FUNCTION identity_restore(UUID) TO plannu_app;
GRANT EXECUTE ON FUNCTION identity_claim_due_deletions(TIMESTAMP WITH TIME ZONE, INTEGER, INTEGER) TO plannu_app;
GRANT EXECUTE ON FUNCTION identity_workspaces_to_erase(UUID) TO plannu_app;
GRANT EXECUTE ON FUNCTION identity_mark_identity_removed(UUID, TIMESTAMP WITH TIME ZONE, TIMESTAMP WITH TIME ZONE) TO plannu_app;
GRANT EXECUTE ON FUNCTION identity_record_purge_failure(UUID, TEXT, TIMESTAMP WITH TIME ZONE) TO plannu_app;
GRANT EXECUTE ON FUNCTION identity_finish_deletion(UUID, TIMESTAMP WITH TIME ZONE) TO plannu_app;

-- One row per account e-mail already handed to the mail server (the id is the random id of the event). It is what keeps a crash or a
-- second instance from sending the same e-mail twice. It holds no address and no name.
CREATE TABLE account_mail_sent (
    event_id UUID                     NOT NULL PRIMARY KEY,
    kind     TEXT                     NOT NULL,
    sent_at  TIMESTAMP WITH TIME ZONE NOT NULL
);
GRANT SELECT, INSERT, DELETE ON account_mail_sent TO plannu_app;

-- Reversal (Flyway community has no undo): DROP the ten functions above and account_deletion_audit,
-- account_mail_sent and billing_retained_records, drop the three owner policies on workspace_members and the two on workspaces, drop the CHECK, the
-- index and the ten users columns. Nothing in V1 to V10 depends on any of it.
