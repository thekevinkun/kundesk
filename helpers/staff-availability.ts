// Pure rule: can a customer be handed to a person right now?
// Kept separate from the SQL so the rule is unit tested (there are no SQL-level tests)

// total = rows in staff_profiles for the org, available = rows whose switch is on
export function resolveStaffAvailability(
  total: number,
  available: number,
): boolean {
  // Fail open on junk numbers — a broken count must never silently block every handoff
  if (!Number.isFinite(total) || !Number.isFinite(available)) return true;

  // No rows at all = nobody has used the switch yet, so every org behaves as before this feature
  if (total <= 0) return true;

  // Rows exist: the org is unavailable only when EVERY row has its switch off
  return available > 0;
}
