# CES-audit: IT Regieplatform

**Doel (SC-003)**: elk scherm en elke kerntaak scoort ≥ 9 op de Customer Effort Score (1–10, "Hoeveel moeite kostte
het?" omgekeerd geschaald).

**Eerlijke kanttekening**: een echte CES vraag je aan echte gebruikers. Die zijn er nog niet. Dit document legt
daarom drie dingen vast:
1. een **gemeten proxy** voor effort (interacties, tijd, toegankelijkheid, layout), die automatisch en reproduceerbaar is;
2. een **heuristische expertreview** (Nielsen) per schermgroep;
3. de **in-app CES-meting** waarmee de echte score in de pilot wordt vastgesteld.

## 1. Gemeten proxy (UX-effortlus)

Harnas: `research/autoresearch/ux/measure.mjs`. Bevroren en versie-gelogd; Karpathy-autoresearch toegepast op UX.

### Taken: Keystroke-Level Model-ideaal en meting

Het ideaal is het minimale aantal interacties (klik, typ-veld of toets) dat een geoefende gebruiker nodig heeft.
De proxy start op 10 en trekt punten af:
- −0,5 per interactie boven het ideaal;
- −0,5 per seconde boven 1,5 s wachttijd;
- −6 als de taak niet lukt.

| Taak | Ideaal (KLM) | Waarom dit ideaal | Gemeten | Wachttijd | Proxy |
|---|---|---|---|---|---|
| signup | 6 | naam, e-mail, wachtwoord, organisatie, voorwaarden, versturen | 6 | 1,2 s | 10 |
| create_application | 3 | naam, opslaan; de rest is optioneel en later aan te vullen | 3 | 1,3 s | 10 |
| edit_application | 3 | bewerken, veld wijzigen, opslaan | 3 | 0,2 s | 10 |
| import | 5 | bestand kiezen, automatische mapping accepteren, voorbeeld, importeren, naar register | 5 | 1,2 s | 10 |
| start_campaign | 3 | nieuwe ronde, bevestigen met standaardwaarden, starten | 3 | 1,1 s | 10 |
| claim_owner | 1 | "Ik ben eigenaar" | 1 | 1,2 s | 10 |
| complete_task | 1 | "Klopt nog" (SC-002 eist ≤ 3) | 1 | 1,0 s | 10 |
| search_palette | 3 | Ctrl K, zoekterm, Enter | 3 | 1,1 s | 10 |
| mfa_enrol | 4 | MFA instellen, code invoeren, activeren, herstelcodes bevestigen | 4 | 1,2 s | 10 |
| login_mfa | 7 | uitloggen via menu (2), e-mail, doorgaan, wachtwoord, inloggen, code (verstuurt automatisch) | 7 | 1,2 s | 10 |
| connect_ai | 3 | AI-koppelingen, token aanmaken, kopiëren | 3 | 1,1 s | 10 |
| validation_recovery | 3 | leeg opslaan → foutmelding met focus → veld invullen → opslaan | 3 | 1,1 s | 10 |
| mobile_nav | 2 | menu openen, bestemming kiezen | 2 | 1,0 s | 10 |

### Schermen

Alle 31 routes (inclusief de tabs van Instellingen) zijn gemeten in de demotenant **en** in een lege tenant, telkens
op desktop (1360×900) en mobiel (390×844, touch). Per scherm telt de slechtste viewport. Dat geeft 60 schermsleutels
(31 demo + 29 leeg; platformbeheer en account zijn niet tenantgebonden). Elke meting start op 10, met deze
aftrekposten:

| Criterium | Aftrek |
|---|---|
| Horizontale overflow op mobiel | −2 |
| Kleine tapdoelen (WCAG 2.5.8) | −0,5 per 5, maximaal −2 |
| Axe-overtreding (serious/critical) | −2 per stuk |
| Geen h1 | −1 |
| Laadtijd > 2 s | −1 |
| JS-fouten | −1 |
| Kapotte tekst (`undefined`/`NaN`) | −2 |
| Lege staat zonder uitleg of actie | −1,5 |

**Resultaat** (`results.tsv`, laatste run): `min_est_ces = 10,00` over alle 13 taken en alle 60 schermmetingen.

| Experiment | min | Wat veranderde |
|---|---|---|
| baseline v1 | 6,00 | Meetfout in het harnas (spacing-uitzondering van WCAG 2.5.8 ontbrak). Gecorrigeerd vóór de lus en zo gelogd |
| keep | 8,00 | Gebruikersmenu: zichtbare naam = toegankelijke naam (WCAG 2.5.3) op elk scherm |
| keep | 10,00 | Capabilitymap: grotere icoonknoppen, chips van 24 px, acties zichtbaar op touch |
| baseline v2 | 8,50 | Harnas strenger: lege-tenant-pass, check op kapotte tekst, 2 extra taken → TIME-analyse leeg zonder uitleg |
| keep | 10,00 | Lege staat van TIME-analyse legt de methode uit en biedt importeren of toevoegen aan |

Eerder, tijdens de journeys, gevonden en opgelost:
- bevroren navigatie (render-lus);
- toasts die de opslaan-balk bedekten (4,6 s → 1,1 s);
- Enter in het command palette tijdens het zoeken;
- de eigenaar claimen kostte 4 interacties → 1.

### Grenzen van de proxy

De proxy meet **effort in handelingen** en **toegankelijkheid**. Hij meet niet:
- of gebruikers de begrippen begrijpen (TIME, capability, BIO-niveau);
- of ze de juiste route vinden zonder instructie;
- de cognitieve belasting van dichte schermen (detailpagina, compliance).

Een 10 op de proxy betekent dus "geen onnodige stappen en geen toegankelijkheidsdrempels", niet "CES 10".

## 2. Heuristische review (Nielsen, 10 heuristieken)

Beoordeeld op screenshots (desktop en mobiel, licht en donker) en in gebruik. Score 1–5 per heuristiek; ≥ 4 is
de norm. Opmerkingen staan alleen bij een score van 4 of lager.

| Schermgroep | H1 status | H2 taal | H3 controle | H4 consistent | H5 fouten voorkomen | H6 herkennen | H7 efficiëntie | H8 minimalistisch | H9 herstel | H10 hulp | Opmerkingen |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Inloggen / MFA / SSO | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 4 | E-mail eerst → automatisch SSO; de code verstuurt automatisch bij 6 cijfers |
| Dashboard | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 4 | 5 | 5 | Veel tegels op mobiel (lang scrollen). Wel geprioriteerd: de aandachtspunten staan bovenaan |
| Register (lijst) | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 4 | Op mobiel scrolt de tabel horizontaal; naam en score blijven zichtbaar |
| Applicatiedetail | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 4 | 5 | 5 | Informatierijk; tabs en de kaart "Datakwaliteit – Aanvullen" sturen de volgende actie |
| Nieuw / bewerken | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | Duplicaatwaarschuwing tijdens het typen; alleen de naam is verplicht |
| Importeren | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | Automatische mapping, voorbeeld met rijfouten, duplicaatbeleid |
| Mijn taken | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | Eén klik "Klopt nog" / "Ik ben eigenaar"; een lege staat die geruststelt |
| Structuur (capabilities, koppelingen, organisatie) | 5 | 4 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 4 | "Capability" is vakjargon; het GEMMA-sjabloon helpt bij de start |
| Harmonisatie / tech-radar | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | De besparing is als "indicatief" benoemd |
| TIME / initiatieven / kosten | 5 | 4 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | TIME wordt uitgelegd in de lege staat en in hulpteksten per kwadrant |
| Compliance | 5 | 4 | 5 | 5 | 5 | 5 | 5 | 4 | 5 | 5 | BIO/NIS2/AVG/AI Act in tabs; de exports staan direct zichtbaar |
| Verificatie / wijzigingsvoorstellen | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | Een AI-voorstel toont de diff vóór goedkeuring |
| AI-assistent | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 4 | Zonder provider: een uitleg plus de route naar de instellingen. MCP werkt altijd |
| Instellingen (SSO, AI-koppelingen) | 5 | 4 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | SSO vraagt vakkennis; "Test verbinding" geeft een concrete foutmelding |
| Platformbeheer | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | — |

Er zijn geen bevindingen onder 4. De 4-scores gaan over vakjargon (H2) en informatiedichtheid (H8). Die zijn
inherent aan het domein. Ze zijn opgevangen met hulpteksten, lege staten en progressive disclosure via tabs.

## 3. Echte CES in de pilot

- **Microsurvey**: na 9 kerntaken vraagt de app één keer per 14 dagen per taak en gebruiker:
  *"Hoe makkelijk was dit?"* (1–10), met een optionele toelichting (`POST /api/t/:slug/ces`). De taken zijn:
  importeren, toevoegen, bewerken, verifiëren, taken afhandelen, verificatieronde starten, voorstel beoordelen,
  dubbeling harmoniseren en TIME-beoordeling.
- **Rapportage**: Instellingen → Gebruikerservaring toont het gemiddelde, het aantal en de verdeling per taak.
- **Norm**: gemiddelde ≥ 9 bij n ≥ 20 per taak. Een taak onder 9 gaat terug de UX-lus in, met de toelichtingen als
  hypothese.
- **Status**: gebouwd en getest. **Er zijn nog geen echte metingen.** Dit is een pilotdoel.
