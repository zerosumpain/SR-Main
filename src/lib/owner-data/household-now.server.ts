// The read behind `household_now`: the same live cards /home/people shows.
import { loadHousehold } from '$lib/home/presence/household';
import { listMembers } from '$lib/home/presence/members';
import { householdNowText } from './household-now';

export async function householdNowTool(args: Record<string, unknown>): Promise<string> {
  const [{ members }, roster] = await Promise.all([loadHousehold(), listMembers()]);
  return householdNowText(members, new Map(roster.map((m) => [m.subject, m.displayName])), typeof args.person === 'string' ? args.person : '');
}
