// Sealing a share link's raw token so the owner can read the full URL back
// (11 Dec 2026). John: "show the raw url of all shared urls from across SR".
//
// Every share table stores only the sha256 of its token, on purpose: a
// database dump must not hand over working links. That stays true. A link
// minted from now on ALSO keeps its token sealed to an RSA public key
// (RSA-OAEP, SHA-256), and only Main holds the private key that opens it, in
// SHARE_LINK_OPEN_KEY, never in the database. So:
//
//   - a dump alone still opens nothing;
//   - Drive, Health and Core, which mint links of their own, need only the
//     PUBLIC key (SHARE_LINK_SEAL_KEY), which is no secret, so no new secret
//     travels to them;
//   - links minted before this, or wherever no key is configured, have no
//     sealed copy and the ledger says "not recoverable".
//
// Sealing never blocks a mint: no key, a malformed key or a failure answers
// null and the link is made as before. Byte-shared with SR-Drive, SR-Health
// and SR-Jkai-Core (keep the copies identical).

import { constants, createPrivateKey, createPublicKey, privateDecrypt, publicEncrypt, type KeyObject } from 'node:crypto';

const PREFIX = 'rsa1:';

/** A PEM from the environment: as written, with `\n` escapes, or base64 of the whole PEM. */
export function pemFromEnv(raw: string | undefined): string | null {
  const text = (raw ?? '').trim();
  if (!text) return null;
  if (text.includes('-----BEGIN')) return text.replace(/\\n/g, '\n').trim();
  try {
    const decoded = Buffer.from(text, 'base64').toString('utf8');
    return decoded.includes('-----BEGIN') ? decoded.trim() : null;
  } catch {
    return null;
  }
}

let cachedPublic: { raw: string; key: KeyObject | null } | null = null;
let cachedPrivate: { raw: string; key: KeyObject | null } | null = null;
let warnedAt = 0;

function warn(message: string): void {
  if (Date.now() - warnedAt < 60_000) return;
  warnedAt = Date.now();
  console.warn(`[share-seal] ${message}`);
}

function publicKey(): KeyObject | null {
  const raw = process.env.SHARE_LINK_SEAL_KEY ?? '';
  if (cachedPublic?.raw === raw) return cachedPublic.key;
  let key: KeyObject | null = null;
  const pem = pemFromEnv(raw);
  if (pem) {
    try {
      key = createPublicKey(pem);
    } catch {
      warn('SHARE_LINK_SEAL_KEY is not a public key; links are minted unsealed');
    }
  }
  cachedPublic = { raw, key };
  return key;
}

function privateKey(): KeyObject | null {
  const raw = process.env.SHARE_LINK_OPEN_KEY ?? '';
  if (cachedPrivate?.raw === raw) return cachedPrivate.key;
  let key: KeyObject | null = null;
  const pem = pemFromEnv(raw);
  if (pem) {
    try {
      key = createPrivateKey(pem);
    } catch {
      warn('SHARE_LINK_OPEN_KEY is not a private key; sealed links cannot be shown');
    }
  }
  cachedPrivate = { raw, key };
  return key;
}

/** Seal with an explicit key: the pure core, for tests. */
export function sealWith(key: KeyObject, token: string): string {
  const sealed = publicEncrypt({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(token, 'utf8'));
  return PREFIX + sealed.toString('base64url');
}

/** Open with an explicit key. Throws on a wrong key or a damaged value. */
export function openWith(key: KeyObject, sealed: string): string {
  if (!sealed.startsWith(PREFIX)) throw new Error('not a sealed share token');
  const plain = privateDecrypt(
    { key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
    Buffer.from(sealed.slice(PREFIX.length), 'base64url'),
  );
  return plain.toString('utf8');
}

/** The token sealed for the owner's ledger, or null when no key is configured or sealing fails. Never throws. */
export function sealShareToken(token: string): string | null {
  const key = publicKey();
  if (!key || !token) return null;
  try {
    return sealWith(key, token);
  } catch (err) {
    warn(`sealing failed: ${(err as Error).message}`);
    return null;
  }
}

/** Is the open key configured, so the ledger can show sealed URLs? */
export function canOpenSealedTokens(): boolean {
  return privateKey() !== null;
}

/**
 * The raw token back, for the owner's ledger only. Null when there is nothing
 * sealed, no open key, or the value does not open (a key rotated since).
 * Server-only: never import this into anything a browser bundle reaches.
 */
export function openSealedToken(sealed: string | null | undefined): string | null {
  if (!sealed) return null;
  const key = privateKey();
  if (!key) return null;
  try {
    return openWith(key, sealed);
  } catch {
    return null;
  }
}
