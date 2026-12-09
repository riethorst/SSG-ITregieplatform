# IT Regieplatform

**De actuele bron van waarheid over je applicatielandschap: door mensen beheerd, door AI bevraagbaar.**

Een multitenant SaaS-CMDB voor applicatieportfoliomanagement, gebouwd voor de Nederlandse publieke sector en de
mid-market.

- **Register**: applicaties, leveranciers, contracten, technologie, capabilities (GEMMA-sjabloon), organisatie,
  koppelingen, vrije velden. Van Excel naar register in minuten (automatische kolommapping, voorbeeld, duplicaten).
- **Actueel houden**: datakwaliteitsscore, verificatierondes, takeninbox. Eigenaren bevestigen met één klik
  "Klopt nog".
- **Harmoniseren**: overlap per capability met indicatieve besparing, dubbelingen, tech-radar.
- **Portfolio**: TIME-analyse, initiatieven en roadmap, kosten, contract-opzegalerts, impactanalyse.
- **Compliance**: BIO/NIS2, AVG (verwerkersovereenkomsten), AI-register met Algoritmeregister-export.
- **AI-native**: een eigen **MCP-server** voor Claude, ChatGPT en Copilot (OAuth 2.1 of token). AI-wijzigingen zijn
  voorstellen die een mens goedkeurt. Een in-app assistent met dezelfde tools, provider naar keuze (ook soeverein/on-prem).
- **Veilig multitenant**: PostgreSQL Row Level Security op elke tabel; MFA (TOTP); SSO per tenant (OIDC en SAML)
  met JIT en domeinkoppeling; rollen; een audit-log met kanaal.
- **Toegankelijk**: NL/EN, donkere modus, command palette (Ctrl K), responsive, 0 serious/critical axe-violations.

## Snel starten

```bash
cp .env.example .env          # vul APP_SECRET in (openssl rand -hex 32)
docker compose up -d --build
docker compose exec app node server/dist/db/seed.js   # optioneel: demo-organisatie
```

Open http://localhost:3000. Lokaal ontwikkelen zonder Docker, de tests en het koppelen van MCP-clients staan in
[specs/001-it-regieplatform/quickstart.md](specs/001-it-regieplatform/quickstart.md).

## Deploy op Vercel (+ Neon)

Live: **https://it-regieplatform.vercel.app** (regio fra1).

- De SPA (`web/dist`) wordt via de CDN geserveerd. De Fastify-app (API, `/mcp`, OAuth, health) draait als één
  function (`api/index.mjs`). De routing staat in `vercel.json`.
- De build (`server/dist/db/setup.js`) maakt de RLS-rol `regie_app` aan, migreert via de unpooled Neon-URL en seedt
  de demo-organisatie als `SEED_PASSWORD` gezet is.
- Env: `DATABASE_URL`/`DATABASE_URL_UNPOOLED` (komen van de Neon-integratie), `APP_SECRET`, `APP_DB_PASSWORD`,
  `SEED_PASSWORD` (alle drie sensitive), `NODE_ENV=production`, `MIGRATE_ON_START=false`. `PUBLIC_URL` volgt
  automatisch uit `VERCEL_PROJECT_PRODUCTION_URL`. Zet `PUBLIC_URL` expliciet zodra er een eigen domein is.

## Scripts

| | |
|---|---|
| `npm run dev` | API (:3000) + Vite (:5173) |
| `npm run build` / `npm start` | Productiebuild / starten |
| `npm run migrate` / `npm run seed` | Database migreren / demo-tenant (`admin@regie.local` / `Welkom-regie-2026`) |
| `npm run typecheck` | Server + web |
| `npm test` | 81 integratietests (vitest, echte PostgreSQL, echte OIDC-provider en MCP-client) |
| `npm run e2e` | Route-smoke (alle routes × licht/donker × axe) + 13 UI-journeys (vereist een draaiende app) |
| `npm run ux:measure` | UX-effortlus: geschatte CES per taak en scherm |
| `npm run -w web i18n:check` | Controleert of elke UI-tekst een Engelse vertaling heeft |

## MCP koppelen

Server-URL: `https://<jouw-host>/mcp`. Claude en ChatGPT registreren zichzelf via OAuth (DCR + PKCE). Voor Copilot
of scripts maak je een token aan via **Instellingen → AI-koppelingen** (`Authorization: Bearer rp_pat_…`).
Tools en scopes: [contracts/mcp.md](specs/001-it-regieplatform/contracts/mcp.md).

## Documentatie

| Map | Inhoud |
|---|---|
| `docs/research/` | Onderzoek volgens gstack: office hours, markt, persona's/JTBD, CEO-, design- en eng-review, autoresearch-validatie |
| `research/autoresearch/` | Karpathy-autoresearch: scopelus (PMF-proxy) en UX-effortlus, met `results.tsv` |
| `specs/001-it-regieplatform/` | Spec Kit: spec, plan, research, data-model, contracts, quickstart, tasks |
| `.specify/memory/constitution.md` | Constitution (de 5 niet-onderhandelbare principes) |
| `.backbone/` | AI.Backbone-harnas: workflow, skills per station, quality gates met bewijs |
| `docs/qa/ces-audit.md` | CES-audit: KLM-ideaalwaarden, proxyresultaten, heuristische review, pilotmeting |
| `TODOS.md` | Open punten |

## Architectuur

Eén Node 22/TypeScript-proces (Fastify) serveert de REST API, `/mcp`, de OAuth-endpoints en de React-SPA. Het
verbindt met PostgreSQL 16 via twee rollen: de eigenaar (migraties, auth) en `regie_app` (tenantdata, altijd onder
RLS). Details: [plan.md](specs/001-it-regieplatform/plan.md).
