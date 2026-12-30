import { Page } from '@playwright/test';

import { expect, test } from './fixtures';

// no page for it yet, so the browser only opens the portal and the answers come from /api/security;
// the example files are backend/dev/logins.json and vulnerabilities.json

// a browser of its own per test, the same one within a few seconds counts as one page load
test.use({
  userAgent: async ({}, use) => {
    await use(`E2E browser ${Date.now()}`);
  },
});

interface Login {
  id: number;
  userAgent: string;
  confirmed: boolean;
}

// from the page, so the device cookie of this browser goes along
async function ownLogins(page: Page): Promise<Login[]> {
  return page.evaluate(async () => {
    const { logins } = await (await fetch('/api/security')).json();
    return logins.filter((l: Login) => l.userAgent === navigator.userAgent);
  });
}

test.describe('security', () => {
  test('given a new browser, when the portal opens, then it is one unconfirmed login that stays the same', async ({
    page,
    context,
  }) => {
    // when
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hallo Max');

    // then
    const [login, ...others] = await ownLogins(page);
    expect(others).toEqual([]);
    expect(login.confirmed).toBe(false);
    const device = (await context.cookies()).find((c) => c.name === '__Host-hl_device');
    expect(device).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax' });

    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hallo Max');
    expect((await ownLogins(page)).map((l) => l.id)).toEqual([login.id]);
  });

  test('given an unconfirmed browser, when it confirms itself, then it is refused', async ({
    page,
    consoleErrors,
  }) => {
    // given
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hallo Max');
    const [login] = await ownLogins(page);

    // when
    const status = await page.evaluate(
      async (id) => (await fetch(`/api/security/logins/${id}/confirm`, { method: 'POST' })).status,
      login.id,
    );

    // then
    expect(status).toBe(403);
    expect((await ownLogins(page))[0].confirmed).toBe(false);
    // the browser logs the 403
    consoleErrors.length = 0;
  });

  test('given collected vulnerabilities, when they are read, then all of them are listed', async ({
    request,
  }) => {
    // when
    const response = await request.get('/api/security');

    // then
    expect(response.ok()).toBeTruthy();
    const { vulnerabilities } = await response.json();
    expect(vulnerabilities.map((v: { title: string }) => v.title)).toEqual([
      'org.example:lib',
      'openssl',
    ]);
  });
});
