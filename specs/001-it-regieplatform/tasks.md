# Tasks: IT Regieplatform

**Input**: [spec.md](./spec.md), [plan.md](./plan.md), [data-model.md](./data-model.md), [contracts/](./contracts/)
**Format**: `[ID] [P?] [Story] Beschrijving → bestand(en)`. `[X]` = gedaan en gedekt door de genoemde test.

## Phase 1: Setup
- [X] T001 npm-workspaces `server` + `web`, TypeScript strict → `package.json`, `*/tsconfig.json`
- [X] T002 [P] Configuratie met zod-validatie, `.env`-loader → `server/src/config.ts`, `.env.example`
- [X] T003 [P] Vite + Tailwind + designsysteem (Button, Field, Card, Table, EmptyState, Toast, Modal) → `web/src/components/ui.tsx`
- [X] T004 [P] Docker multi-stage, compose, DB-rollen → `Dockerfile`, `docker-compose.yml`, `deploy/init-db.sql`

## Phase 2: Foundational (blokkerend)
- [X] T005 Schema + RLS-policies + grants → `server/src/db/migrations/001_init.sql`, `migrate.ts`
- [X] T006 `withTenant()` / `sys()`-pools (eigenaar vs. `regie_app`) → `server/src/db/pool.ts`
- [X] T007 Fastify-app: security headers, cookies, CSRF, rate limit, foutafhandeling, SPA-fallback → `server/src/app.ts`
- [X] T008 Crypto: scrypt, AES-GCM, tokens, TOTP, PKCE → `server/src/lib/crypto.ts` (test: `unit.test.ts`)
- [X] T009 Audit met kanaal en diff → `server/src/domain/audit.ts`
- [X] T010 Isolatietest over elke RLS-tabel + rolprivileges → `server/test/isolation.test.ts` (SC-004)

## Phase 3: US1 – Veilig inloggen in de eigen tenant (P1) 🎯
- [X] T011 [US1] Signup, login, logout, sessies, wachtwoord wijzigen → `server/src/auth/routes.ts`, `session.ts` (test: `auth.test.ts`)
- [X] T012 [US1] TOTP-MFA + herstelcodes + tenantbeleid `require_mfa` + reset door admin (test: `auth.test.ts`)
- [X] T013 [US1] Login-throttle per account+IP → 429 (test: `auth.test.ts`)
- [X] T014 [US1] SSO OIDC + SAML per tenant, JIT, domein-discovery, `enforce_sso`, verbindingstest, audit van mislukte pogingen → `server/src/auth/sso.ts` (test: `sso.test.ts`)
- [X] T015 [US1] Uitnodigingen met kopieerbare link, rollen → `routes/tenant.ts` (test: `tenant.test.ts`)
- [X] T016 [P] [US1] Schermen: login (e-mail eerst, SSO-doorsturen), MFA, signup, uitnodiging, account/beveiliging → `web/src/pages/Auth.tsx`, `Account.tsx`

## Phase 4: US2 – Van Excel naar levend register (P1)
- [X] T017 [US2] Automatische mapping, dry-run, duplicaatbeleid, rijfouten → `server/src/domain/importExport.ts` (test: `tenant.test.ts`, SC-001)
- [X] T018 [US2] Export CSV/JSON + Algoritmeregister-CSV
- [X] T019 [P] [US2] Importwizard (upload → koppelen → voorbeeld → klaar) → `web/src/pages/Import.tsx`
- [X] T020 [US2] Demodata + GEMMA-sjabloon voor de lege start → `server/src/domain/demo.ts`, `templates.ts`

## Phase 5: US3 – Applicaties beheren en verrijken (P1)
- [X] T021 [US3] CRUD met optimistic locking (409), soft delete + herstel, bulk → `server/src/domain/applications.ts`
- [X] T022 [US3] Generieke entiteiten (leveranciers, contracten, componenten, capabilities, organisatie, koppelingen, vrije velden, initiatieven) → `server/src/domain/entities.ts`
- [X] T023 [P] [US3] Register (zoeken, filters, sorteren, bulk), detail met tabs, nieuw met duplicaatwaarschuwing → `web/src/pages/Applications.tsx`, `ApplicationDetail.tsx`, `ApplicationNew.tsx`, `Entities.tsx`
- [X] T024 [US3] Command palette (Ctrl K) → `web/src/components/CommandPalette.tsx`

