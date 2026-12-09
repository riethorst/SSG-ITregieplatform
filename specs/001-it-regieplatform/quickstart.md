# Quickstart: IT Regieplatform

## A. Lokaal ontwikkelen

Vereisten: Node.js 22 en PostgreSQL 16.

```bash
# 1. Database en rollen (eenmalig)
createuser -s regie && createdb -O regie regie
psql -d regie -c "ALTER ROLE regie PASSWORD 'regie'"
psql -d regie -f deploy/init-db.sql          # runtime-rol regie_app (NOBYPASSRLS)

# 2. Configuratie
cp .env.example .env                         # vul APP_SECRET in: openssl rand -hex 32; zet NODE_ENV=development

# 3. Installeren, migreren, demodata
npm install
npm run migrate
npm run seed                                 # admin@regie.local / Welkom-regie-2026 → /t/gemeente-demo

# 4. Starten (API :3000, Vite :5173 met proxy)
npm run dev
```

Open http://localhost:5173, log in met het seed-account en richt MFA in via **Account → Beveiliging**.

## B. Docker (één host)

```bash
cp .env.example .env    # APP_SECRET, PUBLIC_URL (https-adres achter je proxy)
docker compose up -d --build
docker compose exec app node server/dist/db/seed.js   # optioneel: platformbeheerder + demotenant (zet SEED_EMAIL/SEED_PASSWORD)
```

Migraties draaien bij het starten (`MIGRATE_ON_START=true`). Zet in productie een TLS-terminerende proxy voor de app.
SSO-callbacks, SAML-metadata en de MCP OAuth-issuer gebruiken `PUBLIC_URL`.

## C. Tests

```bash
npm test                 # 81 integratietests (vitest) tegen database regie_test (wordt aangemaakt)
npm run build && npm start &
npm run e2e              # route-smoke (alle routes × licht/donker × axe) + 13 UI-journeys
npm run ux:measure       # UX-effortlus: geschatte CES per taak en per scherm
```

## D. Valideren van de kernscenario's

| Scenario | Stappen | Verwacht |
|---|---|---|
| US1 Inloggen + MFA | Account → MFA instellen → uitloggen → inloggen | Code gevraagd; herstelcodes werken eenmalig |
| US1 SSO | Instellingen → SSO → OIDC toevoegen (issuer, client-ID/secret) → **Test verbinding** → domein koppelen | Inlogscherm stuurt gebruikers van dat domein door naar de IdP; JIT-account met standaardrol |
| US2 Import | Importeren → Excel/CSV → kolommen worden automatisch gekoppeld → voorbeeld → importeren | Register gevuld, kwaliteitsscore per applicatie |
| US4 Verificatie | Verificatie → ronde starten → (als eigenaar) Mijn taken → **Klopt nog** | Taak afgerond in ≤ 3 interacties, score stijgt |
| US5 Harmoniseren | Overlap & dubbelingen | Overlap per capability met besparingsindicatie |
| US8 MCP | Instellingen → AI-koppelingen | Zie hieronder |

## E. MCP koppelen

**Claude (claude.ai / Desktop)**: Instellingen → Connectors → *Add custom connector* → URL `https://<host>/mcp`.
Claude registreert zichzelf (DCR). Je logt in, kiest de organisatie en geeft toestemming.

**ChatGPT** (connectors / developer mode): voeg een MCP-server toe met URL `https://<host>/mcp` en OAuth-authenticatie.

**GitHub Copilot (VS Code)**: `.vscode/mcp.json`:
```json
{ "servers": { "regieplatform": { "type": "http", "url": "https://<host>/mcp" } } }
```
Copilot start de OAuth-flow bij de eerste call. Gebruik voor clients zonder OAuth een personal access token:
`"headers": { "Authorization": "Bearer rp_pat_…" }`.

Testvraag: *"Welke applicaties verwerken persoonsgegevens zonder verwerkersovereenkomst?"* Het antwoord moet
overeenkomen met **Compliance → Open issues**.
