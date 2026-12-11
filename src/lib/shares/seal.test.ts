import { generateKeyPairSync } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { canOpenSealedTokens, openSealedToken, openWith, pemFromEnv, sealShareToken, sealWith } from './seal';

const pair = () =>
  generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
const TOKEN = 'Abc_def-0123456789abcdefghijklmnopqrstuvwxyz';

afterEach(() => {
  delete process.env.SHARE_LINK_SEAL_KEY;
  delete process.env.SHARE_LINK_OPEN_KEY;
});

describe('share seal', () => {
  it('round-trips a token, and the sealed value never contains it', () => {
    const { publicKey, privateKey } = pair();
    process.env.SHARE_LINK_SEAL_KEY = Buffer.from(publicKey).toString('base64');
    process.env.SHARE_LINK_OPEN_KEY = privateKey.replace(/\n/g, '\\n');
    const sealed = sealShareToken(TOKEN)!;
    expect(sealed.startsWith('rsa1:')).toBe(true);
    expect(sealed).not.toContain(TOKEN);
    expect(sealShareToken(TOKEN)).not.toBe(sealed); // OAEP is randomised
    expect(canOpenSealedTokens()).toBe(true);
    expect(openSealedToken(sealed)).toBe(TOKEN);
  });

  it('mints unsealed (null) with no key or a bad key, and never throws', () => {
    expect(sealShareToken(TOKEN)).toBeNull();
    process.env.SHARE_LINK_SEAL_KEY = 'not a key';
    expect(sealShareToken(TOKEN)).toBeNull();
  });

  it('cannot open without the private key, or with another one', () => {
    const a = pair();
    const b = pair();
    process.env.SHARE_LINK_SEAL_KEY = a.publicKey;
    const sealed = sealShareToken(TOKEN)!;
    expect(canOpenSealedTokens()).toBe(false);
    expect(openSealedToken(sealed)).toBeNull();
    process.env.SHARE_LINK_OPEN_KEY = b.privateKey;
    expect(openSealedToken(sealed)).toBeNull();
    expect(openSealedToken(null)).toBeNull();
    expect(openSealedToken('rsa1:garbage')).toBeNull();
  });

  it('reads a PEM as written, escaped, or base64', () => {
    const { publicKey } = pair();
    expect(pemFromEnv(publicKey)).toBe(publicKey.trim());
    expect(pemFromEnv(publicKey.replace(/\n/g, '\\n'))).toBe(publicKey.trim());
    expect(pemFromEnv(Buffer.from(publicKey).toString('base64'))?.trim()).toBe(publicKey.trim());
    expect(pemFromEnv('')).toBeNull();
    expect(pemFromEnv('aGVsbG8=')).toBeNull();
  });

  it('the pure pair agrees with itself', async () => {
    const { createPrivateKey, createPublicKey } = await import('node:crypto');
    const { publicKey, privateKey } = pair();
    expect(openWith(createPrivateKey(privateKey), sealWith(createPublicKey(publicKey), TOKEN))).toBe(TOKEN);
  });
});
