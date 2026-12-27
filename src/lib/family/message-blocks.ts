// Temporary blocks in "msg family" — the pure half. One family member stops
// seeing, and being notified of, another's messages for a while. It always ends
// by itself, and nobody is told they are blocked.
//
// A Bat phone message gets through every block, both in the list and as a push:
// it is how somebody asks for help. The SOS alarm never comes near this file.

import { isBatPhone, type MessageRecord } from './messages';

/** What the phone may ask for, in hours. 0 ends the block. */
export const BLOCK_HOURS = [1, 8, 24, 168] as const;

export interface MessageBlock {
  /** Who is blocked, and what they were called then. No email reaches the phone. */
  email: string;
  name: string;
  /** ISO time it ends. */
  until: string;
}

export interface BlockView {
  id: string;
  name: string;
  until: string;
}

type Same = (a: string, b: string) => boolean;

/** The stored list, whatever is in it, less what has ended. */
export function activeBlocks(value: unknown, now: Date): MessageBlock[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (b): b is MessageBlock =>
      !!b && typeof b.email === 'string' && typeof b.name === 'string' && typeof b.until === 'string' && Date.parse(b.until) > now.getTime(),
  );
}

export function parseBlock(input: unknown): { personId: string; hours: number } | { error: string } {
  const o = input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  if (typeof o.personId !== 'string' || !o.personId) return { error: 'Say who to block.' };
  if (o.hours !== 0 && !(BLOCK_HOURS as readonly unknown[]).includes(o.hours)) return { error: 'Choose how long to block them for.' };
  return { personId: o.personId, hours: o.hours as number };
}

/** The list as somebody with these blocks reads it. Replies under a message that goes are not shown either. */
export function withoutBlocked(rows: readonly MessageRecord[], blocks: readonly MessageBlock[], same: Same): MessageRecord[] {
  if (!blocks.length) return [...rows];
  return rows.filter((r) => isBatPhone(r.body) || !blocks.some((b) => same(b.email, r.fromEmail)));
}
