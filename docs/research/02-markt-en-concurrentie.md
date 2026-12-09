# 02 — Markt & concurrentie (gstack Phase 2.75 landscape)

Desk research, december 2026. Prijzen zijn indicatief en komen van derden.

## Concurrenten

| Speler | Sterk | Klachten (reviews) | Prijsindicatie | MCP |
|---|---|---|---|---|
| **SAP LeanIX** | UI, fact-sheet-model, TIME-content, SAP-integratie | veel handmatig onderhoud, zwakke discovery, syncs (ServiceNow/Confluence) vragen handwerk, complex datamodel, onvoorspelbare prijs | per applicatie; ~$91k/jr bij 300 apps | ja, GA; OAuth, read; write aangekondigd |
| **ServiceNow CMDB/APM** | platform (CMDB+discovery+ITSM+SPM) | verwarrende licenties, duur, steile leercurve, APM "extremely frustrating", verouderde en dubbele CI's | enterprise, hoog | ja, CMDB MCP (read-only) |
| **Ardoq** (NO) | graaf, flexibel metamodel | vergt EA-volwassenheid | ~$60k/jr; EA-tools $50–100k voor 200–500 apps | niet gevonden |
| **Bizzdesign** (NL) | ArchiMate-modellering | alleen leesbaar voor architecten (casus Haarlemmermeer) | enterprise | onbekend |
| **BlueDolphin** (ex-ValueBlue, NL) | ~100 orgs incl. gemeenten, Gartner MQ | EA-tool, architectfocus | enterprise | onbekend |
| **Lansweeper** | discovery, assets | geen APM/portfolio | $239–529/mnd, enterprise ~$90k/jr | — |
| **TOPdesk / Atlassian Assets** | ITSM + assets, al aanwezig bij gemeenten | zwakke APM-laag | per agent | — |
| **i-doit / Snipe-IT** | goedkoop, self-hosted | beperkt APM, geen portfolio-analytics | open source / open core | — |
| **Excel + SharePoint** (de echte concurrent) | gratis, flexibel | verouderd, geen eigenaarschap, geen audit-trail | "gratis" | — |

## Jobs-to-be-done uit de markt (gerangschikt op frequentie van pijn)

1. **Datakwaliteit en actualiteit.** De klacht nummer 1 bij alle leveranciers: handmatige invoer, dubbele en
   verouderde records. ServiceNow markeert een CI standaard als verouderd na 60 dagen.
2. **Eigenaarschap.** Per applicatie een business-owner, een technisch eigenaar en een leverancierscontact, plus
   periodieke attestatie.
3. **Rationalisatie (Gartner TIME).** Business value tegen technical fit afzetten. TIME moet gekoppeld zijn aan
   acties (uitfaseerplan, eigenaar-akkoord) en niet alleen classificeren. Overlap per capability is de kernanalyse.
4. **Kosten, licenties, contracten en lifecycle.** Einddatum, opzegtermijn en end-of-life van leveranciersversies.
5. **Compliance-registers.**
   - **Cyberbeveiligingswet (NIS2)**, in werking sinds 15 augustus 2026. Gemeenten zijn essentiële entiteiten en
     moeten BIO2 toepassen en een risicoanalyse uitvoeren. Een applicatie-inventaris is daarvoor de basis.
   - **AVG-verwerkingsregister (art. 30)** gekoppeld aan applicaties.
   - **DORA** voor de financiële sector.
   - **AI Act en Algoritmeregister.** Slechts ~5% van de hoog-risicosystemen is geregistreerd (Algemene Rekenkamer).
6. **Nederlandse overheid.** GEMMA-referentiecomponenten, de GEMMA Softwarecatalogus, fusievoorbereiding
   (Haarlemmermeer), en "leesbaar voor iedereen in de organisatie".

## Positioneringsgaten (onze kans)

- **Automatische actualiteit** (kwaliteitsscore, verificatiecampagnes) in plaats van handmatig onderhoud.
- **Betaalbaar** voor gemeenten en het mkb. Incumbents kosten $50–100k+ per jaar.
- **EU-soeverein** (hosting en model-gateway; Sopra Steria-partnerschappen met Mistral/OVH/Red Hat).
- **Nederlandse compliance-views out-of-the-box**: BIO2/Cbw, AVG, Algoritmeregister/AI Act.
- **GEMMA-referentiecomponenten** als standaard capability-model.
- **TIME-workflow met acties**, niet alleen classificatie.
- **MCP vanaf dag 1, inclusief governed writes** (voorstel → menselijke goedkeuring). Concurrenten zijn read-only.
- **Leesbaar voor iedereen**, niet alleen voor architecten. Dat wordt gemeten met CES.

## Sopra Steria AI.Backbone

AI.Backbone is Sopra Steria's "European AI harness for AI-first software engineering". Het bestaat uit een
**Skills Library** (kennis als code: inputs, missie, guardrails, stappen, kwaliteitscontroles), **Workflows** van
**Stations** (elk met precies één quality gate), **Agents** (model + tools), een **Orchestrator** met menselijke
checkpoints, een **Model gateway** (de kleinste model dat goed genoeg is) en een **Guardrails- en compliancelaag**
(databescherming, traceerbaarheid, secrets, menselijke validatie). Principes: voorspelbaarheid,
modelonafhankelijkheid, token-zuinigheid (AI FinOps), compliance by design (AI Act/AVG) en soevereiniteit via
configuratie. Bronnen: soprasteria.com/services/artificial-intelligence/ai-backbone. Er is weinig publieke
technische documentatie.

**Toepassing in dit project:**

1. **Bouwproces**: `/.backbone/` bevat de workflow, stations, skills en quality gates waarmee dit product is gebouwd.
2. **Product**: de AI-functionaliteit loopt via één `ai-gateway` (provider-agnostisch, kleinste-adequaat-model,
   metering per tenant). Er is een guardrail-laag (PII-redactie, secret-scan, audit) en AI-writes zijn altijd een
   voorstel dat een mens goedkeurt.

## Bronnen

leanix.net/en/blog/mcp-server-for-sap-leanix-solutions · g2.com/products/sap-leanix/reviews ·
peerspot.com/products/leanix-pros-and-cons · softwarereviews.com/products/servicenow-apm ·
servicenow.com/community (CMDB MCP server) · ardoq.com/blog/enterprise-architecture-cost-in-2025 ·
computable.nl/?p=160081 · dutchitchannel.nl/news/729034 · rijksoverheid.nl (Cyberbeveiligingswet 15-08-2026) ·
vng.nl/projecten/gemma-softwarecatalogus · zoek.officielebekendmakingen.nl/kst-26643-1394.html ·
leanix.net/en/wiki/ea/gartner-time-model · soprasteria.com/services/artificial-intelligence/ai-backbone
