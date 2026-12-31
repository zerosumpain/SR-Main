import { normalisePrincipal } from './invoke-contract';
import type { ToolExecContext } from './registry-internal';

/**
 * The owner, in a chat of his own where he can answer a card. Not WhatsApp, a
 * member, Siri, the Watch or anything running by itself.
 */
export function ownChat(ctx: ToolExecContext | undefined): boolean {
  const p = ctx?.principal ? normalisePrincipal(ctx.principal) : null;
  return !!p && p.attended && p.principalId === 'owner';
}
