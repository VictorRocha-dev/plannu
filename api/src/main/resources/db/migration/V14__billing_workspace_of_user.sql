-- A webhook about a subscription we have no record of, whose reference is ours (the user id), is attached to that user's
-- account: the creation reached Asaas and the answer never reached us. This only tells which workspace a user's account lives in.
CREATE FUNCTION billing_workspace_of_user(p_user_id UUID) RETURNS UUID
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$ SELECT u.personal_workspace_id FROM users u WHERE u.id = p_user_id $$;

REVOKE ALL ON FUNCTION billing_workspace_of_user(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION billing_workspace_of_user(UUID) TO plannu_app;
