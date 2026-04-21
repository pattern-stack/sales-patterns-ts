/**
 * HubSpot seed plan — four pipelines, static data, idempotent.
 *
 * Pipelines:
 *   - Sales Pipeline    — HubSpot default; we DON'T create, just seed deals into it
 *   - Prospecting       — programmatic create; pre-qualification work
 *   - Renewals          — programmatic create; existing-customer renewals
 *   - Partnerships      — programmatic create; co-sell / integration deals
 *
 * Every record is static: name-to-name lookups, idempotent on rerun.
 * Contacts are hand-authored per company (2-3 each). Deals reference
 * companies + contacts by name/email. The seed script resolves name →
 * HubSpot id at runtime.
 *
 * Stage names intentionally vary across pipelines so `suggestCanonicalState`
 * (heuristic keyword match in src/modules/crm/adapters/salesforce-mapper.ts)
 * is exercised under realistic multi-org vocabulary — not just SFDC defaults.
 */
import { COMPANIES } from './companies';

// ────────────────────────────────────────────────────────────────
// Custom properties
// ────────────────────────────────────────────────────────────────

export interface CustomPropertyDef {
  /** Target object type — routed to /crm/v3/properties/{objectType} */
  objectType: 'deals' | 'companies' | 'contacts';
  name: string;        // internal name (snake_case)
  label: string;       // UI label
  type: 'string' | 'number' | 'enumeration' | 'bool' | 'date' | 'datetime';
  fieldType: 'text' | 'textarea' | 'number' | 'select' | 'checkbox' | 'date' | 'booleancheckbox';
  groupName: string;   // property group (dealinformation, companyinformation, contactinformation)
  description?: string;
  /** For enumeration type — picklist values */
  options?: Array<{ label: string; value: string; displayOrder: number }>;
}

export const CUSTOM_PROPERTIES: CustomPropertyDef[] = [
  {
    objectType: 'deals',
    name: 'meridian_custom_arr',
    label: 'Custom ARR (Meridian)',
    type: 'number',
    fieldType: 'number',
    groupName: 'dealinformation',
    description: 'Meridian annual recurring revenue — custom property for D9 schema-sync testbed',
  },
  {
    // Partitions the 22 seeded deals since HubSpot Developer Sandbox caps at
    // 1 deal pipeline. Semantic "pipeline" membership travels via this prop,
    // not via HubSpot's real pipeline system. When we move to a paid portal
    // (or on the full HubSpot CRM adapter) this prop becomes redundant.
    objectType: 'deals',
    name: 'deal_category',
    label: 'Deal Category',
    type: 'enumeration',
    fieldType: 'select',
    groupName: 'dealinformation',
    description: 'Semantic pipeline (Sales / Prospecting / Renewals / Partnerships) — partitions seed deals inside the single HubSpot pipeline',
    options: [
      { label: 'Sales',        value: 'sales',        displayOrder: 0 },
      { label: 'Prospecting',  value: 'prospecting',  displayOrder: 1 },
      { label: 'Renewals',     value: 'renewals',     displayOrder: 2 },
      { label: 'Partnerships', value: 'partnerships', displayOrder: 3 },
    ],
  },
  {
    objectType: 'companies',
    name: 'meridian_tier',
    label: 'Meridian Tier',
    type: 'enumeration',
    fieldType: 'select',
    groupName: 'companyinformation',
    description: 'Account tier assigned by the Meridian seed',
    options: [
      { label: 'Platinum', value: 'platinum', displayOrder: 0 },
      { label: 'Gold', value: 'gold', displayOrder: 1 },
      { label: 'Silver', value: 'silver', displayOrder: 2 },
      { label: 'Bronze', value: 'bronze', displayOrder: 3 },
    ],
  },
  {
    objectType: 'contacts',
    name: 'engagement_source',
    label: 'Engagement Source',
    type: 'string',
    fieldType: 'text',
    groupName: 'contactinformation',
    description: 'Free-text origin of contact engagement (event, referral, outbound, etc.)',
  },
];

