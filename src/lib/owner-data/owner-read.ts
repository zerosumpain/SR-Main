// One owner tool's answer: the text, what it is, and where to look. Shared by
// the owner's chat tools so a refusal and a failure read the same from each.
import { refuseUnlessOwner } from '$lib/tools/tools/owner-only';

type Read = (args: Record<string, unknown>) => Promise<string>;

export function ownerRead(name: string, label: string, read: Read, url?: string) {
  return async (args: Record<string, unknown>, ctx?: Parameters<typeof refuseUnlessOwner>[1]) => {
    const refused = refuseUnlessOwner(name, ctx);
    if (refused) return refused;
    try {
      const text = await read(args ?? {});
      return { success: true, data: { label, text, ...(url ? { url } : {}) } };
    } catch (err) {
      return { success: false, error: `${name} did not work: ${err instanceof Error ? err.message : String(err)}`.slice(0, 700) };
    }
  };
}
