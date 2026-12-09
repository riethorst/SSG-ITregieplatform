# Data Model: IT Regieplatform

**Bron van waarheid**: `server/src/db/migrations/001_init.sql`. Dit document is uit die migratie gegenereerd en
daarna van toelichting voorzien. `?` betekent nullable, `→` een foreign key en `∈` een CHECK-domein.

## Principes

- **Tenantisolatie**: alle 18 tabellen met klantdata hebben `tenant_id` en de policy `tenant_isolation`
  (`ENABLE` + `FORCE ROW LEVEL SECURITY`). Het filter is `tenant_id = current_setting('app.tenant_id')`. De runtime-rol
  `regie_app` heeft geen `BYPASSRLS` en kan van `users` alleen `id, email, name` lezen.
- **Platformtabellen** (identiteit en auth: `tenants`, `users`, `memberships`, `invitations`, `sessions`,
  `sso_providers`, `api_tokens`, `oauth_*`, `auth_flows`) zijn alleen bereikbaar via de eigenaarsverbinding in de
  auth-laag. Geen enkele tenant-API-route raakt ze rechtstreeks.
- **Secrets**: tokens (sessie, PAT, OAuth, uitnodiging) worden alleen als SHA-256-hash opgeslagen. Het MFA-secret, de
  SSO-clientsecrets en de AI-sleutels worden versleuteld met AES-256-GCM (`*_enc`).
- **Optimistic locking**: `applications.version` wordt bij elke update opgehoogd. Een PATCH met een verouderde versie
  geeft 409.
- **Soft delete**: `applications.deleted_at`, met herstel via `POST /applications/:id/restore`.
- **Audit**: elke mutatie levert een rij in `audit_log` op, met kanaal (`ui | api | mcp | ai`) en een diff.

## Afgeleide waarden (niet opgeslagen)

| Waarde | Definitie (`server/src/domain/scoring.ts`) |
|---|---|
| **Datakwaliteitsscore** (0–100) | Business-eigenaar 15, technisch eigenaar 10, omschrijving 10, kritikaliteit 10, hosting 5, leverancier 5, ≥1 capability 10, BIO-niveau 10, persoonsgegevens 10, geverifieerd < 180 dagen 15 (< 365 dagen telt half). Uitgefaseerde applicaties scoren 100 |
| **TIME-suggestie** | Business fit × technical fit (1–5, middelpunt 3): beide hoog → Investeren, alleen business hoog → Migreren, alleen technisch hoog → Tolereren, beide laag → Elimineren |
| **Overlap** | ≥ 2 actieve applicaties op dezelfde capability. Indicatieve besparing: de kosten naast de duurste |
| **Impact** | Transitieve afhankelijkheden via `relations` (BFS), per stap, met kritikaliteit |

De "Assessment (TIME)" uit de spec is als velden op `applications` gerealiseerd (`time_class`, `business_fit`,
`technical_fit`, `time_rationale`). De historie staat in `audit_log`. Een aparte tabel voegde in v1 geen waarde toe.

## Tabellen

### Identiteit en toegang (platformniveau)

#### `tenants`
`id` uuid · `slug` text · `name` text · `plan` text ∈ {free, pro, enterprise} · `status` text ∈ {active, suspended} · `require_mfa` boolean · `settings` jsonb · `created_at` timestamptz

#### `users`
`id` uuid · `email` citext · `name` text · `password_hash` text? · `mfa_secret_enc` text? · `mfa_enabled` boolean · `recovery_codes` text[] · `is_platform_admin` boolean · `locale` text ∈ {nl, en} · `theme` text ∈ {system, light, dark} · `created_at` timestamptz · `last_login_at` timestamptz?

#### `memberships`
`tenant_id` uuid → tenants · `user_id` uuid → users · `role` text ∈ {owner, admin, editor, viewer} · `created_at` timestamptz

#### `invitations`
`id` uuid · `tenant_id` uuid → tenants · `email` citext · `role` text ∈ {owner, admin, editor, viewer} · `token_hash` text · `expires_at` timestamptz · `accepted_at` timestamptz? · `created_by` uuid → users? · `created_at` timestamptz

