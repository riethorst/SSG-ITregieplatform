# Implementation Plan: IT Regieplatform

**Branch**: `claude/busy-maxwell-4itu7x` | **Spec**: [spec.md](./spec.md) | **Constitution**: [.specify/memory/constitution.md](../../.specify/memory/constitution.md)

## Summary

Een multitenant SaaS-CMDB voor applicatieportfoliomanagement ("IT Regieplatform"). De kern is een applicatieregister
dat van Excel naar een levend register gaat via import, verificatierondes en een datakwaliteitsscore. Daarbovenop
komen harmonisatie (overlap per capability, dubbelingen, tech-radar), portfolio (TIME, initiatieven, roadmap, kosten,
contracten) en compliance (BIO/NIS2, AVG, AI-register). AI-toegang loopt via een eigen MCP-server met OAuth 2.1, en een
in-app assistent gebruikt dezelfde tool-registry. Eén Node/TypeScript-proces serveert API, MCP en de SPA. PostgreSQL
Row Level Security dwingt tenantisolatie af.

## Technical Context

| | |
|---|---|
| **Language/Version** | TypeScript 5, Node.js 22 |
| **Backend** | Fastify 5, zod 4, `pg`, `@modelcontextprotocol/sdk` (Streamable HTTP, stateless), `openid-client` 6, `@node-saml/node-saml` 5, `@fastify/rate-limit` |
| **Frontend** | React 19, Vite, React Router 7, TanStack Query 5, Tailwind CSS, lucide-react, recharts |
| **Storage** | PostgreSQL 16 met RLS (`FORCE ROW LEVEL SECURITY`), aparte runtime-rol `regie_app` zonder `BYPASSRLS` |
| **Testing** | Vitest-integratietests tegen een echte database (`regie_test`); een echte OIDC-provider (`oidc-provider`), de MCP SDK-client en een nep-LLM-provider. Playwright + axe-core voor de route-smoke; Playwright-journeys met telling van interacties (UX-lus) |
| **Target Platform** | Linux-container (Docker, `node:22-alpine`); elke PaaS met PostgreSQL |
| **Project Type** | Web application (server + web, npm workspaces) |
| **Performance Goals** | Elk scherm < 2 s geladen; import van 100 applicaties < 60 s machinetijd (SC-001) |
| **Constraints** | Geen secrets in de repo; PII-redactie vóór elke LLM-call; elke mutatie geaudit met kanaal |
| **Scale/Scope** | 1–5.000 applicaties per tenant; honderden tenants per instantie; 34 routes (24 paginacomponenten) |

## Constitution Check

| Principe | Hoe | Bewijs |
|---|---|---|
| I. Tenant Isolation | RLS op alle 18 tenanttabellen, `withTenant()` zet `app.tenant_id` per transactie, runtime-rol zonder BYPASSRLS | `server/test/isolation.test.ts` (elke tabel, rolprivileges) |
| II. Secure by Default | scrypt, TOTP + herstelcodes, gehashte sessie-, PAT- en OAuth-tokens, AES-256-GCM voor secrets, CSRF-header, rate limit per account+IP, audit | `auth.test.ts`, `sso.test.ts`, `tenant.test.ts` (CSRF) |
| III. One Tool Registry | `server/src/tools/registry.ts` wordt gebruikt door MCP (`mcp/server.ts`) en de assistent (`ai/assistant.ts`); AI-writes zijn change requests | `mcp-oauth.test.ts`, `assistant.test.ts` |
| IV. Test-first op contracten | REST, MCP, OAuth (DCR+PKCE), OIDC en SAML getest tegen echte clients en een echte DB | 81 vitest-tests |
| V. Effortless UX | Lege, laad-, fout- en succesterugkoppeling op elk scherm; axe 0 serious/critical; UX-effortlus | `e2e/smoke.mjs`, `research/autoresearch/ux/results.tsv` |

**Resultaat**: PASS. Er zijn geen afwijkingen die in Complexity Tracking verantwoord moeten worden.

## Project Structure

```text
specs/001-it-regieplatform/   spec.md, plan.md, research.md, data-model.md, contracts/, quickstart.md, tasks.md
server/
  src/
    app.ts            Fastify-app: security headers, cookies, rate limit, static SPA, routes
    config.ts         env-validatie (zod)
    auth/             wachtwoord/MFA/sessies (routes.ts, session.ts), SSO OIDC+SAML (sso.ts), PAT's (tokens.ts)
    oauth/            OAuth 2.1 authorization server voor MCP (DCR, PKCE, consent, revoke)
    mcp/              MCP Streamable HTTP endpoint (/mcp)
    tools/registry.ts één tool-registry (lezen + voorstellen) voor MCP en assistent
    ai/               gateway (Anthropic / OpenAI-compatible, PII-redactie, metering), assistent-loop
    domain/           applicaties, entiteiten, import/export, inzichten, scoring, workflow, audit, tenants, demo
    routes/           tenant-API (/api/t/:slug/*), platform-API
    db/               pool + withTenant, migraties (SQL), seed
  test/               vitest-integratiesuites
web/src/
  pages/              24 paginacomponenten / 34 routes (register, structuur, harmonisatie, portfolio, regie, instellingen, platform)
  components/         Layout, CommandPalette, ui.tsx (designsysteem), charts.tsx
  lib/                api-client (CSRF), sessie/tenant-context, i18n (NL bron, EN-woordenboek)
e2e/                  smoke.mjs (alle routes × licht/donker × axe), journeys.mjs (13 taken, interacties)
research/             gstack-onderzoek, autoresearch-scope- en UX-lussen
.backbone/            AI.Backbone-harnas: workflow, skills, gates
deploy/, Dockerfile, docker-compose.yml
```

**Structure Decision**: een web application met twee workspaces. Eén deploybaar proces houdt de operatie eenvoudig
voor een SaaS in de vroege fase; MCP, OAuth en SPA delen dezelfde origin, zodat cookies en de OAuth-issuer eenduidig zijn.

## Belangrijke ontwerpbeslissingen

Uitgebreid in [research.md](./research.md).

1. **RLS in plaats van een schema per tenant**: één migratiepad en goedkope tenants; isolatie wordt bewezen per tabel.
2. **MCP stateless (Streamable HTTP, JSON-respons)**: schaalt horizontaal zonder sticky sessions.
3. **AI-writes zijn voorstellen**: `propose_*`-tools maken change requests aan, en een editor keurt die goed.
4. **De verificatielus is het product**: de datakwaliteitsscore, campagnes en takeninbox met "Klopt nog" in één
   klik. Dit volgt uit het gstack-onderzoek: actualiteit is het kernprobleem van elke CMDB.
5. **Nederlands als brontaal**: `t('NL')` met een EN-woordenboek. De doelgroep is primair de Nederlandse publieke sector.

## Complexity Tracking

Geen.
