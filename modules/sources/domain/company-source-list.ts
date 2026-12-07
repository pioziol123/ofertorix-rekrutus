import type {
  AshbyCompanySource,
  BambooHrCompanySource,
  BreezyHrCompanySource,
  CareersPageCompanySource,
  ComeetCompanySource,
  CompanySource,
  GemCompanySource,
  GreenhouseCompanySource,
  HiBobCompanySource,
  JazzHrCompanySource,
  LeverCompanySource,
  LuccaCompanySource,
  NodiCompanySource,
  PersonioCompanySource,
  PinpointCompanySource,
  RecruiteeCompanySource,
  RipplingCompanySource,
  TeamtailorCompanySource,
  WorkableCompanySource,
  WorkdayCompanySource,
  ZohoRecruitCompanySource,
} from './company-sources.ts'

/**
 * The entries of the list of company sources (CL-R01, L1-R01, AS-R01,
 * GH-R01, BH-R01, TT-R01, WK-R01, RC-R01, WD-R01,
 * RP-R01, JZ-R01, BZ-R01, PS-R01, CM-R01, PP-R01, GM-R01, ZH-R01, ND-R01, HB-R01, LC-R01, CS-R02, CB-R02, CJ-R02, CO-R02, C9-R02, CC-R02, CN-R02, CI-R02). Adding a company on a service with a connector is a new entry here and needs no
 * other change; a withdrawn company is disabled, not removed (CL-R12).
 */
const lever = (
  company: string,
  companyName: string,
  region: 'us' | 'eu',
): LeverCompanySource => ({
  service: 'lever',
  company,
  companyName,
  region,
  enabled: true,
})

const ashby = (board: string, companyName: string): AshbyCompanySource => ({
  service: 'ashby',
  company: board,
  companyName,
  enabled: true,
})

const greenhouse = (
  board: string,
  companyName: string,
): GreenhouseCompanySource => ({
  service: 'greenhouse',
  company: board,
  companyName,
  enabled: true,
})

const bamboohr = (
  company: string,
  companyName: string,
): BambooHrCompanySource => ({
  service: 'bamboohr',
  company,
  companyName,
  enabled: true,
})

const teamtailor = (
  company: string,
  companyName: string,
  host: string,
): TeamtailorCompanySource => ({
  service: 'teamtailor',
  company,
  companyName,
  host,
  enabled: true,
})

const workable = (
  board: string,
  companyName: string,
): WorkableCompanySource => ({
  service: 'workable',
  company: board,
  companyName,
  enabled: true,
})

const recruitee = (
  company: string,
  companyName: string,
  host: string,
): RecruiteeCompanySource => ({
  service: 'recruitee',
  company,
  companyName,
  host,
  enabled: true,
})

const workday = (
  tenant: string,
  companyName: string,
  host: string,
  site: string,
  filter?: WorkdayCompanySource['filter'],
): WorkdayCompanySource => ({
  service: 'workday',
  company: tenant,
  companyName,
  host,
  site,
  ...(filter ? { filter } : {}),
  enabled: true,
})

const rippling = (
  board: string,
  companyName: string,
): RipplingCompanySource => ({
  service: 'rippling',
  company: board,
  companyName,
  enabled: true,
})

const jazzhr = (company: string, companyName: string): JazzHrCompanySource => ({
  service: 'jazzhr',
  company,
  companyName,
  enabled: true,
})

const breezyhr = (
  company: string,
  companyName: string,
): BreezyHrCompanySource => ({
  service: 'breezyhr',
  company,
  companyName,
  enabled: true,
})

const personio = (
  company: string,
  companyName: string,
): PersonioCompanySource => ({
  service: 'personio',
  company,
  companyName,
  enabled: true,
})

const gem = (company: string, companyName: string): GemCompanySource => ({
  service: 'gem',
  company,
  companyName,
  enabled: true,
})

const zohorecruit = (
  company: string,
  companyName: string,
  host: string,
): ZohoRecruitCompanySource => ({
  service: 'zohorecruit',
  company,
  companyName,
  host,
  enabled: true,
})

const hibob = (company: string, companyName: string): HiBobCompanySource => ({
  service: 'hibob',
  company,
  companyName,
  enabled: true,
})

