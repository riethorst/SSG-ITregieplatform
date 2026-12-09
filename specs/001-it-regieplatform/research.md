# Research: IT Regieplatform (Phase 0)

Dit document bundelt de beslissingen die de technische context in [plan.md](./plan.md) bepalen. Het product- en
marktonderzoek staat in `docs/research/` (gstack): office hours, markt en concurrentie, persona's/JTBD,
CEO-, design- en eng-review. De validatie via Karpathy-autoresearch staat in `docs/research/07` en
`research/autoresearch/`. Er staan geen `[NEEDS CLARIFICATION]`-punten meer open.

## Productbeslissingen (uit het gstack-onderzoek)

| Beslissing | Rationale | Verworpen alternatief |
|---|---|---|
| Wedge = **applicatieportfolio**, niet een volledige ITSM-CMDB | De pijn bij de doelgroep (gemeenten, overheid, mid-market) zit in "wat hebben we, wie is eigenaar, wat kost het, wat overlapt". Incident- en changemanagement hebben ze al | ServiceNow-achtige CMDB: te zwaar, faalt op adoptie |
| **Actualiteit is de kern**: kwaliteitsscore, verificatierondes, taak "Klopt nog" in één klik | Elke CMDB veroudert; uit de JTBD-analyse is dit de #1 reden van falen | Periodieke Excel-uitvraag |
| **Excel → register in minuten** (automatische mapping, preview, duplicaten) | De time-to-value bepaalt of een pilot overleeft (SC-001) | Handmatig invoeren |
| **MCP als eersteklas interface** | Medewerkers vragen het portfolio via Copilot, Claude of ChatGPT. AI-writes zijn voorstellen (human-in-the-loop) | Alleen een REST API |
| **Publieke-sector-fit**: GEMMA-sjabloon, BIO/NIS2, AVG-verwerkersovereenkomsten, Algoritmeregister-export | Differentiatie ten opzichte van generieke EA-tools | Generiek capabilitymodel |

## Technische beslissingen

De volledige tabel met faalscenario's staat in `docs/research/06-eng-review.md`. Hieronder staan de beslissingen
zoals ze gebouwd zijn, met de afwijkingen ten opzichte van dat plan.

| Onderwerp | Gebouwd | Afwijking van het plan en waarom |
|---|---|---|
| Multitenancy | Gedeelde DB + RLS (FORCE) op 18 tabellen; `withTenant()` met `SET LOCAL app.tenant_id`; rol `regie_app` NOBYPASSRLS | — |
| Data-access | `pg` + geparametriseerde SQL | — |
| Sessies | Opaque token, alleen de hash; idle- en absolute timeout | — |
| CSRF | SameSite=Lax + header `x-regie-csrf` | — |
| Brute-force | Globaal per IP, plus **login 5 per minuut per account+IP** | Strenger dan gepland (10/min/IP). Per account+IP voorkomt dat collega's achter dezelfde NAT elkaar blokkeren; dit is getest |
| SSO | OIDC (state, nonce, PKCE) en SAML (handtekening verplicht), JIT, domeinkoppeling, `enforce_sso`, verbindingstest | Mislukte SSO-pogingen worden ook geaudit (`sso_failed`), zodat de beheerder misconfiguratie ziet |
| MCP | Streamable HTTP, stateless, 15 tools uit één registry | — |
| OAuth 2.1 | DCR, PKCE S256, consent met tenantkeuze, refresh-rotatie, revoke | — |
| AI-gateway | Anthropic of OpenAI-compatible (Azure OpenAI, Mistral, Ollama); PII-redactie op invoer en toolresultaten; harde timeout; metering | — |
| Import | Automatische mapping, dry-run-preview, duplicaatbeleid skip/update/create | Een herhaalde rij binnen hetzelfde bestand wordt overgeslagen, met een waarschuwing (gevonden in de QA) |
| i18n | NL als brontaal; EN-woordenboek met `npm run i18n:check` in de build-gate | Servermeldingen (validatiefouten) zijn nog alleen Nederlands; zie TODOS.md |
| Frontend | React SPA vanaf dezelfde origin | — |

## Testaanpak

- **Integratie boven mocks** (constitution IV): de echte PostgreSQL, de MCP SDK-client, een echte OIDC-provider
  (`oidc-provider`) en een SAML-vervalsingstest. Alleen de LLM-provider is een nep-server.
- **UI**: route-smoke met axe-core in licht en donker, en 13 journeys die interacties en tijd meten.
- **UX-effortlus**: Karpathy-autoresearch toegepast op UX. Een bevroren meetharnas, één wijziging per experiment,
  keep/discard op `min_est_ces`, gelogd in `research/autoresearch/ux/results.tsv`.