// ────────────────────────────────────────────────────────────────
// Pipeline + stage definitions
// ────────────────────────────────────────────────────────────────

export interface StageDef {
  /** Internal label we use to cross-reference from deals; NOT the HubSpot id (that's minted on create). */
  key: string;
  label: string;
  /** 0–1 — maps to HubSpot's `metadata.probability` as a decimal-string. */
  probability: number;
  isClosed: boolean;
  isWon: boolean;
}

export interface PipelineDef {
  /** Internal key — cross-reference target from deals. */
  key: string;
  /** HubSpot display label. */
  label: string;
  /**
   * `managed` means HubSpot creates + maintains this pipeline by default and
   * we don't programmatically create it — we just discover its id at seed time.
   * `custom` means we create via POST /crm/v3/pipelines/deals.
   */
  kind: 'managed' | 'custom';
  stages: StageDef[];
}

export const PIPELINES: PipelineDef[] = [
  {
    key: 'sales',
    label: 'Sales Pipeline',
    kind: 'managed', // HubSpot default pipeline — the ONLY pipeline on free tier
    stages: [
      { key: 'appointmentscheduled',       label: 'Appointment Scheduled',     probability: 0.2, isClosed: false, isWon: false },
      { key: 'qualifiedtobuy',             label: 'Qualified To Buy',          probability: 0.4, isClosed: false, isWon: false },
      { key: 'presentationscheduled',      label: 'Presentation Scheduled',    probability: 0.6, isClosed: false, isWon: false },
      { key: 'decisionmakerboughtin',      label: 'Decision Maker Bought-In',  probability: 0.8, isClosed: false, isWon: false },
      { key: 'contractsent',               label: 'Contract Sent',             probability: 0.9, isClosed: false, isWon: false },
      { key: 'closedwon',                  label: 'Closed Won',                probability: 1.0, isClosed: true,  isWon: true  },
      { key: 'closedlost',                 label: 'Closed Lost',               probability: 0.0, isClosed: true,  isWon: false },
    ],
  },
];

/**
 * Deal-category → Sales Pipeline stage remap.
 *
 * HubSpot Developer Sandbox caps at 1 deal pipeline (multi-pipeline is paid).
 * Our seed data still uses category-specific stage keys (e.g. `renewed`,
 * `first_touch`, `co_sell_activated`) to preserve the semantic pipeline
 * narrative. Seed-time we remap each category's stage keys onto the 7 Sales
 * Pipeline stages so every deal lands in one pipeline. The `deal_category`
 * custom property carries the original category so we can partition for
 * reporting and so the eventual HubSpot CRM adapter has a test signal for
 * multi-pipeline-on-paid-portals when we migrate.
 *
 * Empty key means the stage doesn't exist in the category → the category's
 * own defaults apply (e.g. sales keys pass through unchanged).
 */
export const STAGE_REMAP_TO_SALES: Record<string, Record<string, string>> = {
  sales: {
    // identity — all 7 sales keys ARE the target
    appointmentscheduled: 'appointmentscheduled',
    qualifiedtobuy:        'qualifiedtobuy',
    presentationscheduled: 'presentationscheduled',
    decisionmakerboughtin: 'decisionmakerboughtin',
    contractsent:          'contractsent',
    closedwon:             'closedwon',
    closedlost:            'closedlost',
  },
  prospecting: {
    new_lead:        'appointmentscheduled',
    researching:     'appointmentscheduled',
    first_touch:     'appointmentscheduled',
    meeting_booked:  'qualifiedtobuy',
    qualified:       'presentationscheduled',
    disqualified:    'closedlost',
  },
  renewals: {
    upcoming_renewal: 'decisionmakerboughtin',
    renewal_outreach: 'decisionmakerboughtin',
    under_review:     'decisionmakerboughtin',
    in_negotiation:   'contractsent',
    renewed:          'closedwon',
    churned:          'closedlost',
  },
  partnerships: {
    intro_call:         'appointmentscheduled',
    joint_planning:     'qualifiedtobuy',
    agreement_drafting: 'contractsent',
    co_sell_activated:  'decisionmakerboughtin',
    launched:           'closedwon',
    paused:             'closedlost',
  },
};

