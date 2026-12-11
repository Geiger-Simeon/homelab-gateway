import { expect, START_URL, test } from './fixtures';

test.describe('start page', () => {
  test.use({ baseURL: START_URL });

  test('given the start page, when login is clicked, then it goes to the portal', async ({
    page,
  }) => {
    // given
    await page.goto('/');

    // when
    await page.getByRole('link', { name: 'Anmelden' }).click();

    // then
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hallo Max');
  });

  test('given an unknown path, when it is opened, then it ends up in the portal', async ({
    page,
  }) => {
    // given
    const path = '/gibt-es-nicht';

    // when
    await page.goto(path);

    // then
    await expect(page).toHaveURL('http://127.0.0.1:4300/');
  });
});
