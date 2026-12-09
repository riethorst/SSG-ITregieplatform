import { translate as t } from './i18n';

export const LIFECYCLE = { idea: 'Idee', planned: 'Gepland', development: 'In ontwikkeling', production: 'In productie', phase_out: 'Uitfaseren', retired: 'Uitgefaseerd' } as const;
export const CRITICALITY = { low: 'Laag', medium: 'Gemiddeld', high: 'Hoog', critical: 'Kritiek' } as const;
export const HOSTING = { saas: 'SaaS', cloud: 'Cloud (IaaS/PaaS)', on_premise: 'On-premise', hybrid: 'Hybride' } as const;
export const TIME = { tolerate: 'Tolereren', invest: 'Investeren', migrate: 'Migreren', eliminate: 'Elimineren' } as const;
export const TIME_HELP = {
  tolerate: 'Lage bedrijfswaarde, technisch in orde: laten draaien zonder investering.',
  invest: 'Hoge bedrijfswaarde en technisch goed: doorontwikkelen.',
  migrate: 'Hoge bedrijfswaarde maar technisch zwak: vervangen of moderniseren.',
  eliminate: 'Lage bedrijfswaarde en technisch zwak: uitfaseren.',
} as const;
export const BIO = { bbn1: 'BBN1 (basis)', bbn2: 'BBN2 (verhoogd)', bbn3: 'BBN3 (hoog)' } as const;
export const PERSONAL = { none: 'Geen', regular: 'Ja, regulier', special: 'Ja, bijzonder' } as const;
export const DPA = { yes: 'Getekend', no: 'Ontbreekt', na: 'N.v.t.' } as const;
export const AI_RISK = { minimal: 'Minimaal', limited: 'Beperkt (transparantie)', high: 'Hoog risico', prohibited: 'Verboden' } as const;
export const RADAR = { adopt: 'Adopt', trial: 'Trial', assess: 'Assess', hold: 'Hold', retire: 'Retire' } as const;
export const RADAR_HELP = { adopt: 'Standaard; gebruiken', trial: 'Proberen in beperkte scope', assess: 'Onderzoeken', hold: 'Niet voor nieuwe toepassingen', retire: 'Uitfaseren' } as const;
export const COMPONENT_CAT = { database: 'Database', os: 'Besturingssysteem', framework: 'Framework', platform: 'Platform', middleware: 'Middleware', language: 'Programmeertaal', infrastructure: 'Infrastructuur', other: 'Overig' } as const;
export const RELATION = { interface: 'Koppeling', data_flow: 'Gegevensstroom', depends_on: 'Afhankelijk van' } as const;
export const INIT_STATUS = { proposed: 'Voorgesteld', approved: 'Goedgekeurd', in_progress: 'In uitvoering', done: 'Afgerond', cancelled: 'Geannuleerd' } as const;
export const IMPACT = { introduce: 'Invoeren', change: 'Wijzigen', migrate: 'Migreren', retire: 'Uitfaseren' } as const;
export const ROLE = { owner: 'Eigenaar', admin: 'Beheerder', editor: 'Bewerker', viewer: 'Lezer' } as const;
export const ROLE_HELP = { owner: 'Alles, inclusief eigenaren en MFA-reset', admin: 'Beheer van gebruikers, SSO, tokens en instellingen', editor: 'Gegevens toevoegen en wijzigen', viewer: 'Alleen lezen' } as const;
export const QUALITY_MISSING = {
  business_owner: 'Eigenaar', technical_owner: 'Technisch eigenaar', description: 'Omschrijving', criticality: 'Kritikaliteit', hosting: 'Hosting',
  vendor: 'Leverancier', capability: 'Capability', bio_level: 'BIO-classificatie', personal_data: 'Persoonsgegevens', verified: 'Recente verificatie',
} as const;
export const CHANNEL = { ui: 'Web', api: 'API', mcp: 'MCP', ai: 'AI-assistent', system: 'Systeem' } as const;

export const lbl = (map: Record<string, string>, v?: string | null) => (v ? t(map[v] ?? v) : '—');
export const options = (map: Record<string, string>) => Object.entries(map).map(([value, label]) => ({ value, label: t(label) }));
