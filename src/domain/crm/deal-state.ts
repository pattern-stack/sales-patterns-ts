/**
 * DealState — the 6-bucket universal deal-lifecycle taxonomy (ADR-2).
 *
 * Dealbrain's domain vocabulary for classifying where a deal is in the sales
 * cycle. Exists independent of any CRM integration — this is OUR classification,
 * not a translation from SFDC or HubSpot.
 *
 * ─────────────────────────────────────────────────────────────────────────
 *  Stage vs. State — read this before touching any CRM sync code.
 * ─────────────────────────────────────────────────────────────────────────
 *
 *   STAGE  =  a CRM's own label for a pipeline position.
 *             Provider vocabulary. Many of them. Different per org + pipeline.
 *             Examples: Salesforce "Needs Analysis", "Proposal/Price Quote".
 *                       HubSpot "Appointment Scheduled", "Decision Maker Bought-In".
 *             Modelled as `CanonicalDealStage` at the port boundary
 *             (src/integrations/canonical/crm/canonical-deal-stage.ts).
 *
 *   STATE  =  Dealbrain's 6-bucket universal classification.
 *             OUR vocabulary. Fixed set. Cross-CRM.
 *             Modelled as `DealState` (this file).
 *
 *   Relationship: each `CanonicalDealStage` carries a `dealState: DealState`
 *   (one of the 6 values here). Many-to-one — SFDC may have 8 stages, each
 *   classified into one of the 6 states. The heuristic that performs this
 *   classification lives in `src/integrations/canonical/crm/suggest-deal-state.ts`
 *   (an integration concern — maps provider strings to our domain values).
 *
 * ─────────────────────────────────────────────────────────────────────────
 *
 * Used for analytics, AI features, and cross-CRM comparison. The provider's
 * exact stage `name` is preserved alongside (on `CanonicalDealStage`) so the
 * UI can display the CRM-native label.
 */
export const DealState = {
  Qualifying: 'qualifying',
  Developing: 'developing',
  Proposing: 'proposing',
  Negotiating: 'negotiating',
  ClosedWon: 'closed_won',
  ClosedLost: 'closed_lost',
} as const;

export type DealState = (typeof DealState)[keyof typeof DealState];
