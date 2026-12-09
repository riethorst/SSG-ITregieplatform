# Contract: MCP-server en OAuth 2.1

**Implementatie**: `server/src/mcp/server.ts`, `server/src/tools/registry.ts`, `server/src/oauth/routes.ts`
**Tests**: `server/test/mcp-oauth.test.ts` (MCP SDK-client, volledige DCR → authorize → consent → token → tools/call)

## Transport

- Endpoint `POST {PUBLIC_URL}/mcp`, MCP Streamable HTTP, **stateless** (geen sessie-ID; JSON-respons).
- Zonder geldige token: `401` met `WWW-Authenticate: Bearer resource_metadata="{PUBLIC_URL}/.well-known/oauth-protected-resource/mcp"`.
  Clients zoals Claude, ChatGPT en Copilot ontdekken daarmee de authorization server.
- Authenticatie gaat op één van twee manieren:
  - **Personal access token** (`rp_pat_…`): aangemaakt in Instellingen → AI-koppelingen, gebonden aan één tenant,
    met scope `read` of `read write`.
  - **OAuth 2.1 access token**: uitgegeven na consent door een gebruiker, gebonden aan de gekozen tenant.

## Tools

De tools komen uit één registry. De in-app assistent gebruikt dezelfde definities. Elke call loopt via `withTenant`
(RLS) en wordt geaudit met kanaal `mcp`.

| Tool | Scope | Doel |
|---|---|---|
| `search_applications` | read | Vrije tekst en filters (levenscyclus, kritikaliteit, TIME, leverancier, persoonsgegevens, verwerkersovereenkomst, eigenaar ontbreekt …) |
| `get_application` | read | Details op id of naam (fuzzy): eigenaren, capabilities, koppelingen, componenten, initiatieven, compliance |
| `portfolio_summary` | read | Kerncijfers: aantallen, gemiddelde kwaliteit, verouderde records, kosten, opzegdata |
| `find_duplicates` | read | Naamdubbelingen en overlap per capability, met besparingspotentieel |
| `compliance_report` | read | BIO/NIS2, AVG (persoonsgegevens, verwerkersovereenkomst), AI-register (AI Act), open issues |
| `lifecycle_risks` | read | End-of-life binnen 12 maanden; hold/retire op de tech-radar |
| `contracts_expiring` | read | Contracten waarvan de opzegdatum binnen N dagen valt |
| `cost_overview` | read | Kosten per leverancier, capability, organisatie-eenheid en TIME-klasse |
| `impact_analysis` | read | Getroffen applicaties (tot 3 stappen) bij wijziging of uitfasering |
| `list_capabilities` | read | Capabilitymodel (o.a. GEMMA) met het aantal applicaties |
| `list_vendors` | read | Leveranciers met applicaties, contracten en kosten |
| `list_initiatives` | read | Initiatieven en roadmap |
| `data_quality_report` | read | Laagste kwaliteit en wat er ontbreekt |
| `propose_application_change` | write | Maakt een **wijzigingsvoorstel** aan, geen directe wijziging |
| `propose_new_application` | write | Maakt een voorstel voor een nieuwe applicatie aan (controleert eerst op gelijkenis) |

Write-tools worden **niet getoond** aan tokens zonder scope `write` of aan gebruikers met de rol viewer. Een
voorstel verschijnt bij Wijzigingsvoorstellen. Een editor keurt het goed of af (`POST /change-requests/:id/decide`).

## OAuth 2.1 authorization server

| Endpoint | Doel |
|---|---|
| `GET /.well-known/oauth-protected-resource[/mcp]` | RFC 9728 resource metadata (`resource`, `authorization_servers`, `scopes_supported: [read, write]`) |
| `GET /.well-known/oauth-authorization-server`, `/.well-known/openid-configuration` | RFC 8414 metadata |
| `POST /oauth/register` | RFC 7591 Dynamic Client Registration (public clients, `token_endpoint_auth_method: none`) |
| `GET /oauth/authorize` | Leidt naar het consentscherm in de SPA (`/oauth/consent`): inloggen (incl. MFA/SSO), tenant kiezen, scopes bevestigen |
| `POST /api/oauth/consent` | Consent geven of weigeren (CSRF-beschermd) → redirect met `code` en `state` |
| `POST /oauth/token` | `authorization_code` (PKCE **S256 verplicht**) en `refresh_token` (rotatie) |
| `POST /oauth/revoke` | RFC 7009 |

- Access token 1 uur, refresh token 30 dagen. Alles wordt alleen gehasht opgeslagen.
- Redirect-URI's moeten exact overeenkomen met de geregistreerde URI's. `http` alleen voor loopback.
- Een tenantbeheerder ziet en trekt koppelingen in via Instellingen → AI-koppelingen (`DELETE /admin/oauth/:clientId`).

## Acceptatie (SC-005)

`isolation.test.ts` roept via de MCP SDK-client `compliance_report` (`focus: issues`) aan en vergelijkt de
`dpa_missing`-issues met de waarheid uit de database: persoonsgegevens (`regular`/`special`), geen verwerkersovereenkomst,
niet on-premise. Beide sets moeten exact gelijk zijn.
