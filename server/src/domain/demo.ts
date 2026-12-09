/** Fictional demo portfolio of a Dutch municipality ("Voorbeelddata"). All vendor/product names are invented. */
import type { Db } from '../db/pool.js';

type A = [name: string, desc: string, vendor: string, caps: string[], lifecycle: string, crit: string, hosting: string, cost: number, users: number,
  extra?: Record<string, unknown>];

const APPS: A[] = [
  ['Zaakwijs', 'Zaakafhandeling voor alle vakafdelingen', 'Zaakwijs B.V.', ['ZG.01', 'ZG.02'], 'production', 'critical', 'saas', 84000, 650, { bio_level: 'bbn2', personal_data: 'regular', dpa_status: 'yes', nis2_critical: true, business_fit: 4, technical_fit: 4, time_class: 'invest' }],
  ['ZaakWijs Online', 'Oude zaakmodule, alleen nog bij Burgerzaken', 'Zaakwijs B.V.', ['ZG.01'], 'phase_out', 'medium', 'on_premise', 21000, 40, { bio_level: 'bbn2', personal_data: 'regular', business_fit: 2, technical_fit: 2, time_class: 'eliminate', end_of_life_date: '2027-06-30' }],
  ['DocuVault DMS', 'Documentmanagement en archivering', 'Archiva Systems', ['ZG.03', 'BS.02'], 'production', 'high', 'cloud', 56000, 700, { bio_level: 'bbn2', personal_data: 'regular', dpa_status: 'yes', business_fit: 4, technical_fit: 3, time_class: 'invest' }],
  ['Burgerzaken Plus', 'BRP-bijhouding, reisdocumenten, rijbewijzen', 'Civica Software NL', ['BZ.01', 'BZ.02', 'BR.01'], 'production', 'critical', 'on_premise', 98000, 45, { bio_level: 'bbn3', personal_data: 'special', dpa_status: 'na', nis2_critical: true, business_fit: 5, technical_fit: 2, time_class: 'migrate' }],
  ['Sociaal Plein', 'Participatie, Wmo en jeugd in één pakket', 'Welzijn IT', ['SD.01', 'SD.02', 'SD.03'], 'production', 'critical', 'saas', 132000, 160, { bio_level: 'bbn3', personal_data: 'special', dpa_status: 'yes', nis2_critical: true, business_fit: 4, technical_fit: 4, time_class: 'invest' }],
  ['Jeugdzorg Registratie', 'Losse registratie jeugdhulp (vóór Sociaal Plein)', 'Welzijn IT', ['SD.03'], 'production', 'high', 'saas', 26000, 25, { bio_level: 'bbn3', personal_data: 'special', dpa_status: 'no', business_fit: 2, technical_fit: 3, time_class: 'tolerate' }],
  ['Schuldhulp Kompas', 'Dossiers schuldhulpverlening', 'Kompas Software', ['SD.04'], 'production', 'high', 'saas', 18000, 12, { personal_data: 'special', dpa_status: 'no' }],
  ['VTH Omgevingsloket', 'Vergunningverlening, toezicht en handhaving', 'Omgevingsdata B.V.', ['FL.01', 'FL.02'], 'production', 'high', 'saas', 67000, 90, { bio_level: 'bbn2', personal_data: 'regular', dpa_status: 'yes', business_fit: 4, technical_fit: 4, time_class: 'invest' }],
  ['GeoViewer', 'Kaartviewer en GIS-analyse', 'Kaartlab', ['FL.03', 'BR.03'], 'production', 'medium', 'cloud', 23000, 120, { bio_level: 'bbn1', personal_data: 'none', business_fit: 3, technical_fit: 4, time_class: 'invest' }],
  ['GIS Desktop Pro', 'Desktop-GIS voor specialisten', 'Kaartlab', ['FL.03'], 'production', 'low', 'on_premise', 14000, 8, { personal_data: 'none', business_fit: 2, technical_fit: 2, time_class: 'eliminate' }],
  ['BAG Beheer', 'Bijhouding adressen en gebouwen', 'Civica Software NL', ['BR.02'], 'production', 'high', 'on_premise', 19000, 6, { bio_level: 'bbn2', personal_data: 'regular', dpa_status: 'na' }],
  ['WOZ-Taxatie', 'WOZ-waardebepaling', 'Taxatie Partners', ['BR.04', 'BL.01'], 'production', 'high', 'saas', 41000, 15, { bio_level: 'bbn2', personal_data: 'regular', dpa_status: 'yes', business_fit: 4, technical_fit: 3, time_class: 'invest' }],
  ['Belastingen Totaal', 'Heffen en innen gemeentelijke belastingen', 'Taxatie Partners', ['BL.01', 'BL.02'], 'production', 'critical', 'saas', 76000, 30, { bio_level: 'bbn2', personal_data: 'regular', dpa_status: 'yes', nis2_critical: true }],
  ['FinPlan', 'Financiële administratie en begroting', 'Fortuna ERP', ['BV.01', 'BV.03'], 'production', 'critical', 'saas', 88000, 85, { bio_level: 'bbn2', personal_data: 'regular', dpa_status: 'yes', business_fit: 4, technical_fit: 4, time_class: 'invest' }],
  ['HR Online', 'Personeelsdossier en salarisverwerking', 'PeopleWorks', ['BV.02'], 'production', 'high', 'saas', 62000, 720, { bio_level: 'bbn2', personal_data: 'special', dpa_status: 'yes' }],
  ['Servicedesk 360', 'IT- en facilitaire meldingen', 'HelpFlow', ['BV.04', 'BV.05'], 'production', 'medium', 'saas', 29000, 720, { bio_level: 'bbn1', personal_data: 'regular', dpa_status: 'yes', business_fit: 4, technical_fit: 5, time_class: 'invest' }],
  ['Klantcontact Centrum', 'KCC-registratie en terugbelverzoeken', 'Contactwise', ['DV.01'], 'production', 'high', 'saas', 34000, 60, { personal_data: 'regular', dpa_status: 'yes' }],
  ['Gemeentesite CMS', 'Publieke website', 'WebFab', ['DV.02', 'BS.03'], 'production', 'high', 'saas', 22000, 30, { bio_level: 'bbn1', personal_data: 'none' }],
  ['Formulierenbouwer', 'E-formulieren voor inwoners en ondernemers', 'WebFab', ['DV.03'], 'production', 'medium', 'saas', 12000, 20, { personal_data: 'regular', dpa_status: 'no' }],
  ['Afspraak.nu', 'Online afspraken maken', 'Contactwise', ['DV.04'], 'production', 'medium', 'saas', 7000, 25, { personal_data: 'regular', dpa_status: 'yes' }],
  ['Raadsportaal', 'Raadsinformatie en vergaderingen', 'Democratica', ['BS.01'], 'production', 'medium', 'saas', 16000, 80, { bio_level: 'bbn1', personal_data: 'regular', dpa_status: 'yes' }],
  ['Integratieplatform', 'Midoffice en koppelingen (StUF/ZGW API)', 'Linkwise', ['ZG.04'], 'production', 'critical', 'cloud', 47000, 0, { bio_level: 'bbn2', personal_data: 'regular', dpa_status: 'yes', nis2_critical: true }],
  ['Kantoorsuite 365', 'Mail, documenten en samenwerken', 'Office Cloud Corp', ['IT.01', 'IT.03'], 'production', 'critical', 'saas', 154000, 760, { bio_level: 'bbn2', personal_data: 'regular', dpa_status: 'yes', nis2_critical: true, business_fit: 5, technical_fit: 4, time_class: 'invest' }],
  ['Chatbot Gemeente', 'AI-assistent op de website voor inwonervragen', 'Conversa AI', ['DV.01', 'DV.02'], 'production', 'medium', 'saas', 18000, 0, { is_ai_system: true, ai_risk_class: 'limited', ai_purpose: 'Beantwoorden van veelgestelde vragen van inwoners; doorverwijzen naar KCC', personal_data: 'regular', dpa_status: 'yes' }],
  ['Fraudesignalering Bijstand', 'Risicoscore op bijstandsaanvragen', 'Welzijn IT', ['SD.01'], 'development', 'high', 'saas', 30000, 10, { is_ai_system: true, personal_data: 'special', ai_purpose: 'Prioriteren van heronderzoeken bijstand' }],
  ['Enquêtetool', 'Vragenlijsten en peilingen', 'Survey Hub', [], 'production', 'low', 'saas', 3500, 40, { personal_data: 'regular' }],
  ['Peilingen Pro', 'Bewonerspeilingen (andere afdeling)', 'Poll Partners', [], 'production', 'low', 'saas', 4200, 15, {}],
  ['Data Warehouse', 'Rapportages en stuurinformatie', 'Datalytics', ['IT.04'], 'production', 'medium', 'cloud', 39000, 50, { bio_level: 'bbn2', personal_data: 'regular', dpa_status: 'yes', business_fit: 4, technical_fit: 3 }],
  ['Toegangsbeheer IAM', 'Single sign-on en provisioning', 'Identix', ['IT.02'], 'production', 'critical', 'saas', 26000, 760, { bio_level: 'bbn2', personal_data: 'regular', dpa_status: 'yes', nis2_critical: true }],
  ['Oude Intranet', 'Intranet (vervangen door Kantoorsuite)', 'WebFab', ['IT.01'], 'retired', 'low', 'on_premise', 0, 0, {}],
  ['Inkoop & Contracten', 'Contractregister en aanbestedingen', 'Fortuna ERP', ['BV.03'], 'planned', 'medium', 'saas', 15000, 20, { personal_data: 'none' }],
];