// ────────────────────────────────────────────────────────────────
// Company subsets (pick from the Meridian 40)
// ────────────────────────────────────────────────────────────────

/** Companies that show up in the Sales Pipeline — primary Meridian names. */
export const SALES_COMPANIES = [
  'Linear', 'PostHog', 'Vercel', 'Retool', 'Supabase',
  'Clerk', 'Sentry', 'LaunchDarkly',
] as const;

/** Companies whose deals appear in the Renewals pipeline — subset of Sales (existing customers). */
export const RENEWALS_COMPANIES = ['Linear', 'Vercel', 'Sentry', 'LaunchDarkly'] as const;

/** Companies that are still in Prospecting — NOT in Sales (earlier funnel). */
export const PROSPECTING_COMPANIES = [
  'Railway', 'Render', 'PlanetScale', 'Axiom', 'Statsig',
] as const;

/** Partnerships pipeline — integration partners, authored inline (not all in Meridian canon). */
export interface PartnerCompany {
  name: string;
  website: string;
  industry: string;
  city: string;
  state: string;
  description: string;
}

export const PARTNERSHIP_COMPANIES: PartnerCompany[] = [
  { name: 'Cloudflare', website: 'https://cloudflare.com', industry: 'Technology', city: 'San Francisco', state: 'CA', description: 'Edge network + security + Workers platform partnership' },
  { name: 'Stripe', website: 'https://stripe.com', industry: 'Financial Services', city: 'San Francisco', state: 'CA', description: 'Payments + billing co-sell partner' },
  { name: 'Zapier', website: 'https://zapier.com', industry: 'Technology', city: 'San Francisco', state: 'CA', description: 'Workflow automation integration partner' },
  { name: 'Segment', website: 'https://segment.com', industry: 'Technology', city: 'San Francisco', state: 'CA', description: 'Customer data platform integration' },
  { name: 'AWS Activate', website: 'https://aws.amazon.com/activate', industry: 'Technology', city: 'Seattle', state: 'WA', description: 'AWS startup / ISV activation program' },
];

// ────────────────────────────────────────────────────────────────
// Contacts — 2-3 per company, static, deterministic emails
// ────────────────────────────────────────────────────────────────

export interface ContactDef {
  firstName: string;
  lastName: string;
  email: string;
  jobTitle: string;
  /** Internal name of the Meridian/Partnership company this contact works at. */
  companyName: string;
  engagementSource?: string;
}

/** Helper: derive an email from a person's name + a company's domain. */
function email(first: string, last: string, domain: string): string {
  return `${first.toLowerCase()}.${last.toLowerCase()}@${domain}`;
}

/**
 * FICTIONAL contacts — invented names at real company domains.
 *
 * Prior revision used real executive names from public sources (founder
 * bios, team pages, etc.) which is PII we shouldn't be seeding into a
 * sandbox we'll share screenshots / LLM prompts / demos from. All 44
 * entries below are invented — no accidental collision with real
 * employees of these companies intended. Shape, role mix, and engagement
 * sources preserved so sync smokes exercise identical code paths.
 */
