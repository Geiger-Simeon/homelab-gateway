import { APIRequestContext, Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';

// the recipe book is shared, every test brings its own recipe with a unique title;
// the shopping list belongs to the dev user, so it is emptied before each test

async function createRecipe(
  request: APIRequestContext,
  title: string,
  tags: string[] = [],
): Promise<number> {
  const response = await request.post('/api/recipes', {
    data: {
      title,
      servings: 2,
      kcalPerServing: 600,
      proteinPerServing: 40,
      tags,
      ingredientGroups: [
        {
          ingredients: [
            { amount: 200, unit: 'G', name: 'Linsen', shopCategory: 'TROCKEN' },
            { amount: 1, unit: 'PRISE', name: 'Salz', scalable: false, pantry: true },
          ],
        },
      ],
      steps: ['Linsen kochen.'],
    },
  });
  expect(response.ok()).toBeTruthy();
  return (await response.json()).id;
}

// mat-select opened by keyboard, a click right below the sticky toolbar lands on the toolbar
async function select(page: Page, label: string, option: string): Promise<void> {
  const combobox = page.getByRole('combobox', { name: label });
  await combobox.focus();
  await combobox.press('Enter');
  await page.getByRole('option', { name: option, exact: true }).click();
  await expect(combobox).toHaveAttribute('aria-expanded', 'false');
}

function values(fields: Locator): Promise<string[]> {
  return fields.evaluateAll((all) => all.map((f) => (f as HTMLInputElement).value));
}

function uniqueTitle(name: string): string {
  return `E2E ${name} ${Date.now()}`;
}

test.describe('recipe book', () => {
  test.beforeEach(async ({ request }) => {
    expect((await request.delete('/api/shopping')).ok()).toBeTruthy();
  });

  test('given the form, when a new recipe is saved, then its page shows it', async ({ page }) => {
    // given
    const title = uniqueTitle('Formular');
    await page.goto('/rezepte/neu');

    // when
    await page.getByRole('textbox', { name: 'Titel' }).fill(title);
    await page.getByRole('spinbutton', { name: 'Menge' }).fill('150');
    await select(page, 'Einheit', 'g');
    await page.getByRole('textbox', { name: 'Zutat' }).fill('Magerquark');
    await page.getByRole('textbox', { name: 'Schritt 1' }).fill('Verrühren.');
    await page.getByRole('button', { name: 'Speichern' }).click();

    // then
    await expect(page).toHaveURL(/\/rezepte\/\d+$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(
      page.getByRole('listitem').filter({ hasText: /150 g\s*Magerquark/ }),
    ).toBeVisible();
  });

  test('given a recipe, when the list is searched for it, then it is the only hit', async ({
    page,
    request,
  }) => {
    // given
    const title = uniqueTitle('Suche');
    await createRecipe(request, title);
    await page.goto('/rezepte');

    // when
    await page.getByRole('searchbox', { name: 'Suchen' }).fill(title);

    // then
    await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText([title]);
  });

  test('given a recipe for 2, when a serving is added, then scalable amounts grow', async ({
    page,
    request,
  }) => {
    // given
    const id = await createRecipe(request, uniqueTitle('Portionen'));
    await page.goto(`/rezepte/${id}`);

    // when
    await page.getByRole('button', { name: 'Eine Portion mehr' }).click();

    // then
    await expect(page.getByRole('group', { name: 'Portionen' }).getByRole('status')).toHaveText(
      '3',
    );
    await expect(page.getByRole('listitem').filter({ hasText: /300 g\s*Linsen/ })).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: /1 Prise\s*Salz/ })).toBeVisible();
  });

  test('given a recipe, when it goes to the shopping list, then pantry items stay off', async ({
    page,
    request,
  }) => {
    // given
    const id = await createRecipe(request, uniqueTitle('Einkauf'));
    await page.goto(`/rezepte/${id}`);

    // when
    await page.getByRole('button', { name: 'Zur Einkaufsliste' }).click();
    const saved = page.waitForResponse((r) => r.url().endsWith('/api/shopping') && r.ok());
    await page.getByRole('dialog').getByRole('button', { name: 'Hinzufügen (1)' }).click();
    await saved;
    await page.goto('/rezepte/einkaufsliste');

    // then
    await expect(page.getByRole('main')).toContainText('Linsen');
    await expect(page.getByRole('main')).not.toContainText('Salz');
  });

  test('given a recipe, when a photo is uploaded, then it shows within the csp', async ({
    page,
    request,
  }) => {
    // given
    const title = uniqueTitle('Foto');
    const id = await createRecipe(request, title);
    await page.goto(`/rezepte/${id}`);
    // 1x1 png, the frontend turns it into a jpeg before the upload
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );

    // when
    await page.locator('input[type=file]').setInputFiles({
      name: 'foto.png',
      mimeType: 'image/png',
      buffer: png,
    });

    // then
    const photo = page.getByRole('img', { name: `Foto: ${title}` });
    await expect(photo).toBeVisible();
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  });

  test('given a markdown file, when it is imported and saved, then step amounts scale', async ({
    page,
  }) => {
    // given
    const title = uniqueTitle('Import');
    const markdown = [
      `# ${title}`,
      'Portionen: 2',
      '## Zutaten',
      '- 200 g Linsen',
      '## Zubereitung',
      '1. {200 g} Linsen kochen.',
    ].join('\n');
    await page.goto('/rezepte');

    // when
    await page.locator('input[type=file]').setInputFiles({
      name: 'rezept.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from(markdown),
    });
    await expect(page.getByRole('textbox', { name: 'Titel' })).toHaveValue(title);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await page.getByRole('button', { name: 'Eine Portion mehr' }).click();

    // then
    await expect(
      page.getByRole('listitem').filter({ hasText: /300 g\s*Linsen kochen/ }),
    ).toBeVisible();
  });

  test('given a tag, when it is renamed, then the list filters by the new name', async ({
    page,
    request,
  }) => {
    // given
    const title = uniqueTitle('Tags');
    const tag = `Alt ${Date.now()}`;
    const renamed = `Neu ${Date.now()}`;
    await createRecipe(request, title, [tag]);
    await page.goto('/rezepte');

    // when
    await page.getByRole('button', { name: 'Tags bearbeiten' }).click();
    const dialog = page.getByRole('dialog');
    // the fields are labelled with the number of recipes, only the value tells the tags apart
    const fields = dialog.getByRole('textbox');
    await expect.poll(() => values(fields)).toContain(tag);
    await fields.nth((await values(fields)).indexOf(tag)).fill(renamed);
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await page.getByRole('option', { name: renamed }).click();

    // then
    await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText([title]);
    await expect(page.getByRole('option', { name: tag })).toHaveCount(0);
  });

  test('given a recipe, when it is deleted, then the list no longer has it', async ({
    page,
    request,
  }) => {
    // given
    const title = uniqueTitle('Löschen');
    const id = await createRecipe(request, title);
    await page.goto(`/rezepte/${id}`);

    // when
    await page.getByRole('button', { name: 'Rezept löschen' }).click();
    // the list loads after the navigation, an empty list would pass the check below too early
    const listed = page.waitForResponse((r) => r.url().endsWith('/api/recipes') && r.ok());
    await page.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();

    // then
    await expect(page).toHaveURL('/rezepte');
    await listed;
    await expect(page.getByRole('main')).not.toContainText(title);
    expect((await request.get(`/api/recipes/${id}`)).status()).toBe(404);
  });
});
