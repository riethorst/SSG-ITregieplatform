/** Tenant templates: capability models to start from (fast onboarding for MSPs / municipalities). */

type Cap = { code: string; name: string; children?: { code: string; name: string }[] };

/** Simplified, based on GEMMA reference components (VNG Realisatie). Not the official full model. */
export const GEMMA: Cap[] = [
  { code: 'DV', name: 'Dienstverlening & klantcontact', children: [
    { code: 'DV.01', name: 'Klantcontactsysteem (KCS)' }, { code: 'DV.02', name: 'Website / CMS' }, { code: 'DV.03', name: 'E-formulieren' },
    { code: 'DV.04', name: 'Afsprakenbeheer' }, { code: 'DV.05', name: 'Mijn-omgeving / portaal' }] },
  { code: 'ZG', name: 'Zaakgericht werken', children: [
    { code: 'ZG.01', name: 'Zaakafhandelcomponent' }, { code: 'ZG.02', name: 'Zaakregistratiecomponent' }, { code: 'ZG.03', name: 'Documentregistratiecomponent (DMS)' },
    { code: 'ZG.04', name: 'Midoffice / integratievoorziening' }] },
  { code: 'BR', name: 'Basisregistraties', children: [
    { code: 'BR.01', name: 'Basisregistratie Personen (BRP)' }, { code: 'BR.02', name: 'Basisregistratie Adressen en Gebouwen (BAG)' },
    { code: 'BR.03', name: 'Basisregistratie Grootschalige Topografie (BGT)' }, { code: 'BR.04', name: 'WOZ-administratie' }] },
  { code: 'BZ', name: 'Burgerzaken', children: [{ code: 'BZ.01', name: 'Burgerzakensysteem' }, { code: 'BZ.02', name: 'Reisdocumenten & rijbewijzen' }] },
  { code: 'SD', name: 'Sociaal domein', children: [
    { code: 'SD.01', name: 'Participatie & inkomen' }, { code: 'SD.02', name: 'Wmo' }, { code: 'SD.03', name: 'Jeugd' }, { code: 'SD.04', name: 'Schuldhulpverlening' }] },
  { code: 'FL', name: 'Fysieke leefomgeving', children: [
    { code: 'FL.01', name: 'Vergunningverlening, toezicht & handhaving (VTH)' }, { code: 'FL.02', name: 'Omgevingswet / DSO-koppeling' },
    { code: 'FL.03', name: 'Geo-informatie (GIS)' }, { code: 'FL.04', name: 'Beheer openbare ruimte' }] },
  { code: 'BL', name: 'Belastingen', children: [{ code: 'BL.01', name: 'Belastingsysteem' }, { code: 'BL.02', name: 'Heffen & innen' }] },
  { code: 'BV', name: 'Bedrijfsvoering', children: [
    { code: 'BV.01', name: 'Financiën' }, { code: 'BV.02', name: 'HR & salaris' }, { code: 'BV.03', name: 'Inkoop & contractbeheer' },
    { code: 'BV.04', name: 'Servicemanagement (ITSM)' }, { code: 'BV.05', name: 'Facilitair' }] },
  { code: 'BS', name: 'Bestuur & informatiehuishouding', children: [
    { code: 'BS.01', name: 'Raadsinformatiesysteem' }, { code: 'BS.02', name: 'Archief / e-Depot' }, { code: 'BS.03', name: 'Publicatievoorziening (Woo)' }] },
  { code: 'IT', name: 'Generieke IT-voorzieningen', children: [
    { code: 'IT.01', name: 'Werkplek & samenwerken' }, { code: 'IT.02', name: 'Identity & access management' }, { code: 'IT.03', name: 'Communicatie (mail/chat)' },
    { code: 'IT.04', name: 'Data & BI' }] },
];

export const GENERIC: Cap[] = [
  { code: 'C', name: 'Klant & markt', children: [{ code: 'C.1', name: 'CRM & verkoop' }, { code: 'C.2', name: 'Marketing' }, { code: 'C.3', name: 'Klantenservice' }] },
  { code: 'P', name: 'Primair proces', children: [{ code: 'P.1', name: 'Productie / dienstverlening' }, { code: 'P.2', name: 'Planning' }, { code: 'P.3', name: 'Logistiek' }] },
  { code: 'F', name: 'Financiën', children: [{ code: 'F.1', name: 'Boekhouding' }, { code: 'F.2', name: 'Facturatie' }, { code: 'F.3', name: 'Inkoop' }] },
  { code: 'H', name: 'Mens & organisatie', children: [{ code: 'H.1', name: 'HR & salaris' }, { code: 'H.2', name: 'Leren & ontwikkelen' }] },
  { code: 'I', name: 'IT & informatie', children: [{ code: 'I.1', name: 'Werkplek & samenwerken' }, { code: 'I.2', name: 'Identity & access' }, { code: 'I.3', name: 'Data & BI' }, { code: 'I.4', name: 'Servicemanagement' }] },
];