export const CONTACTS: ContactDef[] = [
  // ── Sales Pipeline companies (3 contacts each) ──────────────
  { firstName: 'Morgan',  lastName: 'Ashwood',    email: email('morgan', 'ashwood', 'linear.app'),          jobTitle: 'CEO',               companyName: 'Linear',       engagementSource: 'founder_intro' },
  { firstName: 'Rowan',   lastName: 'Blackburn',  email: email('rowan', 'blackburn', 'linear.app'),         jobTitle: 'Co-Founder',        companyName: 'Linear',       engagementSource: 'founder_intro' },
  { firstName: 'Sage',    lastName: 'Cartwright', email: email('sage', 'cartwright', 'linear.app'),         jobTitle: 'VP Engineering',    companyName: 'Linear',       engagementSource: 'outbound' },

  { firstName: 'Quinn',   lastName: 'Dovercourt', email: email('quinn', 'dovercourt', 'posthog.com'),       jobTitle: 'CEO',               companyName: 'PostHog',      engagementSource: 'yc_batch' },
  { firstName: 'Rhys',    lastName: 'Everhart',   email: email('rhys', 'everhart', 'posthog.com'),          jobTitle: 'CTO',               companyName: 'PostHog' },
  { firstName: 'Wren',    lastName: 'Fenworth',   email: email('wren', 'fenworth', 'posthog.com'),          jobTitle: 'VP Product',        companyName: 'PostHog',      engagementSource: 'conference' },

  { firstName: 'Piper',   lastName: 'Gladstone',  email: email('piper', 'gladstone', 'vercel.com'),         jobTitle: 'CEO',               companyName: 'Vercel',       engagementSource: 'inbound_signup' },
  { firstName: 'Kade',    lastName: 'Huxworth',   email: email('kade', 'huxworth', 'vercel.com'),           jobTitle: 'VP Engineering',    companyName: 'Vercel' },
  { firstName: 'Indra',   lastName: 'Ironsmith',  email: email('indra', 'ironsmith', 'vercel.com'),         jobTitle: 'Head of DevRel',    companyName: 'Vercel',       engagementSource: 'conference' },

  { firstName: 'Juno',    lastName: 'Jettway',    email: email('juno', 'jettway', 'retool.com'),            jobTitle: 'CEO',               companyName: 'Retool',       engagementSource: 'outbound' },
  { firstName: 'Marlo',   lastName: 'Kestrelby',  email: email('marlo', 'kestrelby', 'retool.com'),         jobTitle: 'Head of Platform',  companyName: 'Retool' },
  { firstName: 'Nova',    lastName: 'Larkspur',   email: email('nova', 'larkspur', 'retool.com'),           jobTitle: 'VP Sales',          companyName: 'Retool',       engagementSource: 'linkedin' },

  { firstName: 'Orin',    lastName: 'Mosswood',   email: email('orin', 'mosswood', 'supabase.com'),         jobTitle: 'CEO',               companyName: 'Supabase',     engagementSource: 'yc_batch' },
  { firstName: 'Perrin',  lastName: 'Nettlebrook',email: email('perrin', 'nettlebrook', 'supabase.com'),    jobTitle: 'CTO',               companyName: 'Supabase' },
  { firstName: 'Briar',   lastName: 'Ormsbury',   email: email('briar', 'ormsbury', 'supabase.com'),        jobTitle: 'DevRel Lead',       companyName: 'Supabase',     engagementSource: 'conference' },

  { firstName: 'Corin',   lastName: 'Pembridge', email: email('corin', 'pembridge', 'clerk.com'),           jobTitle: 'CEO',               companyName: 'Clerk',        engagementSource: 'inbound_demo' },
  { firstName: 'Dahlia',  lastName: 'Quillman',  email: email('dahlia', 'quillman', 'clerk.com'),           jobTitle: 'Co-Founder',        companyName: 'Clerk' },
  { firstName: 'Ember',   lastName: 'Ravenscar', email: email('ember', 'ravenscar', 'clerk.com'),           jobTitle: 'Head of Engineering', companyName: 'Clerk' },

  { firstName: 'Finch',   lastName: 'Stokeworth', email: email('finch', 'stokeworth', 'sentry.io'),         jobTitle: 'CTO',               companyName: 'Sentry',       engagementSource: 'inbound_demo' },
  { firstName: 'Gale',    lastName: 'Thornbury',  email: email('gale', 'thornbury', 'sentry.io'),           jobTitle: 'CEO',               companyName: 'Sentry',       engagementSource: 'referral' },
  { firstName: 'Haven',   lastName: 'Underwood',  email: email('haven', 'underwood', 'sentry.io'),          jobTitle: 'VP Sales',          companyName: 'Sentry' },

  { firstName: 'Iris',    lastName: 'Vesperlane', email: email('iris', 'vesperlane', 'launchdarkly.com'),   jobTitle: 'CEO',               companyName: 'LaunchDarkly', engagementSource: 'outbound' },
  { firstName: 'Jesper',  lastName: 'Whitlock',   email: email('jesper', 'whitlock', 'launchdarkly.com'),   jobTitle: 'CTO',               companyName: 'LaunchDarkly' },
  { firstName: 'Kestrel', lastName: 'Xander',     email: email('kestrel', 'xander', 'launchdarkly.com'),    jobTitle: 'VP Engineering',    companyName: 'LaunchDarkly' },

  // ── Prospecting Pipeline (2 contacts each — early funnel, less coverage) ──
  { firstName: 'Larkin',  lastName: 'Yarrowmede', email: email('larkin', 'yarrowmede', 'railway.app'),      jobTitle: 'CEO',               companyName: 'Railway',      engagementSource: 'cold_email' },
  { firstName: 'Mabry',   lastName: 'Zephyrbrook',email: email('mabry', 'zephyrbrook', 'railway.app'),      jobTitle: 'Founder',           companyName: 'Railway' },

  { firstName: 'Nessa',   lastName: 'Amberdale',  email: email('nessa', 'amberdale', 'render.com'),         jobTitle: 'CEO',               companyName: 'Render',       engagementSource: 'linkedin' },
  { firstName: 'Onyx',    lastName: 'Beldenridge',email: email('onyx', 'beldenridge', 'render.com'),        jobTitle: 'VP Engineering',    companyName: 'Render' },

  { firstName: 'Petra',   lastName: 'Crestwood',  email: email('petra', 'crestwood', 'planetscale.com'),    jobTitle: 'CEO',               companyName: 'PlanetScale',  engagementSource: 'outbound' },
  { firstName: 'Quade',   lastName: 'Dunholme',   email: email('quade', 'dunholme', 'planetscale.com'),     jobTitle: 'VP Engineering',    companyName: 'PlanetScale' },

  { firstName: 'Rowen',   lastName: 'Elmsworth',  email: email('rowen', 'elmsworth', 'axiom.co'),           jobTitle: 'Co-Founder',        companyName: 'Axiom',        engagementSource: 'cold_email' },
  { firstName: 'Sable',   lastName: 'Forthwick',  email: email('sable', 'forthwick', 'axiom.co'),           jobTitle: 'Co-Founder',        companyName: 'Axiom' },

  { firstName: 'Teague',  lastName: 'Greycliff',  email: email('teague', 'greycliff', 'statsig.com'),       jobTitle: 'CEO',               companyName: 'Statsig',      engagementSource: 'conference' },
  { firstName: 'Vale',    lastName: 'Havermere',  email: email('vale', 'havermere', 'statsig.com'),         jobTitle: 'Head of Product',   companyName: 'Statsig' },

  // ── Partnerships Pipeline (2 contacts each — BD + technical) ──
  { firstName: 'Wystan',  lastName: 'Ivorlock',   email: email('wystan', 'ivorlock', 'cloudflare.com'),     jobTitle: 'CEO',               companyName: 'Cloudflare',   engagementSource: 'partner_program' },
  { firstName: 'Yara',    lastName: 'Juniper',    email: email('yara', 'juniper', 'cloudflare.com'),        jobTitle: 'VP Product, Workers', companyName: 'Cloudflare', engagementSource: 'partner_program' },

  { firstName: 'Zephyr',  lastName: 'Kestrelmoor',email: email('zephyr', 'kestrelmoor', 'stripe.com'),      jobTitle: 'CEO',               companyName: 'Stripe',       engagementSource: 'partner_program' },
  { firstName: 'Auden',   lastName: 'Lockwell',   email: email('auden', 'lockwell', 'stripe.com'),          jobTitle: 'President, Product', companyName: 'Stripe',      engagementSource: 'partner_program' },

  { firstName: 'Bren',    lastName: 'Marlowton',  email: email('bren', 'marlowton', 'zapier.com'),          jobTitle: 'CEO',               companyName: 'Zapier',       engagementSource: 'partner_program' },
  { firstName: 'Cael',    lastName: 'Northfield', email: email('cael', 'northfield', 'zapier.com'),         jobTitle: 'CTO',               companyName: 'Zapier' },

  { firstName: 'Delia',   lastName: 'Overbrook',  email: email('delia', 'overbrook', 'segment.com'),        jobTitle: 'Former CEO',        companyName: 'Segment',      engagementSource: 'partner_program' },
  { firstName: 'Ewan',    lastName: 'Palegrove',  email: email('ewan', 'palegrove', 'segment.com'),         jobTitle: 'Former CTO',        companyName: 'Segment' },

  { firstName: 'Fenn',    lastName: 'Quentbury',  email: email('fenn', 'quentbury', 'amazon.com'),          jobTitle: 'VP, Developer Advocacy', companyName: 'AWS Activate', engagementSource: 'partner_program' },
  { firstName: 'Graye',   lastName: 'Rushmoor',   email: email('graye', 'rushmoor', 'amazon.com'),          jobTitle: 'CTO',               companyName: 'AWS Activate', engagementSource: 'partner_program' },
];

