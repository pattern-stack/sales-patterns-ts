import { CanonicalStageState } from '../ports/crm-types';

/**
 * Best-effort mapping from a provider-declared stage description to a
 * canonical state. Orgs override at onboarding; this is the default
 * heuristic used by schema sync (B6) when no override exists.
 *
 * Provider-neutral — lives here (not on a mapper) so every adapter can
 * import it without cross-provider coupling.
 */
export function suggestCanonicalState(
  stageName: string,
  isClosed: boolean,
  isWon: boolean,
): CanonicalStageState {
  if (isClosed) {
    return isWon ? CanonicalStageState.ClosedWon : CanonicalStageState.ClosedLost;
  }
  const n = stageName.toLowerCase();
  if (/(propos|quote)/.test(n)) return CanonicalStageState.Proposing;
  if (/(negotia|contract|legal|review)/.test(n))
    return CanonicalStageState.Negotiating;
  if (/(prospect|qualify|qualification)/.test(n))
    return CanonicalStageState.Qualifying;
  return CanonicalStageState.Developing;
}
