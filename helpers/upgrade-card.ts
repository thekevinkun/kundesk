// Plan type — used to decide whether an upgrade pitch still makes sense
import type { PlanName } from "@/types/billing";

// The sidebar card always pitches Pro, so only admins below Pro should see it
// Members never see it: the billing page it links to is admin-only
export function shouldShowUpgradeCard(
  isAdmin: boolean, // viewer is an org admin
  plan: PlanName, // the organization's current plan
): boolean {
  // Pro is the top plan — nothing left to upgrade to
  return isAdmin && plan !== "pro";
}
