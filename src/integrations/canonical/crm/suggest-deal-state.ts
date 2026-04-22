/**
 * suggestDealState — heuristic for classifying a provider's raw stage
 * description into our domain `DealState` (ADR-2).
 *
 * Lives in integrations (not domain) because it's a mapping concern:
 * takes provider-shaped inputs (the raw stage name, provider-declared
 * `isClosed` / `isWon` flags) and projects them onto our domain vocabulary.
 * Orgs override at onboarding when the heuristic is wrong for their setup.
 *
 * Provider-neutral on purpose — lives here (not on a specific adapter's
 * mapper) so every CRM adapter imports the same classification rule rather
 * than duplicating it.
 */
import { DealState } from '@domain/crm/deal-state';

export function suggestDealState(
  stageName: string,
  isClosed: boolean,
  isWon: boolean,
): DealState {
  if (isClosed) {
    return isWon ? DealState.ClosedWon : DealState.ClosedLost;
  }
  const n = stageName.toLowerCase();
  if (/(propos|quote)/.test(n)) return DealState.Proposing;
  if (/(negotia|contract|legal|review)/.test(n)) return DealState.Negotiating;
  if (/(prospect|qualif)/.test(n)) return DealState.Qualifying;
  return DealState.Developing;
}
