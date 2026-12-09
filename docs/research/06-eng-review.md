# 06 — gstack `/plan-eng-review`

## Architectuur (vastgezet)

```
 Browser (React SPA, NL/EN)          AI-clients (Claude, ChatGPT, Copilot Studio)
        │ cookie-sessie + CSRF-header          │ Bearer (PAT of OAuth 2.1 access token)
        ▼                                      ▼
 ┌───────────────────────────── Fastify (Node 22, TypeScript) ─────────────────────────────┐
 │ /api/auth/*  login · MFA (TOTP) · SSO (OIDC/SAML per tenant) · sessies                   │
 │ /api/t/:slug/*  REST per tenant ──┐                                                      │
 │ /mcp  (Streamable HTTP) ──────────┼──► Tool-registry (één bron: REST, MCP én AI-assistent)│
 │ /oauth/* + /.well-known/*         │        │                                             │
 │ AI-gateway (provider-agnostisch, guardrails, metering) ◄─┘                               │
 └───────────────┬──────────────────────────────────────────────────────────────────────────┘
                 │ BEGIN; SET LOCAL app.tenant_id = $1; … COMMIT   (rol regie_app, NOBYPASSRLS)
                 ▼
        PostgreSQL 16 — Row Level Security op ELKE tenant-tabel (FORCE RLS)
```

## Beslissingen

| Onderwerp | Keuze | Reden / alternatief afgewezen |
|---|---|---|
| Multitenancy | Gedeelde database, `tenant_id` + **Postgres RLS (FORCE)**, app draait als rol zonder BYPASSRLS | Een schema per tenant geeft migratie-pijn bij 1000+ tenants. Alleen filteren in de app is te foutgevoelig: RLS is defense in depth. |
| Data-access | `pg` + handgeschreven SQL via een kleine helper | spec-kit anti-abstraction: geen ORM-magie, en SQL is reviewbaar |
| Validatie | zod op elke input (REST, MCP en AI-tools delen schema's) | één bron |
| Wachtwoorden | Node `crypto.scrypt` (N=16384), constant-time compare | geen native dependency |
| MFA | TOTP (RFC 6238) + 10 recovery codes (gehasht); policy per tenant `require_mfa` | — |
| SSO | OIDC (authorization code + PKCE, `openid-client`) en SAML 2.0 (`@node-saml/node-saml`), per tenant, met JIT-provisioning, domeinkoppeling (home-realm discovery) en `enforce_sso` | Entra ID, Okta, Google, ADFS en Keycloak |
| Sessies | Opaque token (32 bytes), alleen de SHA-256-hash in de DB; cookie httpOnly, SameSite=Lax, Secure in productie; 12 uur idle / 7 dagen absoluut | JWT afgewezen: niet intrekbaar |
| CSRF | SameSite=Lax + verplichte header `X-Regie-CSRF` op muterende requests | — |
| MCP | `@modelcontextprotocol/sdk`, Streamable HTTP, stateless; scopes `read`/`write`; writes worden **voorstellen** (change requests) die een mens goedkeurt (AI.Backbone-gate) | — |
| OAuth | Authorization server in de app: DCR (RFC 7591), PKCE S256 verplicht, tokens gehasht, consent-scherm met tenantkeuze | Claude/ChatGPT-connectors vereisen OAuth |
| Optimistic locking | `version`-kolom; update met `WHERE version = $n`, anders 409 | stale state |
| Soft delete | `deleted_at` + undo | herstelbaar |
| Audit | trigger-vrije app-audit: elke mutatie → `audit_log` (actor, via ui/api/mcp/ai, diff) | — |
| Rate limiting | `@fastify/rate-limit` op auth-endpoints (10/min/IP) | brute force |
| Secrets van tenants | AES-256-GCM met de `APP_SECRET`-afgeleide sleutel (OIDC client secret, AI API key) | — |

## Faalscenario's (error/rescue map)

| Faalklasse | Trigger | Afhandeling | Gebruiker ziet | Test |
|---|---|---|---|---|
| Tenantlek | Bug in query zonder tenantfilter | RLS geeft 0 rijen | niets van een ander | `rls.test.ts`: cross-tenant read/write faalt |
| Stale update | Twee editors tegelijk | 409 `VERSION_CONFLICT` | "Iemand anders heeft dit gewijzigd — herladen?" | api-test |
| SSO-misconfig | Verkeerde issuer/cert | Foutpagina met correlatie-id; admin ziet een "test verbinding"-resultaat | begrijpelijke melding | sso-test (mock IdP) |
| Verloren MFA-device | — | Recovery code; admin kan MFA resetten (geaudit) | flow | auth-test |
| Brute force | Veel logins | Rate limit 429 + vertraging | "Te veel pogingen" | auth-test |
| Import met fouten | Kapotte CSV-regels | Per-rij validatie, preview, gedeeltelijk importeren | rij-fouten in de preview | import-test |
| MCP-token gelekt | — | Token intrekbaar, scope-beperkt, last-used zichtbaar | — | mcp-test |
| AI-provider down | Timeout | 20 s timeout, nette melding, de app blijft werken | "AI tijdelijk niet beschikbaar" | gateway-unit |
| PII naar LLM | Gebruikersvraag met e-mail/BSN | Guardrail-redactie vóór verzending | — | guardrail-unit |

## Testplan (wordt door `/qa` gebruikt)

1. **Unit**: scoring (kwaliteit, TIME), duplicaatdetectie, TOTP, wachtwoordhash, guardrails, CSV-mapping.
2. **Integratie (echte Postgres)**: auth (login/MFA/recovery/lockout), RLS-isolatie, CRUD per entiteit, import,
   verificatie, MCP-tools (via de SDK-client), OAuth-flow (DCR → authorize → token → MCP-call), OIDC-SSO (mock IdP).
3. **E2E (Playwright + axe)**: elke route laadt zonder console-errors en met 0 serious/critical a11y-violations;
   de kernjourneys (onboarding, import, verificatie, TIME, compliance-export, MFA-setup).
4. **Effort-lus**: zie 07.
