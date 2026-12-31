// src/lib/brain/scrub.ts
//
// What is kept of a call's arguments: nothing under a name that reads like a
// password, a token or a key, at any depth, and no very long strings. PURE.

const SECRET_WORDS = new Set([
  'password', 'passwords', 'passwd', 'pwd', 'passcode', 'passphrase', 'pin', 'token', 'tokens', 'key', 'keys', 'apikey',
  'secret', 'secrets', 'credential', 'credentials', 'cookie', 'cookies', 'authorization', 'authorisation', 'auth', 'bearer',
]);
/** Run together, so the split into words does not find them. */
const SECRET_PARTS = /password|secret|token|credential|cookie|apikey|privatekey/;

export const REMOVED = '[removed]';
const MOST_ITEMS = 100;
const MOST_DEPTH = 8;

export function looksSecret(key: string): boolean {
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/);
  return words.some((w) => SECRET_WORDS.has(w)) || SECRET_PARTS.test(key.toLowerCase());
}

export function scrub(value: unknown, longest = 2000, depth = 0): unknown {
  if (typeof value === 'string') return value.length > longest ? `${value.slice(0, longest)}…` : value;
  if (!value || typeof value !== 'object') return value;
  if (depth >= MOST_DEPTH) return '[too deep]';
  if (Array.isArray(value)) return value.slice(0, MOST_ITEMS).map((v) => scrub(v, longest, depth + 1));
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, looksSecret(k) ? REMOVED : scrub(v, longest, depth + 1)]));
}
