# program.md — autoresearch voor IT Regieplatform (scope-validatie, lus 1)

Aangepast van karpathy/autoresearch. De mens bewerkt dit bestand; de agent bewerkt **alleen `scope.json`**.

- **Frozen harness**: `prepare.py`, `jtbd.json`, `features.json` (onderzoeksbewijs). Nooit aanpassen tijdens de lus.
- **Mutable**: `scope.json` (de set features die we gaan bouwen).
- **Fixed budget**: 120 bouwpunten (in `features.json`). Overschrijding = crash.
- **Single metric**: `pmf_score` (hoger = beter).
- **Setup**: branch `autoresearch/<tag>`, `results.tsv` met alleen header, eerst baseline draaien.
- **LOOP**: (1) git-status controleren (2) één idee toepassen op scope.json (3) commit (4) `python3 prepare.py > run.log`
  (5) `grep '^pmf_score:' run.log`, leeg = crash (6) rij naar results.tsv (7) beter → keep, gelijk/slechter → `git reset --hard HEAD~1`
- **Simplicity criterion**: gelijke score met minder effort = winst (keep).
- **NEVER STOP** tot ideeën op zijn of 3 opeenvolgende rondes geen verbetering geven.

results.tsv-kolommen: `commit	pmf_score	effort	status	description`