## Phase 6: US4 – Actualiteit via verificatie (P1)
- [X] T025 [US4] Kwaliteitsscore → `server/src/domain/scoring.ts` (test: `unit.test.ts`)
- [X] T026 [US4] Campagnes, takeninbox, "Klopt nog", eigenaar claimen/toewijzen → `server/src/domain/workflow.ts`, `web/src/pages/Tasks.tsx`, `Campaigns.tsx` (journey: `complete_task` ≤ 3 interacties, SC-002)

## Phase 7: US5 – Harmoniseren (P2)
- [X] T027 [US5] Overlap per capability, naamdubbelingen, besparing → `server/src/domain/insights.ts`, `web/src/pages/Harmonisation.tsx`
- [X] T028 [P] [US5] Capabilitymap, tech-radar → `Capabilities.tsx`, `TechRadar.tsx`

## Phase 8: US6 – Portfoliomanagement (P2)
- [X] T029 [US6] TIME-analyse (suggestie uit fit-scores, kwadrantgrafiek) → `TimeAnalysis.tsx`
- [X] T030 [P] [US6] Initiatieven + roadmap, kosten, contract-opzegalerts → `Initiatives.tsx`, `Costs.tsx`, `Dashboard.tsx`
- [X] T031 [US6] Impactanalyse (transitief, 3 stappen) → `GET /applications/:id/impact`

## Phase 9: US7 – Compliance (P2)
- [X] T032 [US7] BIO/NIS2, AVG, AI-register, open issues → `Compliance.tsx`, `insights.ts` (test: `isolation.test.ts` SC-005)

## Phase 10: US8 – AI-toegang via MCP (P1)
- [X] T033 [US8] Tool-registry (13 lees- en 2 voorsteltools) → `server/src/tools/registry.ts`
- [X] T034 [US8] MCP Streamable HTTP + PAT → `server/src/mcp/server.ts` (test: `mcp-oauth.test.ts`)
- [X] T035 [US8] OAuth 2.1 (DCR, PKCE, consent, refresh, revoke) → `server/src/oauth/routes.ts`, `web/src/pages/Consent.tsx` (test: `mcp-oauth.test.ts`)
- [X] T036 [US8] Wijzigingsvoorstellen + beoordelen → `Changes.tsx` (test: `mcp-oauth.test.ts`)
- [X] T037 [US8] AI-gateway (PII-redactie, metering) + in-app assistent → `server/src/ai/*`, `Assistant.tsx` (test: `assistant.test.ts`)

## Phase 11: US9 – SaaS- en tenantbeheer (P2)
- [X] T038 [US9] Instellingen: algemeen, leden, beveiliging, SSO, AI-koppelingen, AI-assistent, vrije velden, CES → `web/src/pages/settings/Settings.tsx`
- [X] T039 [US9] Platformbeheer (tenants, plannen, opschorten) → `server/src/routes/platform.ts`, `Platform.tsx`

## Phase 12: US10 – Meten van effort (P2)
- [X] T040 [US10] CES-microsurvey na kerntaken + rapportage → `wf.submitCes`, Instellingen → Gebruikerservaring
- [X] T041 [US10] UX-effortlus (frozen harness, keep/discard) → `research/autoresearch/ux/` (SC-003 proxy)

## Phase 13: Polish
- [X] T042 Route-smoke + axe (licht/donker) → `e2e/smoke.mjs` (SC-006: 110/110 schoon)
- [X] T043 13 UI-journeys met telling van interacties → `e2e/journeys.mjs`
- [X] T044 EN-vertaling + `npm run i18n:check` → `web/src/lib/en.ts`, `web/scripts/extract-i18n.mjs`
- [X] T045 Documentatie: plan, data-model, contracts, quickstart, README, CES-audit
- [ ] T046 Docker-image bouwen en verifiëren in CI (lokaal geblokkeerd door de Docker Hub-rate-limit; zie TODOS.md)
- [ ] T047 Echte CES ≥ 9 meten in een pilot (de microsurvey staat klaar; zie TODOS.md)

## Dependencies
Phase 2 blokkeert alles. US1 blokkeert de UI van de overige stories. US8 hangt af van US3 (data) en US1 (auth). De
stories US5 t/m US7 zijn onderling parallel uit te voeren.
