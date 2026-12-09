# Feature Specification: IT Regieplatform — AI-era CMDB & applicatieportfolio (multitenant SaaS)

**Feature Branch**: `claude/busy-maxwell-4itu7x` (spec-nummer 001-it-regieplatform)

**Created**: 2026-12-09

**Status**: Implemented (v1). Goedkeuring gedelegeerd; zie docs/research/01 [BESLUIT, te bevestigen]

**Input**: "Een moderne CMDB voor de AI era: alle applicaties bij elkaar, structureren, organiseren, harmoniseren;
portfoliomanagement; eigen MCP voor Copilot/Claude/ChatGPT; multitenant SaaS; inloggen met MFA en SSO per tenant;
alle schermen; CES 9+."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Veilig inloggen in de eigen tenant (Priority: P1)
Een gebruiker logt in met e-mail en wachtwoord en daarna met een TOTP-code, of via de SSO van de eigen organisatie
(home-realm discovery op e-maildomein). Daarna kiest hij of zij een tenant als er meerdere zijn.

**Why this priority**: zonder veilige toegang is er geen SaaS.

**Independent Test**: account aanmaken, MFA activeren, uitloggen, inloggen met code. Een OIDC-login via een mock-IdP
maakt via JIT een gebruiker aan.

**Acceptance Scenarios**:
1. **Given** een tenant met `require_mfa`, **When** een gebruiker zonder MFA inlogt, **Then** wordt hij of zij
   verplicht MFA in te stellen vóór toegang.
2. **Given** een tenant met afgedwongen SSO voor domein `gemeente.nl`, **When** `jan@gemeente.nl` een e-mail invoert,
   **Then** volgt een redirect naar de IdP en is er geen wachtwoordveld.
3. **Given** 5 foute wachtwoorden binnen een minuut (zelfde account + IP), **Then** volgt een 429 met een begrijpelijke melding.

### User Story 2 - Van Excel naar levend register (Priority: P1)
De informatiemanager importeert een CSV/Excel-export. Kolommen worden automatisch herkend, er is een preview met
fouten per rij, en na de import is er direct een kwaliteitsscore.

**Independent Test**: upload een CSV met 50 regels, waarvan 3 fout. 47 regels worden geïmporteerd en de fouten
staan in de preview.

**Acceptance Scenarios**:
1. **Given** een CSV met kolom "Applicatienaam", **When** de import start, **Then** is die kolom automatisch gemapt
   op `name`.
2. **Given** een bestaande applicatie "TOPdesk", **When** "Topdesk" wordt geïmporteerd, **Then** wordt een
   duplicaat gemeld (update of overslaan).

### User Story 3 - Applicaties beheren en verrijken (Priority: P1)
Applicaties hebben eigenaren, lifecycle, kritikaliteit, hosting, leverancier, kosten, BIO-classificatie,
persoonsgegevens, AI-systeem, vrije velden, capabilities, organisatie-eenheid en koppelingen. Ze worden inline
bewerkt en zijn te vinden met zoeken en filters, en via Ctrl+K.

### User Story 4 - Actualiteit via verificatie (Priority: P1)
De admin start een verificatiecampagne. Elke eigenaar krijgt taken en bevestigt per applicatie "Klopt nog" of
wijzigt die. De kwaliteitsscore en "laatst geverifieerd" worden bijgewerkt.

### User Story 5 - Harmoniseren (Priority: P2)
De architect ziet overlap per capability en kandidaat-duplicaten (naamsimilariteit). De architect beheert
technologiestandaarden (tech-radar: adopt/trial/hold/retire) en end-of-life van componenten.

### User Story 6 - Portfoliomanagement (Priority: P2)
TIME-beoordeling (business fit × technical fit → Tolerate/Invest/Migrate/Eliminate) met een voorgesteld kwadrant,
initiatieven met budget en impact op applicaties, een roadmap-tijdlijn, kosten per leverancier/capability, en
contracten met opzegalerts.

### User Story 7 - Compliance-overzicht (Priority: P2)
De CISO ziet BIO-classificatie (BBN), NIS2-kritieke applicaties, AVG (persoonsgegevens, verwerkersovereenkomst) en
het AI-register (AI Act-risicoklasse). De CISO exporteert dit als CSV, inclusief een Algoritmeregister-formaat.

### User Story 8 - AI-toegang via MCP (Priority: P1)
Een admin maakt een API-token (scope read of write) of koppelt Claude/ChatGPT/Copilot via OAuth. De AI-assistent
kan zoeken, details opvragen, overlap/risico's/contracten analyseren en wijzigingsvoorstellen indienen. Een mens
keurt die voorstellen goed.

### User Story 9 - SaaS-beheer en tenantbeheer (Priority: P2)
Een platformbeheerder maakt tenants aan (met een sjabloon, bijv. GEMMA) en beheert plannen. Een tenant-admin beheert
gebruikers/rollen (owner, admin, editor, viewer), SSO (OIDC/SAML, test verbinding), MFA-beleid, API-tokens,
AI-provider, vrije velden en de audit-log.

