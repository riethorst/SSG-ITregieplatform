# program.md: UX-effortlus (lus 2), naar karpathy/autoresearch

De mens bewerkt dit bestand. De agent wijzigt tijdens de lus **alleen UI-code** (`web/src/**`).

## Frozen harness (niet aanpassen tijdens de lus)
- `tasks.json`: de kerntaken met hun ideale aantal interacties.
- `measure.mjs`: meet elke run hetzelfde:
  - de kerntaak-journeys via `e2e/journeys.mjs`;
  - een schermaudit op desktop (1360×900) en mobiel (390×844);
  - het resultaat is één getal: **min_est_ces**.
- `e2e/journeys.mjs`: wordt alleen uitgebreid, nooit versoepeld.

## Metriek: geschatte CES (proxy, 1–10)
Echte CES komt van gebruikers via de in-app microsurvey. Die data is er vóór een pilot niet. Daarom gebruikt de lus
een **transparante, vooraf vastgelegde proxy**. Het effort-model is afgeleid van KLM/GOMS: elke extra interactie,
wachttijd of fout kost punten.

Per **kerntaak**:
```
est_ces = 10
          − 0,5 per interactie boven ideaal
          − 0,5 per seconde boven 1,5 s
          − 6 als de taak faalt
```

Per **scherm** (desktop + mobiel):
```
est_ces = 10
          − 2   bij horizontale overflow op mobiel
          − 0,5 per 5 tapdoelen < 24 px (WCAG 2.2 AA 2.5.8), max −2
          − 2   per serious/critical axe-violation
          − 1   zonder h1
          − 1   als laden > 2 s
          − 1   bij console-/paginafouten
```

Harness v2 (uitbreiding, vóór lus 2 vastgelegd):
- dezelfde schermaudit ook voor een **lege, nieuwe organisatie**: lege staat zonder uitleg of actie kost −1,5;
- zichtbare kapotte tekst (`undefined`, `NaN`, `Invalid Date`) kost −2;
- extra kerntaken: herstellen na een validatiefout (`validation_recovery`) en navigeren op mobiel (`mobile_nav`).

Doel: **elke kerntaak en elk scherm ≥ 9**. De score is een ondergrens-indicator en geen vervanging van echte CES.
Het pilotdoel blijft een gemeten CES ≥ 9 (SC-003).

## LOOP
1. Baseline: `node research/autoresearch/ux/measure.mjs`. Schrijf een rij in `results.tsv`.
2. Kies het laagst scorende scherm of de laagst scorende taak. Pas **één** idee toe in `web/src`.
3. Build, herstart en meet opnieuw.
4. Is de score beter: keep en commit. Is hij gelijk of slechter: draai de wijziging terug.
5. Stop als alles ≥ 9 is, of na 3 rondes zonder verbetering.

Kolommen van `results.tsv`: `commit	min_est_ces	mean_est_ces	worst	status	description`
