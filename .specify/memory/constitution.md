# IT Regieplatform Constitution

## Core Principles

### I. Tenant Isolation is Absolute (NON-NEGOTIABLE)
Elke tabel met klantdata heeft `tenant_id` en een Postgres Row Level Security-policy met `FORCE ROW LEVEL SECURITY`.
De applicatie verbindt met een databaserol zonder `BYPASSRLS`. Alle tenant-queries lopen via `withTenant()`. Elke
nieuwe tabel wordt toegevoegd aan de cross-tenant-isolatietest.

### II. Secure by Default
Inloggen met MFA (TOTP) en SSO (OIDC/SAML) per tenant. Wachtwoorden met scrypt. Sessietokens en API-tokens worden
alleen gehasht opgeslagen. Elke input wordt gevalideerd met zod. SQL is uitsluitend geparametriseerd. Secrets van
tenants worden versleuteld (AES-256-GCM). Elke mutatie wordt geaudit, met kanaal (ui/api/mcp/ai).

### III. One Tool Registry, Many Interfaces
Bedrijfslogica bestaat één keer (services/tools). REST, MCP en de in-app AI-assistent roepen dezelfde functies aan
met dezelfde schema's. AI-writes via MCP en de assistent zijn **voorstellen** die een mens goedkeurt
(AI.Backbone: human validation).

### IV. Test-First on Contracts, Integration over Mocks
Contracten (REST, MCP, OAuth, SSO) worden getest tegen een echte PostgreSQL en echte protocolclients (de MCP SDK-client
en een mock-IdP). Mocks alleen voor externe LLM-providers.

### V. Effortless UX (CES ≥ 9)
Elk scherm heeft een loading-, lege, fout- en succesterugkoppeling, één duidelijke primaire actie, toetsenbord-
toegankelijkheid en WCAG 2.2 AA (0 serious/critical axe-violations). Nederlands is de standaardtaal, Engels is
volledig beschikbaar. Effort wordt gemeten (in-app CES + UX-effortlus), niet aangenomen.

### VI. Simplicity & Anti-Abstraction
Maximaal 3 projecten (server, web, e2e). Geen ORM; leesbare SQL. Geen abstractie zonder een tweede gebruiker.
Bij gelijke waarde wint de kleinste oplossing.

### VII. Observability
Gestructureerde logging (pino) met request-id, `/healthz` en `/readyz`, en een audit-log per tenant dat zichtbaar is
in de UI.

## Additional Constraints

- **Stack**: Node 22, TypeScript, Fastify 5, PostgreSQL 16, React 19 + Vite, Tailwind CSS.
- **Compliance**: AVG (dataminimalisatie, export, verwijderen), BIO2/NIS2-velden, AI Act (AI-register,
  transparantie bij AI-features), EU-hosting mogelijk via Docker.
- **AI**: alle LLM-calls via de AI-gateway (provider-agnostisch, configureerbaar per tenant, PII-redactie, metering).

## Development Workflow

gstack-volgorde (office-hours → reviews → build → review → qa → ship) binnen de AI.Backbone-workflow
(`.backbone/workflow.yml`). Elke station-gate wordt aantoonbaar gehaald, en het bewijs staat in `.backbone/gates.md`.

## Governance

Deze constitution gaat boven andere praktijken. Een afwijking wordt vastgelegd in de Complexity Tracking van het
plan, met een reden.

**Version**: 1.0.0 | **Ratified**: 2026-12-09 | **Last Amended**: 2026-12-09
