-- Test-only table to prove @TenantId and Row Level Security work together.
CREATE TABLE probe_note (
    id           UUID NOT NULL PRIMARY KEY,
    workspace_id UUID NOT NULL REFERENCES workspaces (id),
    text         TEXT NOT NULL
);
ALTER TABLE probe_note ENABLE ROW LEVEL SECURITY;
ALTER TABLE probe_note FORCE ROW LEVEL SECURITY;
CREATE POLICY workspace_isolation ON probe_note
    USING (workspace_id = app_current_workspace())
    WITH CHECK (workspace_id = app_current_workspace());
