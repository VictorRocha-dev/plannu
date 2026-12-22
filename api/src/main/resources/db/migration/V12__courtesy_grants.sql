-- Free access granted by e-mail from the admin panel, even before the person has an account. The owner (a token with the realm
-- role plannu-admin) pays nothing too, but that is decided from the token and stored nowhere except subscriptions.owner_seen_at,
-- which only tells the admin list where a courtesy comes from.
--
-- A courtesy is never written into subscriptions.status any more: it is worked out at every check, so removing a grant (or an
-- e-mail from the configuration) ends it, and what the person paid for in the meantime is still there.

CREATE TABLE courtesy_grants (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Normalised: trimmed and lower case. Nothing else (no Gmail dots, no plus tags): the identity provider's address is the key.
    email      TEXT NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND length(email) BETWEEN 3 AND 254),
    remark     TEXT CHECK (length(remark) <= 200),
    granted_by TEXT NOT NULL,
    granted_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    -- Last day with free access (the whole day, in Brasilia); null: no end.
    ends_on    DATE
);

-- Not a workspace table, and the app role keeps no privilege on it: it is reached through the functions below only.
-- (default privileges give plannu_app everything on a new table: take it back)
REVOKE ALL ON courtesy_grants FROM PUBLIC, plannu_app;

ALTER TABLE subscriptions ADD COLUMN owner_seen_at TIMESTAMP WITH TIME ZONE;

-- Accounts that were promoted to COMP (by the configuration list or by hand) become grants, so they can be seen and revoked.
-- Their stored status goes back to NONE, or ACTIVE when they have a paid period that is still running.
INSERT INTO courtesy_grants (email, remark, granted_by)
SELECT DISTINCT ON (lower(btrim(u.email))) lower(btrim(u.email)), 'Migrated from a COMP subscription', 'migration'
FROM subscriptions s JOIN users u ON u.id = s.user_id
WHERE s.status = 'COMP'
ORDER BY lower(btrim(u.email))
ON CONFLICT (email) DO NOTHING;

ALTER TABLE subscriptions NO FORCE ROW LEVEL SECURITY;
UPDATE subscriptions SET status = CASE WHEN current_period_end >= (now() AT TIME ZONE 'America/Sao_Paulo')::date AND asaas_subscription_id IS NOT NULL
                                       THEN 'ACTIVE' ELSE 'NONE' END
WHERE status = 'COMP';
ALTER TABLE subscriptions FORCE ROW LEVEL SECURITY;

-- Does this e-mail have an active grant? One row (with the last day, null for no end) or none.
CREATE FUNCTION billing_courtesy_ends(p_email TEXT) RETURNS TABLE (ends_on DATE)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    SELECT g.ends_on FROM courtesy_grants g
    WHERE g.email = lower(btrim(p_email))
      AND (g.ends_on IS NULL OR g.ends_on >= (now() AT TIME ZONE 'America/Sao_Paulo')::date)
$$;

-- What the panel lists and answers: the grant, whether an account already uses the e-mail, and what that account pays.
CREATE FUNCTION admin_courtesy_grants() RETURNS TABLE (id UUID, email TEXT, remark TEXT, granted_by TEXT, granted_at TIMESTAMP WITH TIME ZONE,
                                                       ends_on DATE, active BOOLEAN, has_account BOOLEAN, paid_status TEXT, paid_until DATE)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    SELECT g.id, g.email, g.remark, g.granted_by, g.granted_at, g.ends_on,
           (g.ends_on IS NULL OR g.ends_on >= (now() AT TIME ZONE 'America/Sao_Paulo')::date),
           u.id IS NOT NULL,
           -- Only a subscription that exists in Asaas counts as paid; a stored COMP never does.
           CASE WHEN s.asaas_subscription_id IS NOT NULL AND s.status IN ('ACTIVE', 'PAST_DUE') THEN s.status END,
           CASE WHEN s.asaas_subscription_id IS NOT NULL AND s.status IN ('ACTIVE', 'PAST_DUE') THEN s.current_period_end END
    FROM courtesy_grants g
    LEFT JOIN users u ON lower(btrim(u.email)) = g.email
    LEFT JOIN subscriptions s ON s.user_id = u.id
    ORDER BY g.granted_at DESC, g.email
$$;

-- Idempotent: the same e-mail again only updates the remark and the end. At most 500 grants (the panel is one person's list).
CREATE FUNCTION admin_courtesy_grant(p_email TEXT, p_remark TEXT, p_ends_on DATE, p_by TEXT) RETURNS UUID
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_email TEXT := lower(btrim(p_email));
    v_id    UUID;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtext('courtesy_grants'));
    IF NOT EXISTS (SELECT 1 FROM courtesy_grants g WHERE g.email = v_email) AND (SELECT count(*) FROM courtesy_grants) >= 500 THEN
        RAISE EXCEPTION 'courtesy_limit' USING ERRCODE = 'P0001';
    END IF;
    INSERT INTO courtesy_grants (email, remark, granted_by, ends_on) VALUES (v_email, p_remark, p_by, p_ends_on)
    ON CONFLICT (email) DO UPDATE SET remark = EXCLUDED.remark, ends_on = EXCLUDED.ends_on
    RETURNING courtesy_grants.id INTO v_id;
    RETURN v_id;
