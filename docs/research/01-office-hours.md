# 01 — gstack `/office-hours`: IT Regieplatform

> Modus: **Intrapreneurship → Startup mode (Phase 2A)**. Het product wordt binnen Sopra Steria ontwikkeld als SaaS
> voor veel organisaties. Stadium: **pre-product**. De vragen zijn zelf beantwoord op basis van desk research. De
> gebruiker was in training en heeft de beslissingen gedelegeerd ("jij gaat ondertussen gewoon bouwen"). Elke
> beslissing die normaal een AskUserQuestion-gate is, staat hieronder als **[BESLUIT, te bevestigen]**.

## Reality check (eerst, altijd)

> "Has it produced one real outcome yet: one paying user, or one person who used it this week without being asked?"

**Antwoord: nee.** Er is nog geen gebruiker en geen sponsor-commitment met budget in dit dossier. Volgens gstack is dit
dus nog geen bewezen vraag, maar een **onderbouwde hypothese**. Gevolg: de wedge moet zo smal zijn dat een eerste
organisatie binnen 30 dagen echte waarde ziet, en het product moet vanaf dag 1 meten of dat gebeurt.

## Forcing questions (pre-product-routing: Q2, Q3, Q4, aangevuld met Q6)

### Q2 — Status quo: wat doen ze nu, ook al is het slecht?

- **Excel/SharePoint-lijsten** met applicaties (meestal 150–900 regels bij gemeenten en middelgrote organisaties),
  bijgehouden door één informatiemanager. Ze zijn vaak 6–18 maanden oud en eigenaarschap ontbreekt.
- **ServiceNow CMDB** (grote organisaties): technisch rijk, maar applicatieportfolio en zakelijke context ontbreken.
  Volgens G2- en Peer Insights-reviews is het duur en vergt het specialistisch beheer.
- **LeanIX/Ardoq/Bizzdesign**: sterke EA-tools, maar duur (vaak > €50k/jaar). Volgens reviews duurt de implementatie
  lang en is er een EA-expert nodig. Alleen architecten gebruiken ze, de business niet.
- **Kosten van de workaround**: dubbele licenties (vaak 10–30% overlap in applicaties), audits (BIO/NIS2/AVG)
  waarvoor de lijst steeds handmatig herbouwd wordt, en exit-/contractdeadlines die gemist worden. Er bestaat geen
  antwoord op "welke applicaties verwerken persoonsgegevens en wie is eigenaar?" binnen een uur.

**Positie:** de echte concurrent is **de Excel-lijst + de informatiemanager die alles weet**. Bewijs dat dit
verandert: een organisatie die haar Excel importeert en binnen een week de eigenaren laat verifiëren.

### Q3 — Desperate specificity: wie heeft dit het hardst nodig?

**De informatiemanager / CIO-office lead (regie-organisatie) van een gemeente of middelgrote organisatie**
(200–5.000 medewerkers):

- *Wordt gepromoveerd door*: aantoonbare kostenbesparing door rationalisatie, een "in control"-verklaring bij de
  accountant/ENSIA-audit, en een routekaart naar de cloud.
- *Wordt ontslagen door*: een datalek in een applicatie die niemand kende, een gemiste contractverlenging, of een
  NIS2-/AI-Act-audit zonder register.
- *Ligt wakker van*: "Ik weet niet wat we hebben, wie het bezit en wat het kost."

Secundair: **enterprise-architect** (structureren/harmoniseren), **applicatie-eigenaar** (wil minimaal werk),
**CISO/privacy officer** (BIO, AVG, AI Act-register), **controller/inkoop** (contracten, kosten), en
**MSP/regiepartner** zoals Sopra Steria zelf, die dit voor tientallen klanten beheert. Die laatste is ook het
multitenant/SaaS-argument.

### Q4 — Narrowest wedge: kleinste versie waarvoor iemand deze week betaalt

> **"Importeer je Excel-applicatielijst, en binnen 10 minuten heb je een opgeschoonde, ontdubbelde portfolio met
> datakwaliteitsscore, eigenaren die een verificatieverzoek krijgen, en een AI-assistent (Copilot/Claude/ChatGPT via
> MCP) die er vragen over beantwoordt."**

Waarom dit de wedge is: het vervangt de status quo direct (Excel), levert binnen één sessie zichtbare waarde
(kwaliteitsscore, duplicaten), en de MCP-koppeling is het onderscheidende "AI-era"-element dat de dure
EA-tools nog niet eenvoudig bieden.

### Q6 — Future-fit: wordt het product over 3 jaar belangrijker of minder belangrijk?