const lucca = (company: string, companyName: string): LuccaCompanySource => ({
  service: 'lucca',
  company,
  companyName,
  enabled: true,
})

/** A company's own careers page with a connector of its own (CS-R02, CB-R02, CJ-R02, CO-R02, C9-R02, CC-R02, CN-R02, CI-R02). */
const careersPage = (
  company: CareersPageCompanySource['company'],
  companyName: string,
): CareersPageCompanySource => ({
  service: 'careers',
  company,
  companyName,
  enabled: true,
})

const nodi = (company: string, companyName: string): NodiCompanySource => ({
  service: 'nodi',
  company,
  companyName,
  enabled: true,
})

const pinpoint = (
  company: string,
  companyName: string,
): PinpointCompanySource => ({
  service: 'pinpoint',
  company,
  companyName,
  enabled: true,
})

/**
 * A Comeet list holds no key: each sync reads it from `careersPage`
 * (CM-R03).
 */
const comeet = (
  company: string,
  companyName: string,
  uid: string,
  careersPage: string,
): ComeetCompanySource => ({
  service: 'comeet',
  company,
  companyName,
  uid,
  careersPage,
  enabled: true,
})

/**
 * Zendesk's filter (WD-R03): the job family groups Engineering and
 * Information Technology Group.
 */
const zendeskEngineering = {
  jobFamilyGroup: [
    '5c7e2781e58b013cfae0600047618a63',
    '1815d3ad6904104bcf0cc0ab3f006a3b',
  ],
}

