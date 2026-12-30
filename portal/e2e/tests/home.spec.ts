import { expect, test } from './fixtures';

// the backend runs in the dev profile: every request is Max Mustermann (application-dev.yml),
// portal-admin plus every app role; nextcloud, recipe book and calorie counter forced online

test.describe('home', () => {
  test('given the dev user, when the portal opens, then it greets by first name', async ({
    page,
  }) => {
    // given
    const avatar = page.getByRole('img', { name: 'Angemeldet als Max Mustermann' });

    // when
    await page.goto('/');

    // then
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hallo Max');
    await expect(avatar).toBeVisible();
  });

  test('given an admin, when the portal opens, then the system panel shows pi and vps', async ({
    page,
  }) => {
    // given
    const system = page.getByRole('region', { name: 'System' });

    // when
    await page.goto('/');

    // then
    await expect(system.getByRole('heading', { level: 3 })).toHaveText(['Pi', 'VPS']);
    await expect(system.getByText('WireGuard-Tunnel')).toBeVisible();
  });

  test('given all app roles, when the portal opens, then every service has a card', async ({
    page,
  }) => {
    // given
    const services = page.getByRole('region', { name: 'Deine Dienste' });

    // when
    await page.goto('/');

    // then
    await expect(services.getByRole('heading', { level: 3 })).toHaveText([
      'Nextcloud',
      'Jellyfin',
      'Rezeptbuch',
      'Kalorienzähler',
    ]);
    await expect(services.getByRole('link', { name: /^Öffnen.*Nextcloud$/ })).toHaveAttribute(
      'href',
      'https://cloud.homelab.test',
    );
  });

  test('given the service list, when the online filter is picked, then planned ones are hidden', async ({
    page,
  }) => {
    // given
    await page.goto('/');
    const services = page.getByRole('region', { name: 'Deine Dienste' });

    // when
    await services.getByRole('option', { name: /^Online/ }).click();

    // then
    await expect(services.getByRole('heading', { level: 3 })).toHaveText([
      'Nextcloud',
      'Rezeptbuch',
      'Kalorienzähler',
    ]);
  });

  test('given the recipe book tile, when it is opened, then the portal routes to it', async ({
    page,
  }) => {
    // given
    await page.goto('/');

    // when
    await page.getByRole('link', { name: /^Öffnen.*Rezeptbuch$/ }).click();

    // then
    await expect(page).toHaveURL('/rezepte');
  });

  test('given the dark default, when the theme is toggled, then light survives a reload', async ({
    page,
  }) => {
    // given
    await page.goto('/');

    // when
    await page.getByRole('button', { name: 'Helles Design' }).click();

    // then
    await expect(page.getByRole('button', { name: 'Dunkles Design' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Dunkles Design' })).toBeVisible();
  });
});
