-- The first-use guide ("Comece por aqui"): where each workspace stands with it. It lives with the preferences, one row per
-- workspace. PENDING until the person finishes or dismisses the guide; a dismissed one can be picked up again from the home.
-- Workspaces that already saved preferences are people who have been using the app: they never see the guide.
ALTER TABLE preferences
    ADD COLUMN onboarding_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (onboarding_status IN ('PENDING', 'DISMISSED', 'DONE'));

UPDATE preferences SET onboarding_status = 'DONE';