#### `sessions`
`id` uuid · `token_hash` text · `user_id` uuid → users · `mfa_pending` boolean · `amr` text[] · `sso_tenant_id` uuid → tenants? · `ip` text? · `user_agent` text? · `created_at` timestamptz · `last_seen_at` timestamptz · `expires_at` timestamptz

#### `sso_providers`
`id` uuid · `tenant_id` uuid → tenants · `type` text ∈ {oidc, saml} · `name` text · `enabled` boolean · `domains` text[] · `enforce` boolean · `jit` boolean · `default_role` text ∈ {admin, editor, viewer} · `config` jsonb · `last_test_at` timestamptz? · `last_test_ok` boolean? · `last_test_message` text? · `created_at` timestamptz

#### `api_tokens`
`id` uuid · `tenant_id` uuid → tenants · `user_id` uuid → users · `name` text · `token_hash` text · `prefix` text · `scopes` text[] · `last_used_at` timestamptz? · `expires_at` timestamptz? · `revoked_at` timestamptz? · `created_at` timestamptz

#### `oauth_clients`
`client_id` text · `name` text · `redirect_uris` text[] · `created_at` timestamptz

#### `oauth_codes`
`code_hash` text · `client_id` text → oauth_clients · `user_id` uuid → users · `tenant_id` uuid → tenants · `redirect_uri` text · `code_challenge` text · `scopes` text[] · `resource` text? · `expires_at` timestamptz · `used` boolean

#### `oauth_tokens`
`id` uuid · `access_hash` text · `refresh_hash` text? · `client_id` text → oauth_clients · `user_id` uuid → users · `tenant_id` uuid → tenants · `scopes` text[] · `expires_at` timestamptz · `refresh_expires_at` timestamptz? · `revoked_at` timestamptz? · `last_used_at` timestamptz? · `created_at` timestamptz

#### `auth_flows`
`id` text · `data` jsonb · `expires_at` timestamptz

### Register (tenantdata, RLS)

#### `applications`
`id` uuid · `tenant_id` uuid → tenants · `name` text · `short_description` text? · `description` text? · `lifecycle` text ∈ {idea, planned, development, production, phase_out, retired} · `criticality` text ∈ {low, medium, high, critical}? · `hosting` text ∈ {saas, cloud, on_premise, hybrid}? · `vendor_id` uuid → vendors? · `contract_id` uuid → contracts? · `org_unit_id` uuid → org_units? · `business_owner_id` uuid → users? · `technical_owner_id` uuid → users? · `user_count` int? · `annual_cost` numeric(14,2)? · `url` text? · `version_label` text? · `go_live_date` date? · `end_of_life_date` date? · `bio_level` text ∈ {bbn1, bbn2, bbn3}? · `personal_data` text ∈ {none, regular, special}? · `dpa_status` text ∈ {yes, no, na}? · `is_ai_system` boolean · `ai_risk_class` text ∈ {minimal, limited, high, prohibited}? · `ai_purpose` text? · `time_class` text ∈ {tolerate, invest, migrate, eliminate}? · `business_fit` smallint? · `technical_fit` smallint? · `time_rationale` text? · `tags` text[] · `custom` jsonb · `last_verified_at` timestamptz? · `last_verified_by` uuid → users? · `version` int · `created_by` uuid → users? · `created_at` timestamptz · `updated_at` timestamptz · `deleted_at` timestamptz?

#### `vendors`
`id` uuid · `tenant_id` uuid → tenants · `name` text · `website` text? · `contact_name` text? · `contact_email` text? · `notes` text? · `created_at` timestamptz · `updated_at` timestamptz

#### `contracts`
`id` uuid · `tenant_id` uuid → tenants · `vendor_id` uuid → vendors? · `name` text · `reference` text? · `start_date` date? · `end_date` date? · `notice_months` int · `annual_cost` numeric(14,2)? · `auto_renew` boolean · `dpa_signed` boolean · `notes` text? · `created_at` timestamptz · `updated_at` timestamptz

