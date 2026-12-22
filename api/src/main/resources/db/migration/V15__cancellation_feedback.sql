-- What a person says when canceling the subscription: a reason from a short list and, if they want, a few words. Both optional.
--
-- It belongs to the personal workspace, like the subscription, so it follows the same rule (Row Level Security ENABLE + FORCE) and
-- goes away with the account. They are the person's own words: "Exportar meus dados" includes them.
CREATE TABLE cancellation_feedback (
    id           UUID                     NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID                     NOT NULL REFERENCES workspaces (id),
    -- The plan the person had, to read the reason with it.
    plan         TEXT CHECK (plan IN ('MONTHLY', 'YEARLY')),
    reason       TEXT CHECK (reason IN ('TOO_EXPENSIVE', 'MISSING_SOMETHING', 'NOT_USING', 'DID_NOT_LIKE', 'SELF_HOSTING', 'OTHER')),
    comment      TEXT CHECK (length(comment) BETWEEN 1 AND 500),
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CHECK (reason IS NOT NULL OR comment IS NOT NULL)
);

CREATE INDEX cancellation_feedback_workspace_idx ON cancellation_feedback (workspace_id);
CREATE INDEX cancellation_feedback_recent_idx ON cancellation_feedback (created_at DESC);

ALTER TABLE cancellation_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE cancellation_feedback FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON cancellation_feedback
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());
-- For the function below, the way V7 did for the rest of the panel.
CREATE POLICY owner_read ON cancellation_feedback FOR SELECT TO CURRENT_USER USING (true);

-- (default privileges give plannu_app everything on a new table: take back what it does not need)
REVOKE ALL ON cancellation_feedback FROM PUBLIC, plannu_app;
GRANT SELECT, INSERT, DELETE ON cancellation_feedback TO plannu_app;

-- The newest answers for the admin panel: the day, the plan and what was said, never who said it.
CREATE FUNCTION admin_cancellation_feedback(p_limit INTEGER) RETURNS TABLE (day DATE, plan TEXT, reason TEXT, comment TEXT)
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
    SELECT (f.created_at AT TIME ZONE 'America/Sao_Paulo')::date, f.plan, f.reason, f.comment
    FROM cancellation_feedback f
    ORDER BY f.created_at DESC, f.id
    LIMIT p_limit
$$;

REVOKE ALL ON FUNCTION admin_cancellation_feedback(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_cancellation_feedback(INTEGER) TO plannu_app;

-- Reversal: DROP FUNCTION admin_cancellation_feedback(INTEGER); DROP TABLE cancellation_feedback;
