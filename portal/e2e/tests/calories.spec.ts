import { expect, test } from './fixtures';

// a fixed day in the past, the diary belongs to the dev user; its whole week (monday 10 to
// sunday 16 march) is emptied before each test, the week test counts the logged days;
// the food search runs against dev/bls-sample.csv
const DAY = '2025-03-10';
const WEEK = Array.from({ length: 7 }, (_, i) => `2025-03-${String(10 + i).padStart(2, '0')}`);
const BARCODE = '4000000000017';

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
});
