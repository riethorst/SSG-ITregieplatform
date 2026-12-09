# 05 — gstack `/plan-design-review` (0–10 per dimensie, met "wat is een 10")

Doel van de opdrachtgever: **elk scherm scoort minimaal 9 op CES** (Customer Effort Score, schaal 1–10:
"Hoe makkelijk was het om te doen wat je wilde doen?").

## Beoordeling van het plan vóór en ná aanpassing

| Dimensie | Vóór | Wat een 10 is voor DIT product | Fix in plan | Ná |
|---|---|---|---|---|
| Informatiearchitectuur | 5 | Maximaal 7 hoofditems, gegroepeerd per job (Register, Structuur, Harmonisatie, Portfolio, Compliance) en niet per datatabel | Zijbalk met groepen; Cmd/Ctrl+K vindt alles | 9 |
| Interactiestaten | 4 | Elke lijst/elk formulier heeft loading (skeleton), leeg (uitleg + primaire actie), fout (wat nu?) en succes (toast + undo waar kan) | Gedeelde componenten `EmptyState`, `ErrorState`, `Skeleton`, toast | 9 |
| User journey | 5 | Eerste sessie: tenant → import → kwaliteitsscore → eigenaar uitnodigen → MCP koppelen, met zichtbare voortgang | Onboarding-checklist op het dashboard | 9 |
| AI-slop-risico | 6 | Geen generieke kaartgrids; data-dichte tabellen, echte cijfers, één accentkleur | Ontwerpsysteem in `DESIGN.md` | 9 |
| Design-systeem | 3 | Tokens voor kleur/spacing/typografie, gedeelde componenten | Tailwind-tokens + componentenbibliotheek | 9 |
| Responsive/toegankelijkheid | 4 | WCAG 2.2 AA: toetsenbord overal, focus zichtbaar, contrast ≥ 4,5:1, doelen ≥ 44px op mobiel, aria-labels | axe-core in de e2e-tests (0 serious/critical) | 9 |
| Onopgeloste beslissingen | 5 | Taal: NL standaard + EN; dichtheid: comfortabel; donkere modus: ja | Vastgelegd | 10 |

## CES-strategie: hoe bereiken en bewijzen we 9+?

**Ontwerpen voor laag effort (Krug + gstack-principes):**

1. **Eén duidelijke volgende stap per scherm.** De primaire knop rechtsboven en de lege staat leggen uit wat je
   hier doet.
2. **Inline bewerken** op de detailpagina (klik → bewerk → Enter), geen apart "bewerk"-scherm.
3. **Slimme defaults**: lifecycle "In productie", eigenaar = jijzelf bij aanmaken, en de importmapping wordt
   automatisch herkend.
4. **Command palette (Ctrl/Cmd+K)**: zoek elke applicatie of actie; toetsenbord-first voor power users.
5. **Verificatie in één klik** vanuit de takenlijst ("Klopt nog" / "Wijzig"). Geen login-hel voor eigenaren: ze
   loggen in via SSO.
6. **Fouten voorkomen in plaats van melden**: duplicaatwaarschuwing bij het aanmaken ("Bedoel je Topdesk?").
7. **Undo** bij verwijderen (soft delete + "Ongedaan maken"-toast).
8. **Uitleg op de plek zelf**: tooltip bij TIME, BIO en de AI Act-risicoklasse.

**Meten (drie lagen, eerlijk over wat elk bewijst):**

| Laag | Wat | Bewijst |
|---|---|---|
| 1. In-app CES-microsurvey | Na een voltooide kerntaak (import, verificatie, aanmaken) verschijnt eenmalig "Hoe makkelijk was dit? 1–10" (maximaal 1× per 14 dagen per gebruiker). Een admin-dashboard toont de CES per scherm. | **Echte CES**, zodra er gebruikers zijn |
| 2. Effort-proxy-lus (autoresearch lus 2) | Playwright voert de kerntaken uit en telt stappen, tijd, fouten en a11y-schendingen. Formule → geschatte CES. | Regressie en voortgang, **geen echte CES** |
| 3. Heuristische audit | Nielsen-10 per scherm, gescoord in `docs/qa/ces-audit.md` | Expertoordeel |
