# 04 — gstack `/plan-ceo-review`

**Gekozen modus: SELECTIVE EXPANSION.** De kern is door autoresearch gevalideerd (pmf_score 0,916 binnen
120 bouwpunten; alle zes persona's halen de Ellis-proxy). Uitbreidingen worden per stuk beoordeeld op kans,
moeite en risico. Uitbreidingen die geaccepteerd zijn, horen bij de scope; afgewezen uitbreidingen staan onder
"NOT in scope". **[BESLUIT, te bevestigen]**: de opdrachtgever vroeg om "alle schermen van alle aspecten",
daarom is selectief uitgebreid en niet gereduceerd.

## 0A Premise challenge — "What is this product actually for?"

> **Het IT Regieplatform is de betrouwbare, actuele bron van waarheid over het applicatielandschap. Mensen
> beheren die bron en AI-assistenten bevragen hem.**

Het product is geen ITSM-tool, geen discovery-scanner en geen ArchiMate-modelleertool. Het is het **register +
regie-instrument** dat die tools voedt en bovenop ze stuurt.

## 0C Dream state

```
NU (Excel, 12 mnd oud)  ──►  DIT PLAN (v1)                                  ──►  12-MAANDEN-IDEAAL
- 1 persoon weet alles      - Import in 10 min, kwaliteitsscore              - Auto-sync (Entra-apps, TOPdesk,
- geen eigenaren            - Eigenaren verifiëren per kwartaal (1 klik)        softwarecatalogus) houdt register vers
- audits = handwerk         - Harmonisatie: overlap per capability           - AI-agent stelt TIME-besluiten voor,
- AI weet niets             - Portfolio: TIME, initiatieven, roadmap            mens keurt goed (Backbone-gate)
                            - Compliance: BIO/NIS2, AVG, AI Act              - Benchmark tussen tenants (anoniem)
                            - MCP read + governed write; tenant-SSO/MFA
```

## 0D/0G Expansies (per item gedisponeerd)

| Kandidaat | Kans | Moeite | Besluit |
|---|---|---|---|
| Compliance-overzicht (BIO/AVG/AI) | CISO-export zonder handwerk | 4 | **ACCEPT** |
| GEMMA-capability-template | Gemeenten zijn de beachhead | 3 | **ACCEPT** |
| Contract-alerts (opzegtermijn) | Controller-pijn J18 | 3 | **ACCEPT** |
| Kostenanalyse | Besparingsverhaal voor de buyer | 4 | **ACCEPT** |
| MCP governed write (voorstel → goedkeuring) | Onderscheidend t.o.v. LeanIX/ServiceNow (alleen read) | 4 | **ACCEPT** |
| MCP OAuth 2.1 (DCR + PKCE) | Nodig voor ChatGPT/Claude-connectors en Copilot Studio | 6 | **ACCEPT** |
| REST API + CSV/JSON-export | Integratie (J24) | 5 | **ACCEPT** |
| Vrije velden per tenant | Elke organisatie heeft eigen attributen | 4 | **ACCEPT** |
| Organisatie-eenheden | Structureren | 3 | **ACCEPT** |
| Technologiecomponenten + tech-radar + EoL | Harmonisatie van standaarden (J11) | 8 | **ACCEPT** |
| Roadmap-weergave | Portfolio | 4 | **ACCEPT** |
| AI-assistent in-app (via AI-gateway) | Wow-moment; werkt alleen als een tenant een provider configureert | 6 | **ACCEPT (feature-flag)** |
| Import met slimme kolommapping | CES voor de import | 5 | **ACCEPT (heuristisch, geen LLM nodig)** |
| In-app CES-meting | Nodig om PMF/CES écht te bewijzen | 3 | **ACCEPT (kern!)** |
| ITSM/discovery-connectors (TOPdesk, ServiceNow, Entra) | Actualiteit | 14 | **NOT in scope v1**: API/MCP is het integratiepunt |
| Grafische netwerkvisualisatie | Mooi, maar lage jobs-dekking (autoresearch: 0,15) | 8 | **Gedeeltelijk**: lichte afhankelijkheidsweergave per applicatie |
| ArchiMate/AMEFF-export | Bizzdesign/BlueDolphin-gebruikers | 5 | **NOT in scope v1** |
| Algoritmeregister-export | AI Act | 2 | **ACCEPT** (CSV-export van AI-register) |

## Prime directives — toegepast

1. **Zero silent failures**: elke API-fout heeft een code, een vertaalde melding en een log met request-id.
2. **Edge cases**: dubbelklik (idempotente create via disabled-state), lege staten met primaire actie, lange namen
   (truncatie + title), trage verbinding (skeletons), stale state (optimistic locking via `version`-kolom).
3. **Observability**: gestructureerde logs (pino), `/healthz`, `/readyz`, en een audit-log per tenant.
4. **Elke deferral** staat in `TODOS.md`.

## NOT in scope (v1)

Discovery-agents/scanners, ITSM-incidentbeheer, ArchiMate-modellering, billing/Stripe-integratie
(planbeheer wel, betaling niet), mobiele native app (wel responsive web).
