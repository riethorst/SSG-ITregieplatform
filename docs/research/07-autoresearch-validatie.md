# 07 — Validatie met Karpathy autoresearch

Patroon overgenomen uit [karpathy/autoresearch](https://github.com/karpathy/autoresearch):

| Element | autoresearch (ML) | Hier |
|---|---|---|
| Mutable bestand | `train.py` | `research/autoresearch/scope.json` |
| Frozen harness | `prepare.py` (`evaluate_bpb`) | `prepare.py` + `jtbd.json` + `features.json` |
| Vast budget | 5 min wall clock | 120 bouwpunten |
| Eén metriek | `val_bpb` ↓ | `pmf_score` ↑ = 0,5·gewogen job-dekking + 0,5·Ellis-proxy |
| Keep/discard | git commit / `git reset` | idem, branch `autoresearch/dec09-r2` |
| Logging | `results.tsv` | `research/autoresearch/results.tsv` |
| Simplicity | gelijk + minder code = winst | gelijk + minder effort = winst |

## Lus 1 — scope-validatie (vóór het bouwen)

- **Run 1**: de evaluator bevatte een bug. De persona "applicatie-eigenaar" heeft 2 jobs, maar de top-3-dekking
  werd door 3 gedeeld, waardoor die persona de drempel nooit kon halen. Dit is als menselijke correctie in de
  frozen harness hersteld (`/ len(top3)`), zoals autoresearch voorschrijft: de agent wijzigt de evaluator nooit
  stilletjes. Daarna is de lus opnieuw gedraaid.
- **Run 2 (geldig)**: 26 experimenten, waarvan 19 keep, 3 discard en 4 crash (budget overschreden).
  - Eindscore **pmf_score = 0,916** (baseline "Excel-killer" was 0,104).
  - Alle 6 persona's halen de Ellis-proxy (≥ 70% dekking op hun top-jobs).
  - Gebruikt budget: 119/120.
- **Belangrijkste inzichten uit de lus:**
  1. **Verificatiecampagnes** gaven de grootste enkele sprong (+0,22). Dit bevestigt P1: actualiteit is de kern.
  2. **Takeninbox voor applicatie-eigenaren** (+0,09) zette de moeilijkste persona over de drempel.
  3. **TIME-beoordeling** won van het compliance-overzicht in een ruil binnen het budget (+0,044), en maakte de
     controller-persona tevreden.
  4. **Grafische netwerkvisualisatie** en **ITSM-connectors** zijn duur en dragen weinig bij: niet in v1.
  5. Het dashboard schrappen (simplicity-test) verlaagde de score: het dashboard blijft.
- **Uitbreiding buiten het budget** (CEO-review, SELECTIVE EXPANSION): de volledige geaccepteerde scope scoort
  **0,92+**. De gewogen dekking komt dan op 0,99. De extra features verhogen vooral de dekking en minder het aantal
  tevreden persona's: de kern draagt de waarde.

**Wat dit bewijst en wat niet.** Het bewijst dat de gebouwde scope, gegeven het onderzoeksbewijs, de best gevonden
combinatie binnen het budget is, en dat geen persona onbediend blijft. Het bewijst **niet** dat de markt betaalt.
Dat test de KILL/CONTINUE-lijn in 01.

## Lus 2 — UX-effort (na het bouwen)

Zie `research/autoresearch/ux/`. Playwright voert kerntaken uit. De metriek is `effort_score`, die wordt
omgezet naar een geschatte CES. De resultaten staan in `research/autoresearch/ux/results.tsv` en
`docs/qa/ces-audit.md`.