// ────────────────────────────────────────────────────────────────
// Association roles — HubSpot association type labels
// ────────────────────────────────────────────────────────────────

/**
 * HubSpot uses numeric `associationTypeId`s for typed associations. These are
 * the stock deal↔contact association type IDs HubSpot ships out of the box.
 * Our seed uses the default label for primary contacts; labeled associations
 * (champion / decision_maker / etc.) would need custom association labels to
 * be configured in HubSpot first — tracked as a follow-up, not needed for
 * Gate-1+ seed realism.
 *
 * Value 3 = "Deal → Contact (deal_to_contact default)". Verified via
 * HubSpot's /crm/v4/associations/deal/contact/labels endpoint at seed time.
 */
export const DEAL_TO_CONTACT_ASSOCIATION_TYPE_ID = 3;

// ────────────────────────────────────────────────────────────────
// Deals — the actual pipeline content
// ────────────────────────────────────────────────────────────────

export interface DealDef {
  /** Deal name — unique across the portal (idempotency key). */
  name: string;
  /** Internal pipeline key — resolved to HubSpot pipeline id at seed time. */
  pipelineKey: string;
  /** Internal stage key within the pipeline. */
  stageKey: string;
  /** Company name (Meridian or partner). */
  companyName: string;
  /** Contact emails to associate with the deal. First is "primary". */
  contactEmails: string[];
  /** Deal amount in USD. Omitted for partnerships + some prospecting. */
  amount?: number;
  /** ISO close date (YYYY-MM-DD). */
  closeDate: string;
  /** Custom ARR property value — tests the schema-sync custom-field path. */
  customArr?: number;
}

