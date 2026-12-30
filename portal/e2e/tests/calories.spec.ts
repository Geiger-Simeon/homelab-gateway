import { Page } from '@playwright/test';

import { expect, test } from './fixtures';

// a fixed day in the past, the diary belongs to the dev user; its whole week (monday 10 to
// sunday 16 march) is emptied before each test, the week test counts the logged days;
// the food search runs against dev/bls-sample.csv
const DAY = '2025-03-10';
const WEEK = Array.from({ length: 7 }, (_, i) => `2025-03-${String(10 + i).padStart(2, '0')}`);
const BARCODE = '4000000000017';
const NO_GOALS = { kcal: null, protein: null, fat: null, carbs: null };

// logs a food from the search with its amount in grams
async function logFood(page: Page, meal: string, food: string, grams: number): Promise<void> {
  await page.getByRole('button', { name: `${meal} eintragen` }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('searchbox', { name: 'Suchen' }).fill(food);
  await dialog.getByRole('button', { name: food }).click();
  await dialog.getByRole('spinbutton', { name: 'Menge' }).fill(String(grams));
  await dialog.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(dialog).toBeHidden();
}

test.describe('calorie counter', () => {
  test.beforeEach(async ({ request }) => {
    for (const date of WEEK) {
      const day = await request.get(`/api/calories/days/${date}`);
      expect(day.ok()).toBeTruthy();
      for (const entry of (await day.json()).entries) {
        expect((await request.delete(`/api/calories/entries/${entry.id}`)).ok()).toBeTruthy();
      }
    }
    for (const food of await (await request.get('/api/calories/foods/own')).json()) {
      expect((await request.delete(`/api/calories/foods/${food.ref}`)).ok()).toBeTruthy();
    }
    expect((await request.put('/api/calories/goals', { data: NO_GOALS })).ok()).toBeTruthy();
  });

  test('given an empty day, when a food is added to breakfast, then the day total counts it', async ({
    page,
  }) => {
    // given
    await page.goto(`/kalorien?tag=${DAY}`);
    const total = page.getByRole('region', { name: 'Tagessumme' });
    await expect(total).toContainText(/^0\s*kcal/);

    // when
    await page.getByRole('button', { name: 'Frühstück eintragen' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('searchbox', { name: 'Suchen' }).fill('Haferflocken');
    await dialog.getByRole('button', { name: /^Hafer Flocken/ }).click();
    await dialog.getByRole('spinbutton', { name: 'Menge' }).fill('50');
    await dialog.getByRole('button', { name: 'Hinzufügen' }).click();

    // then
    await expect(total).toContainText(/^174\s*kcal/);
    await expect(page.getByRole('region', { name: 'Frühstück' })).toContainText('Hafer Flocken');
  });

  test('given an entry, when it is deleted, then the day is empty again', async ({
    page,
    request,
  }) => {
    // given
    await page.goto(`/kalorien?tag=${DAY}`);
    await page.getByRole('button', { name: 'Snacks eintragen' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('searchbox', { name: 'Suchen' }).fill('Hühnerei roh');
    await dialog.getByRole('button', { name: /^Hühnerei roh/ }).click();
    await dialog.getByRole('button', { name: 'Hinzufügen' }).click();
    const snacks = page.getByRole('region', { name: 'Snacks' });

    // when
    await snacks.getByRole('button', { name: /^Hühnerei/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();

    // then
    await expect(snacks.getByRole('listitem')).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Tagessumme' })).toContainText(/^0\s*kcal/);
    expect((await (await request.get(`/api/calories/days/${DAY}`)).json()).entries).toEqual([]);
  });

  test('given an entry, when the week opens, then the day shows up in the chart', async ({
    page,
  }) => {
    // given
    await page.goto(`/kalorien?tag=${DAY}`);
    await page.getByRole('button', { name: 'Abendessen eintragen' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('searchbox', { name: 'Suchen' }).fill('Reis');
    await dialog.getByRole('button', { name: /^Reis poliert/ }).click();
    await dialog.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(page.getByRole('region', { name: 'Tagessumme' })).toContainText(/^351\s*kcal/);

    // when
    await page.getByRole('tab', { name: 'Woche' }).click();

    // then
    const chart = page.getByRole('region', { name: 'Energie pro Tag' });
    await expect(chart.getByRole('listitem', { name: /^Mo 10\. März/ })).toContainText('351');
    await expect(page.getByRole('region', { name: 'Wochenschnitt' })).toContainText(
      /1 \/ 7\s*Tage erfasst/,
    );
  });

  test('given an entry, when amount and meal change, then it moves with the new total', async ({
    page,
  }) => {
    // given
    await page.goto(`/kalorien?tag=${DAY}`);
    await logFood(page, 'Frühstück', 'Hafer Flocken', 50);

    // when
    const breakfast = page.getByRole('region', { name: 'Frühstück' });
    await breakfast.getByRole('button', { name: /^Hafer Flocken/ }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('spinbutton', { name: 'Menge' }).fill('100');
    await dialog.getByRole('option', { name: 'Abendessen' }).click();
    await dialog.getByRole('button', { name: 'Speichern' }).click();

    // then
    await expect(page.getByRole('region', { name: 'Abendessen' })).toContainText('348 kcal');
    await expect(breakfast.getByRole('listitem')).toHaveCount(0);
  });

  test('given a logged food, when a daily goal is saved, then the day shows what is left', async ({
    page,
  }) => {
    // given
    await page.goto(`/kalorien?tag=${DAY}`);
    await logFood(page, 'Frühstück', 'Hafer Flocken', 50);

    // when
    await page.getByRole('button', { name: 'Tagesziele' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('spinbutton', { name: 'Energie' }).fill('2000');
    await dialog.getByRole('button', { name: 'Speichern' }).click();

    // then
    const total = page.getByRole('region', { name: 'Tagessumme' });
    await expect(total).toContainText(/von 2\.?000 kcal/);
    await expect(total).toContainText(/noch 1\.?826/);
  });

  test('given an unknown food, when it is created by hand, then it can be logged', async ({
    page,
  }) => {
    // given
    const name = `E2E Riegel ${Date.now()}`;
    await page.goto(`/kalorien?tag=${DAY}`);
    await page.getByRole('button', { name: 'Snacks eintragen' }).click();
    const add = page.getByRole('dialog', { name: 'Eintragen' });
    await add.getByRole('searchbox', { name: 'Suchen' }).fill(name);

    // when
    await add.getByRole('button', { name: 'Eigenes Lebensmittel anlegen' }).click();
    const food = page.getByRole('dialog', { name: 'Neues Lebensmittel' });
    await food.getByRole('textbox', { name: 'Name' }).fill(name);
    await food.getByRole('spinbutton', { name: 'Energie' }).fill('400');
    await food.getByRole('button', { name: 'Speichern' }).click();
    await page.getByRole('spinbutton', { name: 'Menge' }).fill('50');
    await page.getByRole('button', { name: 'Hinzufügen' }).click();

    // then
    const snacks = page.getByRole('region', { name: 'Snacks' });
    await expect(snacks).toContainText(name);
    await expect(snacks).toContainText('200 kcal');
  });

  test('given a recipe, when a portion is logged, then its calories count', async ({
    page,
    request,
  }) => {
    // given
    const title = `E2E Kalorien ${Date.now()}`;
    const recipe = await request.post('/api/recipes', {
      data: {
        title,
        servings: 2,
        kcalPerServing: 600,
        proteinPerServing: 40,
        tags: [],
        ingredientGroups: [
          { ingredients: [{ amount: 200, unit: 'G', name: 'Linsen', shopCategory: 'TROCKEN' }] },
        ],
        steps: ['Linsen kochen.'],
      },
    });
    expect(recipe.ok()).toBeTruthy();
    await page.goto(`/kalorien?tag=${DAY}`);

    // when
    await logFood(page, 'Mittagessen', title, 1.5);

    // then
    await expect(page.getByRole('region', { name: 'Mittagessen' })).toContainText(title);
    await expect(page.getByRole('region', { name: 'Tagessumme' })).toContainText(/^900\s*kcal/);
  });

  test('given a meal saved as template, when it is applied to the next day, then its food is logged there', async ({
    page,
  }) => {
    // given
    const name = `E2E Vorlage ${Date.now()}`;
    await page.goto(`/kalorien?tag=${DAY}`);
    await logFood(page, 'Frühstück', 'Hafer Flocken', 50);
    await page.getByRole('button', { name: 'Frühstück: Menü' }).click();
    await page.getByRole('menuitem', { name: 'Als Vorlage speichern' }).click();
    await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill(name);
    await page.getByRole('dialog').getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    // when
    await page.getByRole('button', { name: 'Nächster Tag' }).click();
    await expect(page.getByRole('region', { name: 'Tagessumme' })).toContainText(/^0\s*kcal/);
    await page.getByRole('button', { name: 'Frühstück eintragen' }).click();
    await page.getByRole('dialog').getByRole('option', { name: 'Vorlagen' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: new RegExp(`^${name}.*kcal`) })
      .click();

    // then
    await expect(page.getByRole('region', { name: 'Frühstück' })).toContainText('Hafer Flocken');
    await expect(page.getByRole('region', { name: 'Tagessumme' })).toContainText(/^174\s*kcal/);
  });

  // the dev profile has the Open Food Facts lookup switched off, so this is the path for a product it doesn't know
  test('given an unknown barcode, when the food is created by hand, then the next search by barcode finds it', async ({
    page,
  }) => {
    // given
    await page.goto(`/kalorien?tag=${DAY}`);
    await page.getByRole('button', { name: 'Mittagessen eintragen' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('searchbox', { name: 'Suchen' }).fill(BARCODE);
    await expect(dialog).toContainText('Nichts gefunden.');

    // when
    await dialog.getByRole('button', { name: 'Eigenes Lebensmittel anlegen' }).click();
    const form = page.getByRole('dialog', { name: 'Neues Lebensmittel' });
    await expect(form.getByRole('textbox', { name: 'Barcode' })).toHaveValue(BARCODE);
    await form.getByRole('textbox', { name: 'Name' }).fill('Salat Dienstag');
    await form.getByRole('spinbutton', { name: 'Energie' }).fill('120');
    await form.getByRole('button', { name: 'Speichern' }).click();
    await page.getByRole('dialog').getByRole('spinbutton', { name: 'Menge' }).fill('250');
    await page.getByRole('dialog').getByRole('button', { name: 'Hinzufügen' }).click();

    // then
    await expect(page.getByRole('region', { name: 'Tagessumme' })).toContainText(/^300\s*kcal/);
    await page.getByRole('button', { name: 'Abendessen eintragen' }).click();
    await page.getByRole('dialog').getByRole('searchbox', { name: 'Suchen' }).fill(BARCODE);
    await expect(
      page.getByRole('dialog').getByRole('button', { name: /^Salat Dienstag/ }),
    ).toBeVisible();
  });

  test('given a barcode Open Food Facts knows, when it is searched, then the form is filled in', async ({
    page,
  }) => {
    // given: answered here, the tests never call Open Food Facts
    await page.route(`**/api/calories/foods/lookup/${BARCODE}`, (route) =>
      route.fulfill({
        json: { ...NO_GOALS, name: 'Salat Bowl', barcode: BARCODE, kcal: 95, protein: 4.5 },
      }),
    );
    await page.goto(`/kalorien?tag=${DAY}`);
    await page.getByRole('button', { name: 'Mittagessen eintragen' }).click();
    const add = page.getByRole('dialog', { name: 'Eintragen' });
    await add.getByRole('searchbox', { name: 'Suchen' }).fill(BARCODE);

    // when
    await add.getByRole('button', { name: 'Eigenes Lebensmittel anlegen' }).click();

    // then
    const form = page.getByRole('dialog', { name: 'Neues Lebensmittel' });
    await expect(form.getByRole('textbox', { name: 'Name' })).toHaveValue('Salat Bowl');
    await expect(form.getByRole('spinbutton', { name: 'Energie' })).toHaveValue('95');
    await form.getByRole('button', { name: 'Speichern' }).click();
    await page.getByRole('spinbutton', { name: 'Menge' }).fill('200');
    await page.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(page.getByRole('region', { name: 'Mittagessen' })).toContainText('190 kcal');
  });
});