const CONTRACTS: [vendor: string, name: string, end: string, notice: number, cost: number, dpa: boolean][] = [
  ['Zaakwijs B.V.', 'Licentie & onderhoud Zaakwijs', '2027-03-31', 3, 105000, true],
  ['Welzijn IT', 'Raamovereenkomst sociaal domein', '2027-12-31', 6, 188000, true],
  ['Office Cloud Corp', 'Enterprise Agreement kantoorsuite', '2028-06-30', 3, 154000, true],
  ['Civica Software NL', 'Onderhoud burgerzaken & BAG', '2027-01-31', 3, 117000, false],
  ['Taxatie Partners', 'Belastingen en WOZ', '2027-09-30', 6, 117000, true],
  ['Contactwise', 'KCC en afspraken', '2027-02-28', 2, 41000, true],
];

const COMPONENTS: [name: string, cat: string, version: string, radar: string, eol: string | null][] = [
  ['PostgreSQL', 'database', '15', 'adopt', '2027-11-11'], ['Microsoft SQL Server', 'database', '2016', 'retire', '2026-07-14'],
  ['Windows Server', 'os', '2016', 'hold', '2027-01-12'], ['Red Hat Enterprise Linux', 'os', '9', 'adopt', null],
  ['Java', 'language', '8', 'hold', null], ['Kubernetes', 'platform', '1.30', 'adopt', null], ['StUF', 'middleware', '3.01', 'retire', null],
  ['ZGW API', 'middleware', '1.5', 'adopt', null],
];

