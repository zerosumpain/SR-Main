import { expect, test } from '@playwright/test';

test.use({ baseURL: 'http://127.0.0.1:5273' });

test('news controls preserve the desk, filters and scroll without a page transition', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/news');
  await expect(page.locator('.story').first()).toBeVisible();
  // SSR renders the controls before hydration attaches their handlers. The flaps
  // are only there once it has, and the first row may be from HN before that.
  await expect(page.locator('.board .flaps').first()).toBeVisible({ timeout: 20_000 });
  await expect(async () => {
    const picker = page.getByRole('combobox', { name: 'Filter by lane or source' });
    await picker.selectOption('hacker-news');
    await expect(page.locator('.story-source').first()).toHaveText('HN', { timeout: 500 });
  }).toPass();
  await page.getByRole('searchbox').fill('hacker');
  // At the controls, which are under the summary and the field: a click on one off screen scrolls to it.
  await page.locator('.desk-tools').evaluate((element) => element.scrollIntoView({ behavior: 'instant', block: 'center' }));
  // Where the board is on the screen. What is over it may be a line longer in
  // another view, and the browser then scrolls by that much to hold it still.
  const place = () => page.locator('.wall').evaluate((element) => element.getBoundingClientRect().top);
  const held = await place();
  await page.evaluate(() => {
    document.querySelector('#news-title')!.setAttribute('data-preserved', 'yes');
    document.documentElement.dataset.transitions = '0';
    const original = document.startViewTransition?.bind(document);
    if (original) document.startViewTransition = ((...args: Parameters<typeof original>) => {
      document.documentElement.dataset.transitions = String(Number(document.documentElement.dataset.transitions) + 1);
      return original(...args);
    }) as typeof document.startViewTransition;
  });
  let documents = 0;
  page.on('request', (request) => { if (request.resourceType() === 'document') documents++; });

  for (const view of ['New', 'Best', 'Top']) {
    await page.getByRole('navigation', { name: 'Feed order' }).getByRole('link', { name: view, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`view=${view.toLowerCase()}`));
    await expect(page.locator('.desk')).toHaveAttribute('aria-busy', 'false');
    await expect(page.getByRole('searchbox')).toHaveValue('hacker');
    await expect(page.getByRole('combobox', { name: 'Filter by lane or source' })).toHaveValue('hacker-news');
    await expect(page.locator('#news-title')).toHaveAttribute('data-preserved', 'yes');
    expect(Math.abs(await place() - held)).toBeLessThan(3);
  }
  await page.goBack();
  await expect(page).toHaveURL(/view=best/);
  await expect(page.getByRole('searchbox')).toHaveValue('hacker');
  await expect(page.locator('html')).toHaveAttribute('data-transitions', '0');
  expect(documents).toBe(0);
  await page.screenshot({ path: '/tmp/news-desktop.png' });
});

// BOTH widths, because only the phone was ever checked. The toolbar's desktop
// row was five fixed tracks wide, so adding the lane filter and three more
// sources pushed its minimum past `.desk` at every desktop size — and `.hs`
// clips rather than scrolls, so the search box and Refresh simply were not
// there. The phone case stayed green throughout: below 1200 the row reflows.
test('the board holds five stories, turns to the new ones in place, and says what it says in words', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/news');
  const board = page.locator('.board');
  await expect(board.locator('.flaps')).toHaveCount(5, { timeout: 20_000 });
  await expect(board.locator('.run a')).toHaveCount(5);
  const titles = () => board.locator('.run a').allTextContents();
  const before = await titles();
  expect(before.every((t) => t.trim().length > 0)).toBe(true);
  // Nothing is on the board and in the list as well.
  const listed = await page.locator('.story h3 a').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
  for (const href of await board.locator('.run a').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href))) expect(listed).not.toContain(href);
  const height = (await board.locator('.run').first().boundingBox())!.height;
  await page.getByRole('combobox', { name: 'Filter by lane or source' }).selectOption('lane:public');
  await expect.poll(titles).not.toEqual(before);
  expect((await board.locator('.run').first().boundingBox())!.height).toBe(height);
  // Nothing found: five blank lines and no links, not a shorter board.
  await page.getByRole('searchbox').fill('zzqqxx nothing');
  await expect(board.locator('.run a')).toHaveCount(0);
  await expect(board.locator('.flaps')).toHaveCount(5);
  await expect(page.getByText('No stories match this view.')).toBeVisible();
});

