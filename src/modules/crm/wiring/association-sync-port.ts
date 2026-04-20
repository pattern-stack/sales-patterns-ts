import type { OpportunityContactRepository } from '@modules/opportunity_contacts/opportunity_contact.repository';
import type { OpportunityContactService } from '@modules/opportunity_contacts/opportunity_contact.service';
import type { ContactRepository } from '@modules/contacts/contact.repository';
import type { OpportunityRepository } from '@modules/opportunities/opportunity.repository';
import type { OpportunityContactAssociationSyncPort } from '../use-cases/sync-crm-entities.contracts';

type JunctionRole =
  | 'champion'
  | 'blocker'
  | 'decision_maker'
  | 'influencer'
  | 'evaluator'
  | 'economic_buyer'
  | 'end_user'
  | 'coach';

/**
 * Adapter-provided role strings (SFDC free-text + HubSpot labels) → our
 * canonical junction type enum. Unknown roles map to `influencer` as a
 * low-signal default — the raw string is preserved in metadata elsewhere.
 *
 * Kept simple: case-insensitive keyword match. Bad data here just means a
 * weakly-typed junction row, not a failed sync.
 */
function normalizeRole(role: string | null): JunctionRole {
  if (!role) return 'influencer';
  const n = role.toLowerCase();
  if (n.includes('champion')) return 'champion';
  if (n.includes('block')) return 'blocker';
  if (n.includes('decision')) return 'decision_maker';
  if (n.includes('evaluator') || n.includes('technical')) return 'evaluator';
  if (n.includes('economic') || n.includes('buyer')) return 'economic_buyer';
  if (n.includes('end user') || n.includes('end-user')) return 'end_user';
  if (n.includes('coach')) return 'coach';
  return 'influencer';
}

/**
 * Association port adapter: external-id pair → internal junction row.
 *
 * Responsibilities at wire time:
 * 1. Resolve opportunity + contact by (userId, externalId). If either is
 *    missing, skip silently — the entity sync will catch up on the next pass.
 * 2. Normalize role string → typed enum.
 * 3. Look up existing junction by (opportunityId, contactId, type) — create
 *    if absent. (Update flow deferred; temporal junction semantics per
 *    ADR-11 ship separately.)
 */
export function createOpportunityContactAssociationSyncPort(
  service: OpportunityContactService,
  repo: OpportunityContactRepository,
  opportunities: OpportunityRepository,
  contacts: ContactRepository,
): OpportunityContactAssociationSyncPort {
  return {
    async upsert(input) {
      const opp = await opportunities.findByUserIdAndExternalId(
        input.userId,
        input.opportunityExternalId,
      );
      const contact = await contacts.findByUserIdAndExternalId(
        input.userId,
        input.contactExternalId,
      );
      if (!opp || !contact) return;
      const type = normalizeRole(input.role);
      const existing = await repo.findByOpportunityIdAndType(opp.id, type);
      if (existing.some((row) => row.contactId === contact.id)) {
        return;
      }
      await service.create({
        opportunityId: opp.id,
        contactId: contact.id,
        type,
        isPrimary: input.isPrimary,
        externalId: input.externalId,
      });
    },
  };
}
