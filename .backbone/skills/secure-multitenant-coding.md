# Skill: secure-multitenant-coding
- **Inputs**: feature-spec, data-model.md
- **Missie**: tenant-data is nooit zichtbaar of muteerbaar buiten de eigen tenant
- **Guardrails**: elke tenant-tabel heeft `tenant_id` + RLS-policy + FORCE RLS; app-rol zonder BYPASSRLS; alle queries via `withTenant()`; zod op elke input; geen string-concatenatie in SQL; secrets AES-GCM
- **Stappen**: migratie → RLS-policy → route met `requireTenant` + rolcheck → audit → test cross-tenant
- **Kwaliteitscontrole**: `rls.test.ts` uitgebreid met de nieuwe tabel
