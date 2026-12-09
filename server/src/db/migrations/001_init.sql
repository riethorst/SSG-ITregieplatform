-- IT Regieplatform — initial schema
-- System tables (no RLS, only reachable through the auth/platform layer via the owner connection):
--   tenants, users, memberships, invitations, sessions, sso_providers, api_tokens, oauth_*, auth_flows
-- Tenant data tables: tenant_id + RLS (FORCE) keyed on current_setting('app.tenant_id').

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  name text NOT NULL,
  plan text NOT NULL DEFAULT 'pro' CHECK (plan IN ('free','pro','enterprise')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  require_mfa boolean NOT NULL DEFAULT false,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text,
  mfa_secret_enc text,
  mfa_enabled boolean NOT NULL DEFAULT false,
  recovery_codes text[] NOT NULL DEFAULT '{}',
  is_platform_admin boolean NOT NULL DEFAULT false,
  locale text NOT NULL DEFAULT 'nl' CHECK (locale IN ('nl','en')),
  theme text NOT NULL DEFAULT 'system' CHECK (theme IN ('system','light','dark')),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE memberships (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','admin','editor','viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_id)
);
CREATE INDEX ON memberships(user_id);

CREATE TABLE invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email citext NOT NULL,
  role text NOT NULL CHECK (role IN ('owner','admin','editor','viewer')),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mfa_pending boolean NOT NULL DEFAULT false,
  amr text[] NOT NULL DEFAULT '{}',          -- e.g. {pwd,mfa} or {sso}
  sso_tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  ip text, user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX ON sessions(user_id);

CREATE TABLE sso_providers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('oidc','saml')),
  name text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  domains text[] NOT NULL DEFAULT '{}',
  enforce boolean NOT NULL DEFAULT false,
  jit boolean NOT NULL DEFAULT true,
  default_role text NOT NULL DEFAULT 'viewer' CHECK (default_role IN ('admin','editor','viewer')),
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_test_at timestamptz, last_test_ok boolean, last_test_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON sso_providers USING gin(domains);

