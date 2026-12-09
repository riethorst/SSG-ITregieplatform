# Contract: REST API

**Implementatie**: `server/src/routes/tenant.ts`, `server/src/routes/platform.ts`, `server/src/auth/routes.ts`
**Tests**: `server/test/tenant.test.ts`, `auth.test.ts`, `sso.test.ts`

## Conventies

- **JSON** in en uit. Validatie met zod. Fouten hebben de vorm `{ error: string, message: string, details? }`, met
  een Nederlandstalige `message` die geschikt is om aan gebruikers te tonen.
- **Authenticatie**:
  - sessiecookie (`HttpOnly`, `Secure` in productie, `SameSite=Lax`);
  - of `Authorization: Bearer rp_pat_…` (PAT, gebonden aan één tenant; FR-018).
- **CSRF**: muterende requests met een cookie vereisen de header `x-regie-csrf: 1`. Requests met een bearer-token zijn
  vrijgesteld.
- **Rollen**: viewer < editor < admin < owner. Lezen mag iedereen met een lidmaatschap. Muteren vereist editor;
  `/admin/*` vereist admin.
- **Concurrency**: `PATCH /applications/:id` met `version` geeft `409` bij een verouderde versie.
- **Rate limit**: globaal per IP. `POST /api/auth/login` max. 5 per minuut per account+IP → `429` met "Te veel pogingen…".
- **Statuscodes**: 400 validatie, 401 niet ingelogd, 403 geen rechten of MFA vereist, 404 niet gevonden (ook bij
  andermans tenant; bestaan wordt niet gelekt), 409 conflict, 429 te veel requests.

## Auth en account (`/api/auth`)

| Methode | Pad | Doel |
|---|---|---|
| POST | `/signup` | Account + eerste tenant (eigenaar) |
| POST | `/discover` | E-mail → SSO-provider van de tenant (domeinkoppeling) of wachtwoord |
| POST | `/login` | Wachtwoord. Met MFA ontstaat een sessie met `mfaPending` |
| POST | `/mfa/verify` | TOTP- of herstelcode → volledige sessie |
| POST | `/mfa/setup`, `/mfa/enable`, `/mfa/disable`, `/mfa/recovery-codes` | MFA beheren |
| GET/PATCH | `/me` | Profiel, taal, thema, tenants met rol |
| POST | `/password` | Wachtwoord wijzigen (huidige vereist) |
| GET/DELETE | `/sessions[/:id]` | Actieve sessies bekijken of beëindigen |
| POST | `/logout` | Uitloggen |
| POST | `/tenants` | Extra organisatie aanmaken |
| GET/POST | `/invitations/:token[/accept]` | Uitnodiging bekijken of accepteren |
| GET | `/sso/:id/start` | Start de OIDC- of SAML-login |
| GET | `/sso/oidc/callback` | OIDC-callback (state, nonce, PKCE) |
| POST | `/sso/saml/:id/acs` | SAML Assertion Consumer Service (handtekening verplicht) |
| GET | `/sso/saml/:id/metadata` | SP-metadata voor de IdP |

## Tenant (`/api/t/:slug`)

| Methode | Pad | Doel | Rol |
|---|---|---|---|
| GET | `/context` | Tenant, rol, instellingen voor de UI | viewer |
| GET | `/dashboard` | Kerncijfers, aandachtspunten | viewer |
| GET/POST | `/applications` | Lijst (zoeken, filters, sortering, paginering) / aanmaken | viewer / editor |
| GET | `/applications/similar?name=` | Duplicaatcheck tijdens het typen | viewer |
| GET/PATCH/DELETE | `/applications/:id` | Details / bijwerken (met `version`) / soft delete | viewer / editor |
| POST | `/applications/:id/verify` | "Klopt nog" (rondt open verificatietaken af) | editor |
| POST | `/applications/:id/restore` | Herstel na verwijderen | editor |
| GET | `/applications/:id/impact`, `/applications/:id/audit` | Impactanalyse, historie | viewer |
| POST | `/applications/bulk` | Bulk bijwerken, verifiëren of verwijderen (max. 500) | editor |
| GET/POST/PATCH/DELETE | `/e/:kind[/:id]` | Generieke entiteiten: `vendors`, `contracts`, `components`, `capabilities`, `org_units`, `relations`, `custom_fields`, `initiatives` | viewer / editor (custom_fields: admin) |
| POST | `/capabilities/template` | GEMMA-sjabloon laden | editor |
| GET | `/capability-map`, `/harmonisation`, `/lifecycle`, `/costs`, `/compliance` | Inzichten | viewer |
| POST | `/import/automap`, `/import` | CSV/Excel-mapping en import (`dryRun`, `duplicates: skip/update/create`) | editor |
| GET | `/export?format=csv\|json` | Export | viewer |
| GET / POST | `/campaigns`, `/campaigns/:id/close` | Verificatierondes: lijst / starten, sluiten | viewer / admin |
| GET | `/tasks` | Takeninbox (`mine`, `status`) | viewer |
| POST | `/tasks/:id/status` | Taak afronden of overslaan | toegewezene, anders admin |
| GET / POST | `/change-requests`, `/change-requests/:id/decide` | Wijzigingsvoorstellen: lijst en indienen / beoordelen | viewer / editor |
| POST | `/assistant` | AI-assistent (dezelfde tool-registry als MCP) | viewer |
| GET | `/audit` | Audit-log (bewust transparant voor alle leden; filter op kanaal) | viewer |
| POST, GET | `/ces`, `/ces/due` | CES-microsurvey indienen / wanneer tonen | viewer |
| GET | `/ces` | CES-rapportage | admin |
| POST | `/demo-data` | Demodata laden in een lege tenant | admin |
| GET/PATCH | `/admin/settings` | Naam, MFA-beleid, AI-provider (sleutel versleuteld) | admin |
| GET/PATCH/DELETE | `/admin/members[/:userId]`, POST `/admin/members/:userId/reset-mfa` | Leden en rollen | admin |
| POST/DELETE | `/admin/invitations[/:id]` | Uitnodigingen (kopieerbare link) | admin |
| GET/POST/PATCH/DELETE | `/admin/sso[/:id]`, POST `/admin/sso/:id/test` | SSO-providers (OIDC/SAML), test de verbinding | admin |
| GET/POST/DELETE | `/admin/tokens[/:id]` | Personal access tokens | admin |
| DELETE | `/admin/oauth/:clientId` | AI-koppeling intrekken | admin |
| GET | `/admin/ai-usage` | AI-gebruik en -redacties | admin |

## Platform (`/api/platform`, alleen platformbeheerder)

| Methode | Pad | Doel |
|---|---|---|
| GET | `/stats` | Tenants, gebruikers, applicaties, AI-gebruik |
| GET/POST | `/tenants` | Tenants zoeken of aanmaken |
| PATCH | `/tenants/:id` | Plan, status (opschorten) |

## Gezondheid

`GET /healthz` (proces) en `GET /readyz` (database bereikbaar). Beide worden gebruikt door de Docker-HEALTHCHECK.
