# AI.Backbone-harnas voor dit project

Gemodelleerd naar de publieke beschrijving van Sopra Steria **AI.Backbone** ("European AI harness for AI-first software
engineering"): **Skills** (kennis als code: inputs, missie, guardrails, stappen, kwaliteitscontrole) → **Stations**
(één stap, **precies één quality gate**) → **Workflow** (vaste volgorde) → **Agent** (model + tools) →
**Orchestrator** (menselijke checkpoints) → **Model gateway** → **Guardrails-laag**. "Each layer only exists to
constrain the one inside it."

- `workflow.yml`: de delivery-workflow waarmee het IT Regieplatform is gebouwd (onderzoek → spec → bouw → QA → ship)
- `skills/*.md`: skills per station
- `gates.md`: de quality gates en het bewijs per gate (ingevuld tijdens de bouw)

In het **product** zijn dezelfde principes toegepast: één AI-gateway (provider-agnostisch, soeverein te configureren),
guardrails (PII-redactie, audit, scopes), en AI-writes als voorstel dat een mens goedkeurt.
