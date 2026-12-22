/**
 * Drive the merged development journey in a real browser.
 *
 * Two registers on one page have to be checked as two: the BUILDS (live
 * features, delivery-backed) and the ARCHIVE (every earlier build, and the
 * route from one of those to a card on /projects). A screenshot of the first
 * proves nothing about the second, and the archive is the half carrying the
 * actions that would lose data if they broke.
 *
 * Runs against any database, including an empty one, and sends nothing. It
 * proves the surface renders and its controls exist; it does not prove a build
 * works.
 *
 *   BASE=http://localhost:5191 node scripts/qa/develop-journey-preview.mjs
 */
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const base = process.env.BASE ?? 'http://localhost:5191';
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
// Registered before anything happens. A listener attached at the end of the
// script watches nothing, so the assertion below could only ever pass.
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));

await page.goto(`${base}/jkai/develop`, { waitUntil: 'networkidle' });

// The heading is the ask itself, and the release check pins the same words.
await page.getByRole('heading', { name: 'What should we build?' }).waitFor();
await page.getByLabel('Product area', { exact: true }).waitFor();
const draft = page.getByRole('button', { name: 'Draft the brief', exact: true });
assert.ok(await draft.isDisabled(), 'an empty ask must not be sent');
await page.getByLabel('What should we build?', { exact: true }).fill('Compare two weeks of health data');
assert.ok(await draft.isEnabled(), 'an ask can be sent');

// The two permissions the journey turns on.
await page.getByLabel('Where it stops', { exact: true }).selectOption('production');
await page.getByLabel('Autopilot', { exact: true }).check();
await page.getByLabel('Round limit', { exact: true }).fill('4');
assert.equal(await page.getByLabel('Round limit').inputValue(), '4', 'the round limit must be editable');

// The features come from the server with the page, so this counts what the
// database holds instead of stubbing it.
await page.getByRole('heading', { name: 'Builds', exact: true }).waitFor();
console.log(`feature rows: ${await page.locator('a[href^="/jkai/develop/"] >> visible=true').count()}`);
await page.screenshot({ path: '/tmp/develop-portfolio.png', fullPage: true });

// The archive: its filter, its record of endings and the publication actions.
await page.getByRole('button', { name: /^Archive/ }).click();
await page.getByRole('heading', { name: 'Archive', exact: true }).waitFor();
assert.equal(new URL(page.url()).searchParams.get('tab'), 'archive', 'the tab must be in the URL so a back link can name it');
const rows = await page.locator('a[href^="/jkai/builds/"]').count();
console.log(`archive rows: ${rows}`);
if (rows > 0) await page.getByRole('button', { name: 'Delete' }).first().waitFor();
await page.screenshot({ path: '/tmp/develop-archive.png', fullPage: true });

// The retired pages must land on the journey, not 404.
for (const path of ['/jkai/builds', '/jkai/builds/new']) {
  const response = await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
  assert.ok(new URL(page.url()).pathname.startsWith('/jkai/develop'), `${path} must redirect to /jkai/develop`);
  assert.ok(response.ok(), `${path} must resolve`);
}

// Phone width: the rail carries controls, and a rail that scrolls horizontally
// puts them off screen. This is the measurement that caught Stop at 387px.
const phone = await context.newPage();
await phone.setViewportSize({ width: 390, height: 844 });
await phone.goto(`${base}/jkai/develop?tab=archive`, { waitUntil: 'networkidle' });
await phone.getByRole('heading', { name: 'Archive', exact: true }).waitFor();
const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
assert.ok(overflow <= 1, `the page must not scroll horizontally on a phone (overflowed by ${overflow}px)`);
await phone.screenshot({ path: '/tmp/develop-archive-phone.png', fullPage: true });

assert.deepEqual(errors, [], 'no browser errors');

await browser.close();
console.log('PASS: the ask and its options, the builds, the archive with its actions, both redirects, and a phone width that does not overflow.');
console.log('Screenshots: /tmp/develop-portfolio.png /tmp/develop-archive.png /tmp/develop-archive-phone.png');
