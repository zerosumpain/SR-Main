/**
 * The bearer check for the calls made from the machine Claude Code runs on.
 *
 * Reuses `CLAUDE_CHANGELOG_SECRET`, the credential that machine already holds
 * for the session log, rather than minting a second one to escrow and rotate.
 *
 * Fails CLOSED in production. A missing secret there is a misconfiguration, and
 * the honest answer is to refuse, not to admit everyone.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';

/** Constant-time compare over fixed-width digests (unequal lengths cannot short-circuit). */
function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(
    createHash('sha256').update(a).digest(),
    createHash('sha256').update(b).digest(),
  );
}

export function claudeCodeAuthorized(request: Request): boolean {
  const secret = env.CLAUDE_CHANGELOG_SECRET;
  if (!secret) return dev;
  return safeEqual(request.headers.get('authorization') ?? '', `Bearer ${secret}`);
}