### User Story 10 - Meten van effort (Priority: P2)
Na een kerntaak verschijnt een eenmalige CES-vraag (1–10). Het admin-dashboard toont de CES per scherm/taak.

### Edge Cases
- Gelijktijdig bewerken → 409 met een herlaadoptie.
- Een gebruiker met een rol in meerdere tenants wisselt van tenant zonder opnieuw in te loggen, maar SSO-afdwinging
  per tenant blijft gelden.
- Een applicatie verwijderen die koppelingen heeft → waarschuwing met impact; soft delete met undo.
- Lege tenant → onboarding-checklist met voorbeelddata-optie.
- Een ingetrokken token aan een MCP-client → 401.
- SAML-respons met een ongeldige handtekening → weigeren, met een geaudit incident.

## Requirements *(mandatory)*

### Functional Requirements
- **FR-001**: Multitenant met strikte isolatie (RLS) en tenant-routing via slug (`/t/:slug`).
- **FR-002**: Authenticatie met wachtwoord + TOTP-MFA + recovery codes; MFA-beleid per tenant.
- **FR-003**: SSO per tenant via OIDC en SAML 2.0, met JIT-provisioning, standaardrol, domeinkoppeling en afdwinging.
- **FR-004**: Rollen owner/admin/editor/viewer, plus platform-admin.
- **FR-005**: Applicatieregister met de velden uit data-model.md, inclusief vrije velden per tenant.
- **FR-006**: Leveranciers, contracten (met opzegtermijn), technologiecomponenten (met EoL/radar), capabilities
  (hiërarchie, GEMMA-sjabloon), organisatie-eenheden, koppelingen tussen applicaties.
- **FR-007**: CSV-import met automatische mapping, preview, duplicaatdetectie; export CSV/JSON.
- **FR-008**: Datakwaliteitsscore per applicatie en per tenant; verificatiecampagnes; takeninbox.
- **FR-009**: Harmonisatie: overlap per capability, duplicaatkandidaten, tech-radar.
- **FR-010**: Portfolio: TIME-beoordeling, initiatieven, roadmap, kostenanalyse, contract-alerts.
- **FR-011**: Compliance-overzicht en exports (BIO/NIS2, AVG, AI-register/Algoritmeregister).
- **FR-012**: MCP-server (Streamable HTTP) met tools voor lezen en voorstellen; PAT + OAuth 2.1 (DCR, PKCE).
- **FR-013**: Wijzigingsvoorstellen (change requests) met goedkeuren/afwijzen.
- **FR-014**: AI-gateway met providerkeuze per tenant, guardrails en metering; een in-app assistent met dezelfde tools.
- **FR-015**: Audit-log per tenant (wie, wat, wanneer, kanaal, diff).
- **FR-016**: NL/EN-interface, donkere modus, command palette, responsive, WCAG 2.2 AA.
- **FR-017**: In-app CES-meting en een rapportage.
- **FR-018**: REST API (dezelfde endpoints als de UI) met tokenauthenticatie.

### Key Entities
Tenant, User, Membership, Session, SsoProvider, ApiToken, OAuthClient/Code/Token, Application, Vendor, Contract,
Component, Capability, OrgUnit, Relation, CustomFieldDef, Assessment (TIME), Initiative, Campaign, Task,
ChangeRequest, AuditEvent, CesResponse, AiUsage. Zie data-model.md.

## Success Criteria *(mandatory)*

### Measurable Outcomes
- **SC-001**: Een nieuwe tenant importeert 100 applicaties en ziet de kwaliteitsscore binnen 10 minuten (e2e < 60 s
  machinetijd).
- **SC-002**: Een applicatie-eigenaar verifieert een applicatie in ≤ 3 interacties vanuit de takenlijst.
- **SC-003**: Geschatte CES ≥ 9 voor elke kerntaak (UX-effortlus); echte CES ≥ 9 is het pilotdoel.
- **SC-004**: 0 cross-tenant-lekken in de isolatietest (elke tabel).
- **SC-005**: Claude/ChatGPT/Copilot beantwoorden "welke applicaties verwerken persoonsgegevens zonder
  verwerkersovereenkomst?" via MCP correct.
- **SC-006**: 0 serious/critical axe-violations op alle routes.

## Assumptions
- Er wordt geen e-mail verzonden zonder geconfigureerde SMTP. Taken en uitnodigingen zijn in-app zichtbaar, en
  uitnodigingen leveren een kopieerbare link op. Een SMTP-adapter is optioneel.
- Facturatie/betaling valt buiten v1. Plannen (free/pro/enterprise) zijn een tenant-instelling met limieten.
- De AI-assistent werkt pas na configuratie van een provider; MCP werkt altijd.