export const DEALS: DealDef[] = [
  // ── Sales Pipeline — 8 deals ────────────────────────────────────────
  { name: 'Linear — Expansion Enterprise',        pipelineKey: 'sales', stageKey: 'contractsent',             companyName: 'Linear',       contactEmails: ['morgan.ashwood@linear.app', 'sage.cartwright@linear.app'],       amount:  180_000, closeDate: '2026-05-30', customArr: 180000 },
  { name: 'PostHog — New Logo Pro',               pipelineKey: 'sales', stageKey: 'decisionmakerboughtin',    companyName: 'PostHog',      contactEmails: ['quinn.dovercourt@posthog.com', 'rhys.everhart@posthog.com'],    amount:   95_000, closeDate: '2026-06-15', customArr: 95000  },
  { name: 'Vercel — Platform Enterprise',         pipelineKey: 'sales', stageKey: 'presentationscheduled',    companyName: 'Vercel',       contactEmails: ['piper.gladstone@vercel.com', 'kade.huxworth@vercel.com'],       amount:  420_000, closeDate: '2026-07-31', customArr: 420000 },
  { name: 'Retool — Full Platform',               pipelineKey: 'sales', stageKey: 'qualifiedtobuy',           companyName: 'Retool',       contactEmails: ['juno.jettway@retool.com', 'nova.larkspur@retool.com'],          amount:  260_000, closeDate: '2026-08-15', customArr: 260000 },
  { name: 'Supabase — Team Pro',                  pipelineKey: 'sales', stageKey: 'appointmentscheduled',     companyName: 'Supabase',     contactEmails: ['orin.mosswood@supabase.com'],                                   amount:   45_000, closeDate: '2026-09-01'                     },
  { name: 'Clerk — Auth Enterprise',              pipelineKey: 'sales', stageKey: 'presentationscheduled',    companyName: 'Clerk',        contactEmails: ['corin.pembridge@clerk.com', 'ember.ravenscar@clerk.com'],       amount:   68_000, closeDate: '2026-06-30', customArr: 68000  },
  { name: 'Sentry — Observability Tier-1',        pipelineKey: 'sales', stageKey: 'closedwon',                companyName: 'Sentry',       contactEmails: ['finch.stokeworth@sentry.io', 'gale.thornbury@sentry.io'],        amount:  310_000, closeDate: '2026-04-01', customArr: 310000 },
  { name: 'LaunchDarkly — Rollout Platform',      pipelineKey: 'sales', stageKey: 'closedlost',               companyName: 'LaunchDarkly', contactEmails: ['iris.vesperlane@launchdarkly.com', 'jesper.whitlock@launchdarkly.com'], amount: 195_000, closeDate: '2026-03-15', customArr: 195000 },

  // ── Renewals Pipeline — 4 deals (same companies as Sales, renewal cycle) ──
  { name: 'Linear — FY27 Renewal',                pipelineKey: 'renewals',      stageKey: 'under_review',     companyName: 'Linear',       contactEmails: ['morgan.ashwood@linear.app'],                                   amount:  180_000, closeDate: '2026-10-30', customArr: 180000 },
  { name: 'Vercel — Enterprise Renewal FY27',     pipelineKey: 'renewals',      stageKey: 'in_negotiation',   companyName: 'Vercel',       contactEmails: ['piper.gladstone@vercel.com'],                                   amount:  420_000, closeDate: '2026-11-01', customArr: 420000 },
  { name: 'Sentry — Multi-Year Renewal',          pipelineKey: 'renewals',      stageKey: 'renewed',          companyName: 'Sentry',       contactEmails: ['gale.thornbury@sentry.io'],                                     amount:  620_000, closeDate: '2026-04-01', customArr: 620000 },
  { name: 'LaunchDarkly — Churn (FY26)',          pipelineKey: 'renewals',      stageKey: 'churned',          companyName: 'LaunchDarkly', contactEmails: ['iris.vesperlane@launchdarkly.com'],                              amount:  195_000, closeDate: '2026-03-31'                     },

  // ── Prospecting Pipeline — 5 deals (pre-qualification, no amounts required) ──
  { name: 'Railway — Discovery',                  pipelineKey: 'prospecting',   stageKey: 'first_touch',      companyName: 'Railway',      contactEmails: ['larkin.yarrowmede@railway.app'],                                 closeDate: '2026-07-15' },
  { name: 'Render — Qualify',                     pipelineKey: 'prospecting',   stageKey: 'meeting_booked',   companyName: 'Render',       contactEmails: ['nessa.amberdale@render.com'],                                    closeDate: '2026-07-30' },
  { name: 'PlanetScale — Discovery',              pipelineKey: 'prospecting',   stageKey: 'researching',      companyName: 'PlanetScale',  contactEmails: ['petra.crestwood@planetscale.com'],                               closeDate: '2026-08-20' },
  { name: 'Axiom — Intro',                        pipelineKey: 'prospecting',   stageKey: 'new_lead',         companyName: 'Axiom',        contactEmails: ['rowen.elmsworth@axiom.co'],                                      closeDate: '2026-09-15' },
  { name: 'Statsig — Convert',                    pipelineKey: 'prospecting',   stageKey: 'qualified',        companyName: 'Statsig',      contactEmails: ['teague.greycliff@statsig.com', 'vale.havermere@statsig.com'],    closeDate: '2026-07-01' },

  // ── Partnerships Pipeline — 5 deals (no $ amounts; BD-driven) ────────
  { name: 'Cloudflare — Workers Integration',     pipelineKey: 'partnerships',  stageKey: 'co_sell_activated', companyName: 'Cloudflare',  contactEmails: ['yara.juniper@cloudflare.com', 'wystan.ivorlock@cloudflare.com'], closeDate: '2026-05-15' },
  { name: 'Stripe — Billing Co-Sell',             pipelineKey: 'partnerships',  stageKey: 'joint_planning',    companyName: 'Stripe',      contactEmails: ['auden.lockwell@stripe.com'],                                     closeDate: '2026-06-30' },
  { name: 'Zapier — App Directory Launch',        pipelineKey: 'partnerships',  stageKey: 'launched',          companyName: 'Zapier',      contactEmails: ['bren.marlowton@zapier.com', 'cael.northfield@zapier.com'],       closeDate: '2026-02-28' },
  { name: 'Segment — CDP Integration',            pipelineKey: 'partnerships',  stageKey: 'agreement_drafting', companyName: 'Segment',    contactEmails: ['delia.overbrook@segment.com'],                                   closeDate: '2026-07-31' },
  { name: 'AWS Activate — ISV Accelerate',        pipelineKey: 'partnerships',  stageKey: 'intro_call',        companyName: 'AWS Activate', contactEmails: ['fenn.quentbury@amazon.com'],                                     closeDate: '2026-10-15' },
];

