import { Page } from '@playwright/test';

import { expect, test } from './fixtures';

// the service worker is blocked everywhere else (playwright.config.ts)
test.use({ serviceWorkers: 'allow' });

// opens the portal and waits until the service worker controls the page and has the app shell
async function openInstalled(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hallo Max');
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

test.describe('pwa', () => {
  test('given the portal, when the manifest is read, then it is installable with its icons', async ({
    page,
    request,
  }) => {
    // given
    await page.goto('/');
    const href = await page.locator('link[rel=manifest]').getAttribute('href');

    // when
    const response = await request.get(`/${href}`);

    // then
    expect(response.headers()['content-type']).toBe('application/manifest+json');
    const manifest = await response.json();
    expect(manifest).toMatchObject({ name: 'homelab', start_url: '/', display: 'standalone' });
    expect(manifest.icons.length).toBeGreaterThan(0);
    for (const icon of manifest.icons) {
      const image = await request.get(`/${icon.src}`);
      expect(image.headers()['content-type'], icon.src).toBe('image/png');
    }
  });

  test('given the service worker, when the portal is used, then no api answer is cached', async ({
    page,
  }) => {
    // given
    await openInstalled(page);

    // when
    const cached = await page.evaluate(async () => {
      const names = await caches.keys();
      const keys = await Promise.all(names.map(async (n) => (await caches.open(n)).keys()));
      return keys.flat().map((r) => new URL(r.url).pathname);
    });

    // then
    expect(cached).toContain('/index.html');
    expect(cached.filter((path) => path.startsWith('/api/'))).toEqual([]);
  });

  test('given an expired session, when the installed portal starts, then it ends at the login', async ({
    page,
    context,
  }) => {
    // given: the answer of nginx without a session, also for requests of the service worker
    await openInstalled(page);
    await context.route(/\/rezepte$/, (route) =>
      route.fulfill({ status: 302, headers: { Location: '/oauth2/start' } }),
    );
    await context.route(/\/oauth2\/start$/, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<h1>Microsoft login</h1>' }),
    );

    // when
    await page.goto('/rezepte');

    // then
    await expect(page).toHaveURL('/oauth2/start');
    await expect(page.getByRole('heading')).toHaveText('Microsoft login');
  });

  test('given the installed portal, when it starts offline, then only the app shell opens', async ({
    page,
    context,
    consoleErrors,
  }) => {
    // given
    await openInstalled(page);
    await context.setOffline(true);

    // when
    await page.reload();

    // then
    await expect(page.getByRole('link', { name: 'homelab' })).toBeVisible();
    await expect(page.getByText('Das Portal ist gerade nicht erreichbar.')).toBeVisible();
    for (const path of ['/logout', '/oauth2/start']) {
      // 504 from the service worker, depending on the chromium build goto returns or throws it
      const status = await page.goto(path).then(
        (answer) => answer?.status(),
        () => 504,
      );
      expect(status, path).toBe(504);
      await expect(page.getByRole('link', { name: 'homelab' }), path).toHaveCount(0);
    }
    // the network is gone, that is what this test is about
    consoleErrors.length = 0;
  });
});
