# Quality gates: bewijs per station

Elk station uit `workflow.yml` heeft precies één gate. Status op 2026-12-09.

| Station | Gate | Status | Bewijs |
|---|---|---|---|
| discover | Design doc met forcing questions, premissen, 3 alternatieven en KILL/CONTINUE-lijn | ✅ PASS | `docs/research/01-office-hours.md`, `02-markt-en-concurrentie.md`, `03-persona-jtbd.md` |
| validate | `results.tsv` convergeert; alle persona's ≥ Ellis-proxy binnen het budget | ✅ PASS | `research/autoresearch/results.tsv`: pmf_score 0,104 → 0,916; 6/6 persona's; 119/120 budget (`docs/research/07`) |
| review-plan | Elke designdimensie ≥ 9; faalscenario's met test; NOT-in-scope expliciet | ✅ PASS | `docs/research/04-ceo-review.md`, `05-design-review.md`, `06-eng-review.md` |
| specify | Geen `[NEEDS CLARIFICATION]` open; constitution check PASS | ✅ PASS | `specs/001-it-regieplatform/spec.md`, `plan.md` (Constitution Check), `research.md` |
| build | Typecheck + build groen; alle items in tasks.md `[X]` | ✅ PASS (1 pilotitem open) | `npm run typecheck`, `npm run build`, `npm run -w web i18n:check` groen. Open: T047 (echte CES), een pilotdoel; zie TODOS.md |
| test | Unit/integratie/e2e groen; 0 serious/critical axe; RLS-isolatie groen | ✅ PASS | vitest 81/81 (7 suites); `e2e/smoke.mjs` 110/110 (55 routes × licht/donker) schoon; `e2e/journeys.mjs` 13/13; `isolation.test.ts` |
| ux-loop | Geschatte CES ≥ 9 voor elke kerntaak | ✅ PASS (proxy) | `research/autoresearch/ux/results.tsv`: min 10,00 over 13 taken + 60 schermen; `docs/qa/ces-audit.md` |
| ship | Docs actueel, Docker-image bouwt, branch gepusht | ✅ PASS | Docs en branch: ja. Docker-image gebouwd en gestart tegen een lege database: migraties bij het starten, `/readyz` ok, seed ok, route-smoke 55/55 schoon tegen de container. Kanttekening: Docker Hub gaf HTTP 429, dus is hetzelfde `node:22-alpine` via `mirror.gcr.io` gebruikt, met het CA-certificaat van de bouwomgeving. De repo-Dockerfile is ongewijzigd |

## Menselijke checkpoints (orchestrator)

De opdrachtgever heeft alle checkpoints gedelegeerd ("stopt niet tot je echt helemaal klaar bent"). Ze zijn vastgelegd
als `[BESLUIT, te bevestigen]` in `docs/research/01`. Bij overdracht te bevestigen:
1. **after:discover**: de wedge (applicatieportfolio voor de publieke sector en mid-market) en de prijshypothese.
2. **after:specify**: de scope van v1 (spec.md, inclusief NOT-in-scope).
3. **before:ship**: de pilotopzet (KILL/CONTINUE-criteria, CES-meting).