CREATE TABLE api_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  prefix text NOT NULL,
  scopes text[] NOT NULL DEFAULT '{read}',
  last_used_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE oauth_clients (
  client_id text PRIMARY KEY,
  name text NOT NULL,
  redirect_uris text[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE oauth_codes (
  code_hash text PRIMARY KEY,
  client_id text NOT NULL REFERENCES oauth_clients(client_id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  redirect_uri text NOT NULL,
  code_challenge text NOT NULL,
  scopes text[] NOT NULL,
  resource text,
  expires_at timestamptz NOT NULL,
  used boolean NOT NULL DEFAULT false
);
CREATE TABLE oauth_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  access_hash text NOT NULL UNIQUE,
  refresh_hash text UNIQUE,
  client_id text NOT NULL REFERENCES oauth_clients(client_id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  scopes text[] NOT NULL,
  expires_at timestamptz NOT NULL,
  refresh_expires_at timestamptz,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE auth_flows (
  id text PRIMARY KEY,
  data jsonb NOT NULL,
  expires_at timestamptz NOT NULL
);

-- ============ Tenant data ============
CREATE TABLE org_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  parent_id uuid REFERENCES org_units(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE capabilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  code text,
  name text NOT NULL,
  description text,
  parent_id uuid REFERENCES capabilities(id) ON DELETE CASCADE,
  sort int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE vendors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  website text, contact_name text, contact_email text, notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);

CREATE TABLE contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  vendor_id uuid REFERENCES vendors(id) ON DELETE SET NULL,
  name text NOT NULL,
  reference text,
  start_date date, end_date date,
  notice_months int NOT NULL DEFAULT 3 CHECK (notice_months BETWEEN 0 AND 60),
  annual_cost numeric(14,2),
  auto_renew boolean NOT NULL DEFAULT true,
  dpa_signed boolean NOT NULL DEFAULT false,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  short_description text,
  description text,
  lifecycle text NOT NULL DEFAULT 'production' CHECK (lifecycle IN ('idea','planned','development','production','phase_out','retired')),
  criticality text CHECK (criticality IN ('low','medium','high','critical')),
  hosting text CHECK (hosting IN ('saas','cloud','on_premise','hybrid')),
  vendor_id uuid REFERENCES vendors(id) ON DELETE SET NULL,
  contract_id uuid REFERENCES contracts(id) ON DELETE SET NULL,
  org_unit_id uuid REFERENCES org_units(id) ON DELETE SET NULL,
  business_owner_id uuid REFERENCES users(id) ON DELETE SET NULL,
  technical_owner_id uuid REFERENCES users(id) ON DELETE SET NULL,
  user_count int CHECK (user_count >= 0),
  annual_cost numeric(14,2) CHECK (annual_cost >= 0),
  url text,
  version_label text,
  go_live_date date,
  end_of_life_date date,
  bio_level text CHECK (bio_level IN ('bbn1','bbn2','bbn3')),
  nis2_critical boolean NOT NULL DEFAULT false,
  personal_data text CHECK (personal_data IN ('none','regular','special')),
  dpa_status text CHECK (dpa_status IN ('yes','no','na')),
  is_ai_system boolean NOT NULL DEFAULT false,
  ai_risk_class text CHECK (ai_risk_class IN ('minimal','limited','high','prohibited')),
  ai_purpose text,
  time_class text CHECK (time_class IN ('tolerate','invest','migrate','eliminate')),
  business_fit smallint CHECK (business_fit BETWEEN 1 AND 5),
  technical_fit smallint CHECK (technical_fit BETWEEN 1 AND 5),
  time_rationale text,
  tags text[] NOT NULL DEFAULT '{}',
  custom jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_verified_at timestamptz,
  last_verified_by uuid REFERENCES users(id) ON DELETE SET NULL,
  version int NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX ON applications(tenant_id) WHERE deleted_at IS NULL;
CREATE INDEX applications_name_trgm ON applications USING gin (name gin_trgm_ops);

CREATE TABLE application_capabilities (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  application_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  capability_id uuid NOT NULL REFERENCES capabilities(id) ON DELETE CASCADE,
  PRIMARY KEY (application_id, capability_id)
);
CREATE INDEX ON application_capabilities(capability_id);

CREATE TABLE components (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'other' CHECK (category IN ('database','os','framework','platform','middleware','language','infrastructure','other')),
  version_label text,
  vendor_id uuid REFERENCES vendors(id) ON DELETE SET NULL,
  radar text NOT NULL DEFAULT 'assess' CHECK (radar IN ('adopt','trial','assess','hold','retire')),
  end_of_life_date date,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE application_components (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  application_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  component_id uuid NOT NULL REFERENCES components(id) ON DELETE CASCADE,
  PRIMARY KEY (application_id, component_id)
);

CREATE TABLE relations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  source_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  target_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'interface' CHECK (type IN ('interface','data_flow','depends_on')),
  protocol text,
  data_objects text,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (source_id <> target_id)
);
CREATE INDEX ON relations(source_id); CREATE INDEX ON relations(target_id);

CREATE TABLE custom_field_defs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  key text NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]{0,39}$'),
  label text NOT NULL,
  type text NOT NULL CHECK (type IN ('text','number','date','select','boolean')),
  options text[] NOT NULL DEFAULT '{}',
  sort int NOT NULL DEFAULT 0,
  UNIQUE (tenant_id, key)
);

CREATE TABLE initiatives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','approved','in_progress','done','cancelled')),
  start_date date, end_date date,
  budget numeric(14,2),
  owner_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE initiative_applications (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  initiative_id uuid NOT NULL REFERENCES initiatives(id) ON DELETE CASCADE,
  application_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  impact text NOT NULL DEFAULT 'change' CHECK (impact IN ('introduce','change','migrate','retire')),
  PRIMARY KEY (initiative_id, application_id)
);

CREATE TABLE campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  due_date date,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  campaign_id uuid REFERENCES campaigns(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('verify','review_change','assign_owner')),
  application_id uuid REFERENCES applications(id) ON DELETE CASCADE,
  change_request_id uuid,
  assignee_id uuid REFERENCES users(id) ON DELETE SET NULL,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','dismissed')),
  due_date date,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON tasks(assignee_id, status);

CREATE TABLE change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  application_id uuid REFERENCES applications(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('create','update')),
  payload jsonb NOT NULL,
  reason text,
  source text NOT NULL CHECK (source IN ('mcp','ai','ui','api')),
  requested_by uuid REFERENCES users(id) ON DELETE SET NULL,
  client_name text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  decided_by uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  actor_label text,
  channel text NOT NULL CHECK (channel IN ('ui','api','mcp','ai','system')),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  summary text NOT NULL,
  diff jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON audit_log(tenant_id, created_at DESC);

CREATE TABLE ces_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  task_key text NOT NULL,
  score smallint NOT NULL CHECK (score BETWEEN 1 AND 10),
  comment text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ai_usage (
  id bigserial PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  provider text NOT NULL, model text NOT NULL,
  tokens_in int NOT NULL DEFAULT 0, tokens_out int NOT NULL DEFAULT 0,
  redactions int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============ Row Level Security ============
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['org_units','capabilities','vendors','contracts','applications','application_capabilities',
    'components','application_components','relations','custom_field_defs','initiatives','initiative_applications',
    'campaigns','tasks','change_requests','audit_log','ces_responses','ai_usage']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)$p$, t);
  END LOOP;
END $$;

-- The application role: may read/write tenant data under RLS; also needs users (read) for owner names.
GRANT USAGE ON SCHEMA public TO regie_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON org_units, capabilities, vendors, contracts, applications, application_capabilities,
  components, application_components, relations, custom_field_defs, initiatives, initiative_applications,
  campaigns, tasks, change_requests, audit_log, ces_responses, ai_usage TO regie_app;
GRANT SELECT (id, email, name) ON users TO regie_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO regie_app;
