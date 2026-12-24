/** Owner-surface smoke. Tokens stay in memory and expire after three minutes. */
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { encode } from '@auth/core/jwt';
const email = process.env.AUTH_ALLOWED_EMAILS?.split(',')[0]?.trim();
assert.ok(email && process.env.AUTH_SECRET, 'Owner authentication must be configured');
const cookies = [];
for (const salt of ['authjs.session-token', '__Secure-authjs.session-token']) {
  cookies.push(`${salt}=${await encode({ secret: process.env.AUTH_SECRET, salt, maxAge: 180, token: { email, name: 'Deployment verification', sub: 'deployment-verification' } })}`);
}
const headers = { host: 'strangeramblings.com', 'x-forwarded-proto': 'https', cookie: cookies.join('; ') };
const at = (path, h = headers) => fetch(`http://127.0.0.1:4173${path}`, { headers: h, redirect: 'manual' });
// Match the rendered SENTENCE, not the raw HTML: where a headline folds is a
// typographic decision, and it puts a `<br />` between the words.
const words = async (res) => (await res.text()).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

const work = await at('/releases/work');
assert.equal(work.status, 200, 'The owner’s On the way page must load');
assert.ok((await words(work)).includes('What should change?'), 'On the way must offer the ask box');
const ideas = await at('/releases/ideas');
assert.equal(ideas.status, 200, 'The owner’s Ideas page must load');
assert.ok((await words(ideas)).includes('Your answer'), 'Ideas must list what is waiting for an answer');
const builds = await at('/jkai/builds');
assert.equal(builds.status, 200, 'The earlier builds and their database reads must load');
// Notifications, bookmarks and the other apps still hold these addresses, so
// the redirects are part of the contract, not a convenience.
for (const [path, to] of [['/jkai/build', '/releases/work'], ['/jkai/builds/new', '/releases/work'], ['/releases/pulls', '/releases/work'], ['/jkai/develop', '/releases/work'], ['/jkai/develop?tab=archive', '/jkai/builds'], ['/jkai/daydreams/site', '/releases/ideas'], ['/jkai/develop/backlog', '/releases/ideas'], ['/jkai/develop/backlog?item=a-b', '/releases/ideas/a-b']]) {
  const moved = await at(path);
  assert.ok([307, 308].includes(moved.status), `${path} must redirect`);
  assert.equal(moved.headers.get('location'), to, `${path} must land on ${to}`);
}
const stranger = { host: 'strangeramblings.com', 'x-forwarded-proto': 'https', origin: 'https://strangeramblings.com', 'content-type': 'application/json' };
for (const door of ['ask', 'idea']) {
  const refused = await fetch(`http://127.0.0.1:4173/api/pull-requests/${door}`, { method: 'POST', headers: stranger, body: '{}', redirect: 'manual' });
  assert.ok([401, 403].includes(refused.status), `Nobody but the owner may use ${door}`);
}
console.log('PASS: the work in hand, the ideas, earlier builds, their old addresses and anonymous denial.');
for (const [path, heading] of [['sources', 'Code sources'], ['improvement', 'Improve the evidence']]) {
  const response = await fetch(`http://127.0.0.1:4173/jkai/codegraph/${path}`, { headers });
  assert.equal(response.status, 200, `CodeGraph ${path} and its database queries must load`);
  assert.ok((await response.text()).includes(heading), `CodeGraph ${path} must render its surface`);
}
console.log('PASS: CodeGraph sources, and improvement queries.');
function capabilities() {
  return new Promise(resolve => {
    const req = request({ socketPath: '/run/jkai-builder/jkai-builder.sock', path: '/rpc', method: 'POST', headers: { 'content-type': 'application/json' }, timeout: 5000 }, res => {
      let raw = ''; res.on('data', c => raw += c); res.on('end', () => { try { resolve(JSON.parse(raw).result); } catch { resolve(null); } });
    });
    req.on('error', () => resolve(null)); req.on('timeout', () => { req.destroy(); resolve(null); });
    req.end(JSON.stringify({ method: 'developmentCapabilities', args: [] }));
  });
}
let ready = false;
for (let attempt = 0; attempt < 24; attempt++) {
  const result = await capabilities();
  if (result?.persistentSessions && result?.brokerConfigured) { ready = true; break; }
  await new Promise(resolve => setTimeout(resolve, 5000));
}
assert.ok(ready, 'Updated development builder is still pending; preserve any active build and check apply-when-idle status.');
console.log('PASS: production builder reports persistent Pi sessions and a configured workspace broker.');