test('Top opens in order of points, and every line says its points and heat', async ({ page }) => {
  await page.goto('/news');
  await expect(page.locator('.board .flaps').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('navigation', { name: 'Order stories' }).getByRole('link', { name: 'Points' })).toHaveAttribute('aria-current', 'page');
  const column = (n: number) => page.locator(`.story .figures > div:nth-child(${n}) dd`).evaluateAll((els) => els.map((e) => Number(e.textContent!.replace(/[^0-9]/g, ''))));
  const points = await column(1);
  expect(points.length).toBeGreaterThan(20);
  expect(points).toEqual(points.toSorted((a, b) => b - a));
  await page.getByRole('navigation', { name: 'Order stories' }).getByRole('link', { name: 'Heat' }).click();
  await expect(page).toHaveURL(/sort=heat/);
  await expect(page.locator('.desk')).toHaveAttribute('aria-busy', 'false');
  const heat = await column(2);
  expect(heat).toEqual(heat.toSorted((a, b) => b - a));
  expect(Math.max(...heat)).toBeLessThanOrEqual(100);
});

for (const viewport of [
  { name: 'a narrow mobile viewport', width: 390, height: 844, shot: '/tmp/news-mobile.png' },
  { name: 'a desktop viewport', width: 1440, height: 900, shot: '/tmp/news-desktop-fit.png' },
]) {
  test(`news desk fits ${viewport.name}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto('/news');
    await expect(page.locator('.story').first()).toBeVisible();
    for (const selector of ['.desk', '.desk-tools', '.board', '.views', '.rest']) {
      expect(await page.locator(selector).evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    }
    await page.screenshot({ path: viewport.shot });
  });
}

test('Ars stories open in the reader and retain their source when saved', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/news');
  await expect(async () => {
    await page.getByRole('combobox', { name: 'Filter by lane or source' }).selectOption('ars-technica');
    await expect(page.locator('.story-source').first()).toHaveText('ARS', { timeout: 500 });
  }).toPass();
  const reader = page.locator('.story').first().getByRole('link', { name: /^Read and summarise/ });
  const href = (await reader.getAttribute('href'))!;
  expect(href).toMatch(/^\/news\/ars-technica\//);
  await reader.click();
  await expect(page.locator('.tb .kicker')).toContainText('ARS', { timeout: 20_000 });
  await expect(page.getByRole('link', { name: 'Open original ↗' })).toHaveAttribute('href', /^https:\/\/arstechnica.com\//);
  const favourite = page.locator('button.favourite');
  const wasSaved = await favourite.getAttribute('aria-pressed') === 'true';
  if (!wasSaved) {
    await favourite.click();
    await expect(favourite).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });
  }
  try {
    await page.goto('/news?view=favourites');
    await expect(page.locator(`a[href="${href}"]`)).toBeVisible();
  } finally {
    if (!wasSaved) {
      const restored = await page.request.post('/api/news/actions', {
        headers: { origin: 'http://127.0.0.1:5273' },
        data: { action: 'favourite', source: 'ars-technica', id: href.split('/').at(-1) },
      });
      expect(restored.ok()).toBe(true);
      expect(await restored.json()).toMatchObject({ favourited: false });
    }
  }
});

test('a topic followed and left out changes the lists, and is taken off again', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/news');
  await expect(page.locator('.board .flaps').first()).toBeVisible({ timeout: 20_000 });
  const topics = page.locator('#topics'), word = 'Zymurgy';
  const put = async (press: 'Follow' | 'Leave out', list: string) => {
    await topics.getByRole('textbox', { name: 'A topic' }).fill(word);
    await topics.getByRole('button', { name: press, exact: true }).click();
    const item = topics.locator('.lists > div', { has: page.getByRole('heading', { name: list }) }).getByText(word, { exact: true });
    await expect(item).toBeVisible({ timeout: 20_000 });
  };
  await put('Follow', 'Following');
  // One word is on one list: leaving it out stops following it.
  await put('Leave out', 'Leaving out');
  await expect(topics.getByText(word, { exact: true })).toHaveCount(1);
  await topics.getByRole('button', { name: `Remove ${word}` }).click();
  await expect(topics.getByText(word, { exact: true })).toHaveCount(0, { timeout: 20_000 });
});