export async function seedDemoPortfolio(db: Db, ownerId: string) {
  const T = `current_setting('app.tenant_id')::uuid`;
  const caps = new Map((await db.query('SELECT id, code FROM capabilities')).rows.map((r) => [r.code, r.id]));
  const vendors = new Map<string, string>();
  const vendor = async (n: string) => {
    if (!vendors.has(n)) vendors.set(n, (await db.query(`INSERT INTO vendors(tenant_id, name) VALUES (${T}, $1) RETURNING id`, [n])).rows[0].id);
    return vendors.get(n)!;
  };
  const orgs: Record<string, string> = {};
  for (const o of ['Dienstverlening', 'Sociaal Domein', 'Ruimte', 'Bedrijfsvoering', 'I&A']) {
    orgs[o] = (await db.query(`INSERT INTO org_units(tenant_id, name) VALUES (${T}, $1) RETURNING id`, [o])).rows[0].id;
  }
  const orgFor = (c: string[]) => c.some((x) => x.startsWith('SD')) ? orgs['Sociaal Domein'] : c.some((x) => x.startsWith('FL') || x.startsWith('BR.0')) ? orgs['Ruimte']
    : c.some((x) => x.startsWith('DV') || x.startsWith('BZ')) ? orgs['Dienstverlening'] : c.some((x) => x.startsWith('IT') || x.startsWith('ZG')) ? orgs['I&A'] : orgs['Bedrijfsvoering'];
  const contractIds = new Map<string, string>();
  for (const [v, name, end, notice, cost, dpa] of CONTRACTS) {
    const id = (await db.query(`INSERT INTO contracts(tenant_id, vendor_id, name, start_date, end_date, notice_months, annual_cost, dpa_signed)
      VALUES (${T}, $1, $2, '2023-01-01', $3, $4, $5, $6) RETURNING id`, [await vendor(v), name, end, notice, cost, dpa])).rows[0].id;
    contractIds.set(v, id);
  }
  const appIds = new Map<string, string>();
  let i = 0;
  for (const [name, desc, v, capCodes, lifecycle, crit, hosting, cost, users, extra] of APPS) {
    const e = extra ?? {};
    const verified = i % 3 === 0 ? 'now()' : i % 3 === 1 ? `now() - interval '400 days'` : 'NULL';
    const owner = i % 4 === 3 ? null : ownerId;
    const id = (await db.query(`INSERT INTO applications(tenant_id, name, short_description, vendor_id, contract_id, lifecycle, criticality, hosting, annual_cost, user_count,
        org_unit_id, business_owner_id, technical_owner_id, bio_level, personal_data, dpa_status, nis2_critical, is_ai_system, ai_risk_class, ai_purpose,
        business_fit, technical_fit, time_class, end_of_life_date, last_verified_at, created_by)
      VALUES (${T}, $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23, ${verified}, $24) RETURNING id`,
      [name, desc, await vendor(v), contractIds.get(v) ?? null, lifecycle, crit, hosting, cost, users, orgFor(capCodes), owner, i % 2 ? ownerId : null,
       e.bio_level ?? null, e.personal_data ?? null, e.dpa_status ?? null, e.nis2_critical ?? false, e.is_ai_system ?? false, e.ai_risk_class ?? null,
       e.ai_purpose ?? null, e.business_fit ?? null, e.technical_fit ?? null, e.time_class ?? null, e.end_of_life_date ?? null, ownerId])).rows[0].id;
    appIds.set(name, id);
    for (const c of capCodes) if (caps.has(c)) await db.query(`INSERT INTO application_capabilities(tenant_id, application_id, capability_id) VALUES (${T}, $1, $2)`, [id, caps.get(c)]);
    i++;
  }
  const comp = new Map<string, string>();
  for (const [name, cat, ver, radar, eol] of COMPONENTS) {
    comp.set(name, (await db.query(`INSERT INTO components(tenant_id, name, category, version_label, radar, end_of_life_date) VALUES (${T}, $1,$2,$3,$4,$5) RETURNING id`, [name, cat, ver, radar, eol])).rows[0].id);
  }
  const ac: [string, string][] = [['Burgerzaken Plus', 'Microsoft SQL Server'], ['Burgerzaken Plus', 'Windows Server'], ['BAG Beheer', 'Microsoft SQL Server'],
    ['ZaakWijs Online', 'Java'], ['ZaakWijs Online', 'Windows Server'], ['Integratieplatform', 'StUF'], ['Integratieplatform', 'ZGW API'], ['Integratieplatform', 'Kubernetes'],
    ['Data Warehouse', 'PostgreSQL'], ['GIS Desktop Pro', 'Windows Server'], ['GeoViewer', 'PostgreSQL']];
  for (const [a, c] of ac) await db.query(`INSERT INTO application_components(tenant_id, application_id, component_id) VALUES (${T}, $1, $2)`, [appIds.get(a), comp.get(c)]);
  const rel: [string, string, string, string][] = [
    ['Zaakwijs', 'Integratieplatform', 'interface', 'ZGW API'], ['Integratieplatform', 'Burgerzaken Plus', 'interface', 'StUF-BG'],
    ['Integratieplatform', 'DocuVault DMS', 'interface', 'CMIS'], ['Sociaal Plein', 'Integratieplatform', 'interface', 'ZGW API'],
    ['Formulierenbouwer', 'Zaakwijs', 'data_flow', 'REST'], ['Klantcontact Centrum', 'Zaakwijs', 'interface', 'REST'],
    ['VTH Omgevingsloket', 'Zaakwijs', 'interface', 'ZGW API'], ['Belastingen Totaal', 'WOZ-Taxatie', 'data_flow', 'SFTP'],
    ['Belastingen Totaal', 'FinPlan', 'data_flow', 'SFTP'], ['Data Warehouse', 'Sociaal Plein', 'depends_on', 'ODBC'],
    ['Data Warehouse', 'FinPlan', 'depends_on', 'API'], ['Zaakwijs', 'Toegangsbeheer IAM', 'depends_on', 'SAML'],
    ['Sociaal Plein', 'Toegangsbeheer IAM', 'depends_on', 'OIDC'], ['GeoViewer', 'BAG Beheer', 'data_flow', 'WFS'],
  ];
  for (const [s, t, type, proto] of rel) await db.query(`INSERT INTO relations(tenant_id, source_id, target_id, type, protocol) VALUES (${T}, $1,$2,$3,$4)`, [appIds.get(s), appIds.get(t), type, proto]);
  const init = async (name: string, status: string, start: string, end: string, budget: number, apps: [string, string][]) => {
    const id = (await db.query(`INSERT INTO initiatives(tenant_id, name, status, start_date, end_date, budget, owner_id, description) VALUES (${T}, $1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [name, status, start, end, budget, ownerId, `Voorbeeldinitiatief: ${name}`])).rows[0].id;
    for (const [a, impact] of apps) await db.query(`INSERT INTO initiative_applications(tenant_id, initiative_id, application_id, impact) VALUES (${T}, $1,$2,$3)`, [id, appIds.get(a), impact]);
  };
  await init('Uitfaseren ZaakWijs Online', 'in_progress', '2026-10-01', '2027-06-30', 45000, [['ZaakWijs Online', 'retire'], ['Zaakwijs', 'change']]);
  await init('Burgerzaken naar de cloud', 'approved', '2027-03-01', '2027-12-31', 180000, [['Burgerzaken Plus', 'migrate'], ['BAG Beheer', 'migrate']]);
  await init('Consolidatie enquêtetools', 'proposed', '2027-01-15', '2027-04-30', 8000, [['Enquêtetool', 'change'], ['Peilingen Pro', 'retire']]);
  await init('StUF naar ZGW API', 'in_progress', '2026-06-01', '2027-09-30', 95000, [['Integratieplatform', 'change']]);
  await db.query(`INSERT INTO custom_field_defs(tenant_id, key, label, type, options, sort) VALUES (${T}, 'cloud_ready', 'Cloud-ready', 'select', '{ja,nee,onbekend}', 1),
    (${T}, 'functioneel_beheer', 'Functioneel beheer', 'text', '{}', 2)`);
}