**Belangrijker**, onder één voorwaarde. AI-agents (Copilot, Claude, ChatGPT) gaan IT-vragen beantwoorden en
wijzigingen voorbereiden. Daarvoor hebben ze een **betrouwbare, actuele, geautoriseerde bron van waarheid** over het
IT-landschap nodig. Een CMDB die via MCP bevraagbaar is, wordt dan infrastructuur. De voorwaarde is dat de data
actueel blijft. Daarom zijn **verificatiecampagnes, kwaliteitsscores en eigenaarschap** kernfunctionaliteit en
geen bijzaak. Regelgeving (NIS2, DORA, AI Act-register, BIO2) vergroot de verplichting om dit register te hebben.

## Premise challenge (Phase 3)

1. **P1 — Het probleem is datakwaliteit en eigenaarschap, niet "nog een database".** Een CMDB zonder actualiteit
   heeft geen waarde. → Kwaliteitsscore, verificatie en "last verified" zijn first-class. **[BESLUIT, te bevestigen]**
2. **P2 — De koper is de regie-organisatie (CIO-office/informatiemanagement), niet de servicedesk.** → Focus op
   applicatieportfolio en zakelijke context, niet op ITSM-incidenten (dat doet ServiceNow/TOPdesk al).
3. **P3 — AI-toegang via MCP is een must-have voor de AI-era-positionering**, met tenant-isolatie, scopes en audit.
4. **P4 — Multitenant SaaS met tenant-eigen SSO/MFA** is een voorwaarde voor enterprise- en overheidsklanten en voor
   regiepartners die veel klanten bedienen.
5. **P5 — Nederlandse context (GEMMA, BIO, AVG, NIS2, AI Act) is een onderscheidend kenmerk** ten opzichte van
   Amerikaanse tools. NL is de standaardtaal, EN de tweede.
6. **P6 — Niets doen kost geld**: overlap in licenties, audit-werk en risico. De pijn is reëel, maar de urgentie
   ontstaat meestal pas bij een trigger: een audit, een contractverlenging, een cloudmigratie of een nieuwe CIO.

## Alternatieven (Phase 4)

```
APPROACH A: "Excel-killer" (minimal viable)
  Summary: Applicatieregister + import + kwaliteitsscore + MCP read-only, single-tenant.
  Effort:  S      Risk: Med (te dun om enterprise te overtuigen, geen SaaS)
  Pros:    snelst live; bewijst de wedge
  Cons:    geen multitenant/SSO → niet verkoopbaar als SaaS; geen portfolio

APPROACH B: "Regieplatform" (ideal architecture)  ← AANBEVOLEN
  Summary: Multitenant SaaS (Postgres RLS), tenant-SSO (OIDC/SAML) + MFA, register + structuur
           (capabilities, domeinen, relaties) + harmonisatie (duplicaten, standaarden) + portfolio
           (TIME, initiatieven, roadmap) + datakwaliteit/verificatie + MCP (read/write, OAuth) + AI-gateway.
  Effort:  L      Risk: Med (breedte)
  Pros:    verkoopbaar aan enterprise/overheid/MSP; MCP is native; schaalt naar veel tenants
  Cons:    meer bouwwerk; vergt strakke UX om eenvoudig te blijven

APPROACH C: "MCP-first headless" (lateral)
  Summary: Geen UI-zwaartepunt: alles via AI-assistent + MCP, minimale web-UI.
  Effort:  M      Risk: High (inkopers en auditors willen schermen, rapportages en bewijs)
  Pros:    radicaal "AI-era"; lage UI-kosten
  Cons:    vertrouwen en controleerbaarheid ontbreken; adoptie bij niet-AI-gebruikers laag
```

**AANBEVELING: B**, gebouwd zó dat de wedge (A) de eerste-sessie-ervaring is: onboarding = import →
kwaliteitsscore → eigenaren uitnodigen → MCP-koppelen. **[BESLUIT, te bevestigen]**

## Signalen, opdracht en KILL/CONTINUE-lijn

- **Opdracht (assignment) voor de product-owner**: plan vóór **15 januari 2027** demo's met **5** informatiemanagers
  of regie-leads (minimaal 2 gemeenten, 1 MSP-klant). Laat ze hun eigen Excel importeren, zonder hulp ("watch, don't
  demo"), en noteer CES en de Sean Ellis-vraag ("hoe teleurgesteld als dit verdwijnt?").
- **SUCCESS / KILL-lijn**: **CONTINUE** als vóór **1 maart 2027** minstens **2 organisaties** een betaalde pilot of
  een getekende intentie met prijs hebben, en ≥ 40% van de pilotgebruikers "zeer teleurgesteld" antwoordt op de
  Sean Ellis-vraag. Anders: **KILL of PIVOT** naar approach C (MCP-first voor MSP's).

Status: **DONE_WITH_CONCERNS**. De vraag is onderbouwd met desk research, maar nog niet bewezen met gedrag.
