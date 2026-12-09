# TODOS

Open punten na v1. Ze zijn geordend op wat de pilot nodig heeft.

## Voor de pilot (blokkerend voor "klaar voor klanten")

- [ ] **Docker-image verifiëren in CI.** De multi-stage `Dockerfile` en `docker-compose.yml` staan klaar. `npm run build`
  + `node dist/index.js` zijn lokaal geverifieerd. De `docker build` zelf kon in de bouwomgeving niet afgerond worden:
  Docker Hub gaf HTTP 429 (pull-rate-limit). Actie: een GitHub Actions-workflow die het image bouwt, start en
  `/readyz` controleert.
- [ ] **Echte CES meten.** De microsurvey en rapportage zijn gebouwd. Doel: gemiddeld ≥ 9 bij n ≥ 20 per kerntaak in
  een pilot met 2–3 gemeenten (zie `docs/qa/ces-audit.md`). De huidige 10,00 is een proxy.
- [ ] **Product-market fit valideren in de markt.** Het onderzoek en de autoresearch-scopelus bewijzen de beste scope
  gegeven het onderzoeksbewijs, niet de betalingsbereidheid. Doorloop de KILL/CONTINUE-lijn uit `docs/research/01`:
  vóór 15 januari 2027 demo's met 5 informatiemanagers (eigen Excel, zonder hulp). CONTINUE als vóór 1 maart 2027
  ≥ 2 organisaties een betaalde pilot of getekende intentie met prijs hebben **en** ≥ 40% "zeer teleurgesteld" (Sean
  Ellis). Anders KILL of PIVOT naar MCP-first voor MSP's.
- [ ] **SMTP-adapter** voor uitnodigingen en taakherinneringen. Nu verlopen die in de app, met een kopieerbare link.
- [ ] **Productie-hardening**: backups/PITR, logshipping met request-id, monitoring op `/readyz`, en een secret
  manager voor `APP_SECRET`.

## Kwaliteit

- [ ] Servermeldingen (validatiefouten) volgen de taal van de gebruiker. Nu alleen Nederlands; de UI is NL/EN.
- [ ] Facturatie (Stripe/Mollie) koppelen aan de plannen free/pro/enterprise. Nu is een plan een tenant-instelling.
- [ ] Een rate limit per tenant op `/mcp` (naast de globale limiet per IP).
- [ ] Penetratietest door een derde partij vóór de eerste productietenant.

## Bewust niet in v1 (CEO-review)

- ITSM- en discovery-connectors (TOPdesk, ServiceNow, Entra ID). REST en MCP zijn het integratiepunt.
- ArchiMate/AMEFF-export.
- Een volledige grafische netwerkvisualisatie. Per applicatie is er wel een impact- en koppelingenweergave.