END
$$;

-- Idempotent: true when there was something to remove.
CREATE FUNCTION admin_courtesy_revoke(p_id UUID) RETURNS BOOLEAN
    LANGUAGE sql
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$ WITH gone AS (DELETE FROM courtesy_grants g WHERE g.id = p_id RETURNING 1) SELECT EXISTS (SELECT 1 FROM gone) $$;

-- The people list gains where a courtesy comes from (the configuration is known to the application only).
DROP FUNCTION admin_list_users(TEXT, TEXT, BOOLEAN, INTEGER, INTEGER);
CREATE FUNCTION admin_list_users(p_search TEXT, p_sort TEXT, p_desc BOOLEAN, p_limit INTEGER, p_offset INTEGER)
    RETURNS TABLE (user_id UUID, name TEXT, email TEXT, created_at TIMESTAMP WITH TIME ZONE,
                   last_seen_at TIMESTAMP WITH TIME ZONE, plan TEXT, status TEXT, ends_at TIMESTAMP WITH TIME ZONE,
                   transactions BIGINT, attachment_bytes BIGINT, owner_seen BOOLEAN, granted BOOLEAN, total BIGINT)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    WITH people AS (
        SELECT u.id AS user_id, u.name, u.email, u.created_at, u.last_seen_at, s.plan, s.status,
               ((s.current_period_end + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo') - interval '1 millisecond' AS ends_at,
               (SELECT count(*) FROM transactions t WHERE t.workspace_id = u.personal_workspace_id) AS transactions,
               (SELECT coalesce(sum(a.size), 0) FROM attachments a WHERE a.workspace_id = u.personal_workspace_id)::bigint AS attachment_bytes,
               s.owner_seen_at IS NOT NULL AS owner_seen,
               EXISTS (SELECT 1 FROM courtesy_grants g WHERE g.email = lower(btrim(u.email))
                       AND (g.ends_on IS NULL OR g.ends_on >= (now() AT TIME ZONE 'America/Sao_Paulo')::date)) AS granted
        FROM users u LEFT JOIN subscriptions s ON s.user_id = u.id
        WHERE coalesce(p_search, '') = ''
           OR u.name ILIKE '%' || replace(replace(replace(p_search, '\', '\\'), '%', '\%'), '_', '\_') || '%'
           OR u.email ILIKE '%' || replace(replace(replace(p_search, '\', '\\'), '%', '\%'), '_', '\_') || '%'
    )
    SELECT p.user_id, p.name, p.email, p.created_at, p.last_seen_at, p.plan, p.status, p.ends_at,
           p.transactions, p.attachment_bytes, p.owner_seen, p.granted, count(*) OVER ()
    FROM people p
    ORDER BY
        CASE WHEN p_desc THEN NULL ELSE CASE p_sort WHEN 'name' THEN lower(p.name) WHEN 'email' THEN lower(p.email)
            WHEN 'plan' THEN p.plan WHEN 'status' THEN p.status END END ASC NULLS LAST,
        CASE WHEN p_desc THEN CASE p_sort WHEN 'name' THEN lower(p.name) WHEN 'email' THEN lower(p.email)
            WHEN 'plan' THEN p.plan WHEN 'status' THEN p.status END END DESC NULLS LAST,
        CASE WHEN p_desc THEN NULL ELSE CASE p_sort WHEN 'lastSeenAt' THEN p.last_seen_at WHEN 'endsAt' THEN p.ends_at
            WHEN 'createdAt' THEN p.created_at END END ASC NULLS LAST,
        CASE WHEN p_desc THEN CASE p_sort WHEN 'lastSeenAt' THEN p.last_seen_at WHEN 'endsAt' THEN p.ends_at
            WHEN 'createdAt' THEN p.created_at END END DESC NULLS LAST,
        CASE WHEN p_desc THEN NULL ELSE CASE p_sort WHEN 'transactions' THEN p.transactions
            WHEN 'attachmentBytes' THEN p.attachment_bytes END END ASC NULLS LAST,
        CASE WHEN p_desc THEN CASE p_sort WHEN 'transactions' THEN p.transactions
            WHEN 'attachmentBytes' THEN p.attachment_bytes END END DESC NULLS LAST,
        p.created_at DESC, p.user_id
    LIMIT p_limit OFFSET p_offset
$$;

REVOKE ALL ON FUNCTION billing_courtesy_ends(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_courtesy_grants() FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_courtesy_grant(TEXT, TEXT, DATE, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_courtesy_revoke(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_list_users(TEXT, TEXT, BOOLEAN, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION billing_courtesy_ends(TEXT) TO plannu_app;
GRANT EXECUTE ON FUNCTION admin_courtesy_grants() TO plannu_app;
GRANT EXECUTE ON FUNCTION admin_courtesy_grant(TEXT, TEXT, DATE, TEXT) TO plannu_app;
GRANT EXECUTE ON FUNCTION admin_courtesy_revoke(UUID) TO plannu_app;
GRANT EXECUTE ON FUNCTION admin_list_users(TEXT, TEXT, BOOLEAN, INTEGER, INTEGER) TO plannu_app;
