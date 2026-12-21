/**
 * Reading a vote on a poll jkai sent. WhatsApp encrypts each vote with a key
 * made from the poll's own secret (returned when it is sent) and the two
 * accounts' JIDs. Which form of a JID was used, phone number or LID, depends on
 * how the group addresses its members, so every known form is tried; a wrong
 * one fails authentication and never decodes to a false vote.
 */
import { createHash } from 'node:crypto';
import { decryptPollVote, jidNormalizedUser } from '@whiskeysockets/baileys';

export interface EncryptedVote {
	encPayload: Uint8Array;
	encIv: Uint8Array;
}

/** The options chosen ([] = the vote was withdrawn), or null when it cannot be read. */
export function readPollVote(
	vote: EncryptedVote,
	ctx: { pollId: string; secret: string; options: readonly string[]; creators: ReadonlyArray<string | null | undefined>; voters: ReadonlyArray<string | null | undefined> },
): string[] | null {
	const forms = (jids: ReadonlyArray<string | null | undefined>) => [...new Set(jids.filter((j): j is string => !!j).map((j) => jidNormalizedUser(j)))];
	const key = Buffer.from(ctx.secret, 'base64');
	const byHash = new Map(ctx.options.map((o) => [createHash('sha256').update(o).digest('hex'), o]));
	for (const pollCreatorJid of forms(ctx.creators)) {
		for (const voterJid of forms(ctx.voters)) {
			try {
				const out = decryptPollVote(vote, { pollCreatorJid, pollMsgId: ctx.pollId, pollEncKey: key, voterJid });
				return (out.selectedOptions ?? []).map((h) => byHash.get(Buffer.from(h).toString('hex'))).filter((o): o is string => !!o);
			} catch {
				/* not this pair of JIDs */
			}
		}
	}
	return null;
}
