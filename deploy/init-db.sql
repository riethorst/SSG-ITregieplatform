-- Runs once when the Postgres volume is created.
-- regie      = owner (migrations, auth/platform tables)
-- regie_app  = runtime role for tenant data; NOBYPASSRLS so row-level security always applies.
CREATE ROLE regie_app LOGIN PASSWORD 'regie_app' NOBYPASSRLS;