export const companySources: readonly CompanySource[] = [
  lever('1inch', '1inch', 'us'),
  lever('contentsquare', 'Contentsquare', 'us'),
  lever('truv', 'Truv', 'us'),
  lever('metabase', 'Metabase', 'us'),
  lever('superside', 'Superside', 'us'),
  lever('toptal', 'Toptal', 'us'),
  lever('fly', 'Fly.io', 'us'),
  lever('coinspaid', 'Coinspaid', 'eu'),
  lever('pnlfin', 'Finom', 'eu'),
  ashby('block-labs', 'Block Labs'),
  ashby('Cyberhaven', 'Cyberhaven'),
  ashby('lemlist', 'lemlist'),
  ashby('ruby-labs', 'Ruby Labs'),
  ashby('chilipiper', 'Chili Piper'),
  ashby('roompricegenie', 'RoomPriceGenie'),
  ashby('theydo', 'TheyDo'),
  ashby('zapier', 'Zapier'),
  ashby('keyrock', 'Keyrock'),
  ashby('tigerdata', 'Tiger Data'),
  ashby('patrianna', 'Patrianna'),
  ashby('1password', '1Password'),
  ashby('lightdash', 'Lightdash'),
  ashby('deepnote', 'Deepnote'),
  ashby('goteleport', 'Teleport'),
  ashby('kit', 'Kit'),
  ashby('linear', 'Linear'),
  ashby('localstack', 'LocalStack'),
  ashby('mazedesign', 'Maze'),
  ashby('mistral.ai', 'Mistral AI'),
  ashby('n8n', 'n8n'),
  ashby('supabase', 'Supabase'),
  ashby('triggerdev', 'Trigger.dev'),
  ashby('expensify', 'Expensify'),
  ashby('helpscout', 'Help Scout'),
  ashby('kraken.com', 'Kraken'),
  ashby('nango', 'Nango'),
  ashby('oyster', 'Oyster'),
  ashby('revenuecat', 'RevenueCat'),
  ashby('testgorilla', 'TestGorilla'),
  ashby('clickhouse', 'ClickHouse'),
  ashby('docker', 'Docker'),
  ashby('elevenlabs', 'ElevenLabs'),
  ashby('resend', 'Resend'),
  ashby('temporal', 'Temporal'),
  ashby('posthog', 'PostHog'),
  ashby('buffer', 'Buffer'),
  ashby('weaviate', 'Weaviate'),
  ashby('stickermule', 'Sticker Mule'),
  ashby('duck-duck-go', 'DuckDuckGo'),
  ashby('pandadoc', 'PandaDoc'),
  ashby('raycast', 'Raycast'),
  ashby('hadrian-automation', 'Hadrian'),
  ashby('baseten', 'Baseten'),
  ashby('whoop', 'WHOOP'),
  ashby('cowboyspace', 'Cowboy Space'),
  ashby('brainco', 'BrainCo'),
  ashby('AeroVect', 'AeroVect'),
  ashby('parallel', 'Parallel'),
  ashby('swarmaero', 'Swarm Aero'),
  ashby('Abridge', 'Abridge'),
  ashby('omni', 'Omni'),
  ashby('sunday', 'Sunday'),
  ashby('XDOF', 'XDOF'),
  ashby('periodic-labs', 'Periodic Labs'),
  ashby('cuspai', 'CuspAI'),
  ashby('droyd', 'Droyd'),
  ashby('chaidiscovery', 'Chai Discovery'),
  ashby('aiuc', 'AIUC'),
  ashby('Applied Compute', 'Applied Compute'),
  ashby('Capable', 'Capable'),
  ashby('generalintuition-medal', 'General Intuition'),
  ashby('town', 'Town'),
  ashby('luminai', 'Luminai'),
  ashby('superdial', 'SuperDial'),
  ashby('adaptivesecurity', 'Adaptive Security'),
  ashby('veeda-ai', 'Veeda AI'),
  ashby('welltheory', 'Well Theory'),
  ashby('Lance', 'Lance'),
  ashby('lapel', 'Lapel'),
  ashby('laurel', 'Laurel'),
  ashby('lightspark', 'Lightspark'),
  ashby('mystenlabs', 'Mysten Labs'),
  ashby('Raindrop', 'Raindrop'),
  ashby('sabi', 'Sabi'),
  ashby('American Terawatt', 'American Terawatt'),
  ashby('titan', 'Titan'),
  ashby('critical-energy', 'Critical Energy'),
  ashby('dittoai', 'Ditto AI'),
  ashby('MotherDuck', 'MotherDuck'),
  ashby('gridwise', 'Gridwise'),
  ashby('poolside', 'Poolside'),
  ashby('theacademysf', 'The Academy SF'),
  ashby('publicinterestco', 'Public Interest Co'),
  ashby('tachyon', 'Tachyon'),
  ashby('guild', 'Guild'),
  ashby('synctera', 'Synctera'),
  greenhouse('goodnotes', 'Goodnotes'),
  greenhouse('starburst', 'Starburst'),
  greenhouse('nebius', 'Nebius'),
  greenhouse('smartcatplatforminc', 'Smartcat'),
  greenhouse('fundraiseup-usa', 'Fundraise Up'),
  greenhouse('binance', 'Binance'),
  greenhouse('toloka', 'Toloka'),
  greenhouse('remotecom', 'Remote.com'),
  greenhouse('canonical', 'Canonical'),
  greenhouse('grafanalabs', 'Grafana Labs'),
  greenhouse('sourcegraph91', 'Sourcegraph'),
  greenhouse('assemblyai', 'AssemblyAI'),
  greenhouse('ledgy', 'Ledgy'),
  greenhouse('lokalise', 'Lokalise'),
  greenhouse('airbnb', 'Airbnb'),
  greenhouse('chainguard', 'Chainguard'),
  greenhouse('cloudflare', 'Cloudflare'),
  greenhouse('coinbase', 'Coinbase'),
  greenhouse('customerio', 'Customer.io'),
  greenhouse('datadog', 'Datadog'),
  greenhouse('elastic', 'Elastic'),
  greenhouse('gitlab', 'GitLab'),
  greenhouse('mozilla', 'Mozilla'),
  greenhouse('stripe', 'Stripe'),
  greenhouse('tailscale', 'Tailscale'),
  greenhouse('wikimedia', 'Wikimedia Foundation'),
  greenhouse('ghost', 'Ghost'),
  greenhouse('pulumicorporation', 'Pulumi'),
  greenhouse('pandadoc', 'PandaDoc'),
  greenhouse('fivetran', 'Fivetran'),
  greenhouse('vardaspace', 'Varda Space Industries'),
  greenhouse('stokespacetechnologies', 'Stoke Space'),
  greenhouse('panthalassa', 'Panthalassa'),
  greenhouse('peregrinetechnologies', 'Peregrine Technologies'),
  greenhouse('bvnk', 'BVNK'),
  greenhouse('withorb', 'Orb'),
  greenhouse('karat', 'Karat'),
  greenhouse('generallegalllp', 'General Legal'),
  greenhouse('aptoslabs', 'Aptos Labs'),
  greenhouse('sesolabor', 'Seso'),
  greenhouse('omenai', 'Omen AI'),
  greenhouse('vivodyne', 'Vivodyne'),
  bamboohr('chainstack', 'Chainstack'),
  bamboohr('mercuryo', 'Mercuryo'),
  bamboohr('toyou', 'ToYou'),
  bamboohr('prezi', 'Prezi'),
  bamboohr('wildix', 'Wildix'),
  bamboohr('appewa', 'Appewa'),
  bamboohr('verto', 'Verto'),
  teamtailor('sweatcoin', 'Sweatcoin', 'sweatcoin.teamtailor.com'),
  teamtailor('alberblanc', 'Àlber Blanc', 'alberblanc.teamtailor.com'),
  teamtailor('noda', 'Noda', 'join.noda.live'),
  teamtailor('playnetic', 'Playnetic', 'careers.playnetic.com'),
  teamtailor('replika', 'Replika', 'careers.replika.com'),
  teamtailor('tecalliance', 'TecAlliance', 'career.tecalliance.net'),
  teamtailor('fxcintel', 'FXC Intelligence', 'fxcintel.teamtailor.com'),
  teamtailor('utorg', 'Utorg', 'utorg.teamtailor.com'),
  teamtailor('korial', 'Korial', 'careers.korial.com'),
  workable('brandbastion', 'BrandBastion'),
  workable('feeldco', 'Feeld'),
  workable('thesoul-publishing-1', 'TheSoul Publishing'),
  workable('infiterra', 'Infiterra'),
  workable('huggingface', 'Hugging Face'),
  workable('doist', 'Doist'),
  workable('usemate', 'Checkmate'),
  recruitee('hostaway', 'Hostaway', 'careers.hostaway.com'),
  recruitee('novakidteachers', 'Novakid', 'novakidteachers.recruitee.com'),
  recruitee('redsky', 'Red Sky', 'redsky.recruitee.com'),
  recruitee('wallarm', 'Wallarm', 'wallarm.recruitee.com'),
  workday('zendesk', 'Zendesk', 'zendesk.wd1', 'zendesk', zendeskEngineering),
  workday('semrush', 'Semrush', 'semrush.wd5', 'semrushcareers'),
  workday('postman', 'Postman', 'postman.wd108', 'careers'),
  rippling('prisma-careers', 'Prisma'),
  rippling('chess', 'Chess.com'),
  rippling('dub', 'Dub'),
  rippling('highlight-careers', 'Highlight'),
  jazzhr('digitalalchemylimited', 'Digital Alchemy'),
  jazzhr('codekeeper', 'Codekeeper'),
  breezyhr('social-discovery-ventures', 'Social Discovery Group'),
  breezyhr('alliance', 'Alliance'),
  personio('vivid', 'Vivid Money'),
  comeet('musegroup', 'Muse Group', 'FA.001', 'https://www.mu.se/vacancies'),
  comeet('superplay', 'SuperPlay', '28.003', 'https://superplay.co/careers/'),
  comeet('chaoslabs', 'Chaos Labs', 'E8.007', 'https://chaoslabs.xyz/careers'),
  pinpoint('tabby', 'Tabby'),
  gem('rootly', 'Rootly'),
  gem('theburntapp-com', 'Burnt'),
  zohorecruit('effvision', 'Effvision', 'careers.effvision.com'),
  nodi('dlocal', 'dLocal'),
  hibob('join-tangem', 'Tangem'),
  lucca('tremau', 'Tremau'),
  careersPage('skyro', 'Skyro'),
  careersPage('bending-spoons', 'Bending Spoons'),
  careersPage('jet-bi', 'JET BI'),
  careersPage('outside-digital', 'Outside Digital'),
  careersPage('b9', 'B9'),
  careersPage('scalable-solutions', 'Scalable Solutions'),
  careersPage('onde', 'Onde'),
  careersPage('immigram', 'Immigram'),
]
