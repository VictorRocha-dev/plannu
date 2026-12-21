-- Same roles as production: the owner runs Flyway (not a superuser, so RLS is not bypassed by accident),
-- the app role is what the API connects with.
CREATE ROLE plannu_owner LOGIN PASSWORD 'owner' NOSUPERUSER;
CREATE ROLE plannu_app LOGIN PASSWORD 'app' NOSUPERUSER NOBYPASSRLS;
GRANT ALL ON SCHEMA public TO plannu_owner;