// ────────────────────────────────────────────────────────────────
// Company-tier assignments (test enumeration custom property)
// ────────────────────────────────────────────────────────────────

export const COMPANY_TIERS: Record<string, 'platinum' | 'gold' | 'silver' | 'bronze'> = {
  // Sales — tiered by ACV band
  'Vercel':         'platinum',
  'Sentry':         'platinum',
  'LaunchDarkly':   'platinum',
  'Retool':         'gold',
  'Linear':         'gold',
  'PostHog':        'silver',
  'Clerk':          'silver',
  'Supabase':       'bronze',
  // Partnerships — same field, different meaning (partner tier)
  'Cloudflare':     'platinum',
  'Stripe':         'platinum',
  'AWS Activate':   'platinum',
  'Zapier':         'gold',
  'Segment':        'silver',
};

// ────────────────────────────────────────────────────────────────
// Public helpers — seed script consumes these
// ────────────────────────────────────────────────────────────────

export function meridianCompanyByName(name: string) {
  return COMPANIES.find((c) => c.name === name);
}

export function partnerCompanyByName(name: string): PartnerCompany | undefined {
  return PARTNERSHIP_COMPANIES.find((c) => c.name === name);
}

/**
 * Return every company referenced anywhere in the seed (Sales/Renewals use
 * Meridian, Prospecting uses Meridian, Partnerships uses PARTNERSHIP_COMPANIES).
 * Deduplicated by name.
 */
export function allSeededCompanies(): Array<{
  name: string;
  website: string;
  industry: string;
  city: string;
  state: string;
  description: string;
}> {
  const names = new Set<string>();
  for (const n of SALES_COMPANIES) names.add(n);
  for (const n of RENEWALS_COMPANIES) names.add(n);
  for (const n of PROSPECTING_COMPANIES) names.add(n);
  const out: Array<{
    name: string;
    website: string;
    industry: string;
    city: string;
    state: string;
    description: string;
  }> = [];
  for (const n of names) {
    const m = meridianCompanyByName(n);
    if (m) out.push({ name: m.name, website: m.website, industry: m.industry, city: m.city, state: m.state, description: m.description });
  }
  for (const p of PARTNERSHIP_COMPANIES) {
    out.push({ name: p.name, website: p.website, industry: p.industry, city: p.city, state: p.state, description: p.description });
  }
  return out;
}