#### `components`
`id` uuid · `tenant_id` uuid → tenants · `name` text · `category` text ∈ {database, os, framework, platform, middleware, language, infrastructure, other} · `version_label` text? · `vendor_id` uuid → vendors? · `radar` text ∈ {adopt, trial, assess, hold, retire} · `end_of_life_date` date? · `notes` text? · `created_at` timestamptz · `updated_at` timestamptz

#### `application_components`
`tenant_id` uuid → tenants · `application_id` uuid → applications · `component_id` uuid → components

#### `capabilities`
`id` uuid · `tenant_id` uuid → tenants · `code` text? · `name` text · `description` text? · `parent_id` uuid → capabilities? · `sort` int · `created_at` timestamptz

#### `application_capabilities`
`tenant_id` uuid → tenants · `application_id` uuid → applications · `capability_id` uuid → capabilities

#### `org_units`
`id` uuid · `tenant_id` uuid → tenants · `name` text · `parent_id` uuid → org_units? · `created_at` timestamptz

#### `relations`
`id` uuid · `tenant_id` uuid → tenants · `source_id` uuid → applications · `target_id` uuid → applications · `type` text ∈ {interface, data_flow, depends_on} · `protocol` text? · `data_objects` text? · `description` text? · `created_at` timestamptz

#### `custom_field_defs`
`id` uuid · `tenant_id` uuid → tenants · `key` text · `label` text · `type` text ∈ {text, number, date, select, boolean} · `options` text[] · `sort` int

### Portfolio en regie (tenantdata, RLS)

#### `initiatives`
`id` uuid · `tenant_id` uuid → tenants · `name` text · `description` text? · `status` text ∈ {proposed, approved, in_progress, done, cancelled} · `start_date` date? · `end_date` date? · `budget` numeric(14,2)? · `owner_id` uuid → users? · `created_at` timestamptz · `updated_at` timestamptz

#### `initiative_applications`
`tenant_id` uuid → tenants · `initiative_id` uuid → initiatives · `application_id` uuid → applications · `impact` text ∈ {introduce, change, migrate, retire}

#### `campaigns`
`id` uuid · `tenant_id` uuid → tenants · `name` text · `due_date` date? · `status` text ∈ {open, closed} · `created_by` uuid → users? · `created_at` timestamptz

#### `tasks`
`id` uuid · `tenant_id` uuid → tenants · `campaign_id` uuid → campaigns? · `type` text ∈ {verify, review_change, assign_owner} · `application_id` uuid → applications? · `change_request_id` uuid? · `assignee_id` uuid → users? · `title` text · `status` text ∈ {open, done, dismissed} · `due_date` date? · `completed_at` timestamptz? · `created_at` timestamptz

#### `change_requests`
`id` uuid · `tenant_id` uuid → tenants · `application_id` uuid → applications? · `action` text ∈ {create, update} · `payload` jsonb · `reason` text? · `source` text ∈ {mcp, ai, ui, api} · `requested_by` uuid → users? · `client_name` text? · `status` text ∈ {pending, approved, rejected} · `decided_by` uuid → users? · `decided_at` timestamptz? · `decision_note` text? · `created_at` timestamptz

### Observability (tenantdata, RLS)

#### `audit_log`
`id` bigserial · `tenant_id` uuid → tenants · `actor_id` uuid → users? · `actor_label` text? · `channel` text ∈ {ui, api, mcp, ai, system} · `action` text · `entity_type` text · `entity_id` text? · `summary` text · `diff` jsonb? · `created_at` timestamptz

#### `ces_responses`
`id` uuid · `tenant_id` uuid → tenants · `user_id` uuid → users? · `task_key` text · `score` smallint · `comment` text? · `created_at` timestamptz

#### `ai_usage`
`id` bigserial · `tenant_id` uuid → tenants · `user_id` uuid → users? · `provider` text · `model` text · `tokens_in` int · `tokens_out` int · `redactions` int · `created_at` timestamptz
