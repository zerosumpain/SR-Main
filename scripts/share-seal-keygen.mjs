#!/usr/bin/env node
// A key pair for the share ledger ($lib/shares/seal): prints the two env lines,
// each PEM as base64 so it fits on one line. The public half goes to every app
// that mints share links; the private half to Main only, and into the password
// manager, since a lost private key makes sealed links unreadable (the links
// themselves keep working).
import { generateKeyPairSync } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 3072,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const b64 = (pem) => Buffer.from(pem, 'utf8').toString('base64');
console.log(`SHARE_LINK_SEAL_KEY=${b64(publicKey)}`);
console.log(`SHARE_LINK_OPEN_KEY=${b64(privateKey)}`);
