// Where the blocks live: one `app_settings` row per person who blocks, so two
// people blocking at once never write the same row. The rules are in
// ./message-blocks (PURE).

import { getOwnerEmails, isOwnerEmail } from '$lib/server/access';
import { deleteSetting, getSetting, setSetting } from '$lib/server/models/settings';
import { samePerson } from './alarm';
import { activeBlocks, type BlockView, type MessageBlock } from './message-blocks';
import { familyId, familyRoster } from './roster.server';

export const blockKey = (email: string) => `family.messageBlocks.${email.trim().toLowerCase()}`;

/** The owner is one person at several addresses: one row, under the first. */
const keyFor = (email: string) => blockKey(isOwnerEmail(email) ? (getOwnerEmails()[0] ?? email) : email);

const same = (a: string, b: string) => samePerson(a, b, isOwnerEmail);

/** Whom this person is blocking now. A failed read is nobody: a message shown beats one lost. */
export async function blocksOf(email: string, now = new Date()): Promise<MessageBlock[]> {
  const value = await getSetting(keyFor(email)).catch((error) => {
    console.error('[family] message blocks not read:', (error as Error).message);
    return null;
  });
  return activeBlocks(value, now);
}

/** These addresses, less anybody who is blocking `sender`. */
export async function notBlocking(emails: readonly string[], sender: string, now = new Date()): Promise<string[]> {
  const blocked = await Promise.all(emails.map(async (e) => (await blocksOf(e, now)).some((b) => same(b.email, sender))));
  return emails.filter((_, i) => !blocked[i]);
}

export const blockViews = (blocks: readonly MessageBlock[]): BlockView[] =>
  blocks.map((b) => ({ id: familyId(b.email), name: b.name, until: b.until }));

/** Block for `hours`, or end the block with 0. Null when there is no such person to block. */
export async function setBlock(email: string, personId: string, hours: number, now = new Date()): Promise<MessageBlock[] | null> {
  const mine = await getSetting(keyFor(email));
  const current = activeBlocks(mine, now);
  let next: MessageBlock[];
  if (hours === 0) {
    next = current.filter((b) => familyId(b.email) !== personId);
  } else {
    const roster = await familyRoster(now.getTime());
    const target =
      roster.find((p) => p.id === personId) ??
      // An owner address the roster does not list is still the owner.
      (getOwnerEmails().some((e) => familyId(e) === personId) ? roster.find((p) => isOwnerEmail(p.email)) : undefined);
    if (!target || same(target.email, email)) return null;
    next = [
      ...current.filter((b) => !same(b.email, target.email)),
      { email: target.email, name: target.name, until: new Date(now.getTime() + hours * 3_600_000).toISOString() },
    ];
  }
  if (next.length) await setSetting(keyFor(email), next);
  else await deleteSetting(keyFor(email));
  return next;
}
