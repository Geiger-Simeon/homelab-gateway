import { UnitOption } from './recipe-api';
import { parseFiles, parseRecipe } from './recipe-import';

const UNITS: UnitOption[] = [
  { id: 'G', label: 'g', plural: 'g' },
  { id: 'EL', label: 'EL', plural: 'EL' },
  { id: 'ZEHE', label: 'Zehe', plural: 'Zehen' },
  { id: 'STUECK', label: 'Stk.', plural: 'Stk.' },
];

const FILE = `# Linsen-Curry

Portionen: 2
Dauer: 1 Std. 5 Min.
kcal: 610
Eiweiß: 28 g
Fett: 20
Kohlenhydrate: 70 g
Tags: Vegetarisch, Einfrierbar

## Zutaten
- 200 g rote Linsen, gewaschen
- 1-2 Zehen Knoblauch
- Salz

### Topping
- 2 EL Joghurt

## Zubereitung
1. {200 g} Linsen in Wasser kochen.
2. Abschmecken.

## Hinweise
- Schmeckt am zweiten Tag besser.
`;

describe('parseRecipe', () => {
  it('given a file in the import format, when parsed, then every field lands in the recipe', () => {
    // given
    const text = FILE;

    // when
    const r = parseRecipe(text, UNITS);

    // then
    expect(r.title).toBe('Linsen-Curry');
    expect([r.servings, r.durationMinutes, r.kcalPerServing, r.proteinPerServing]).toEqual([
      2, 65, 610, 28,
    ]);
    expect([r.fatPerServing, r.carbsPerServing]).toEqual([20, 70]);
    expect(r.tags).toEqual(['Vegetarisch', 'Einfrierbar']);
    expect(r.ingredientGroups.map((g) => g.name)).toEqual([null, 'Topping']);
    expect(r.ingredientGroups[0].ingredients[0]).toMatchObject({
      amount: 200,
      unit: 'G',
      name: 'rote Linsen',
      note: 'gewaschen',
    });
    expect(r.ingredientGroups[0].ingredients[1]).toMatchObject({
      amount: 1,
      amountMax: 2,
      unit: 'ZEHE',
    });
    expect(r.ingredientGroups[0].ingredients[2]).toMatchObject({
      amount: null,
      unit: null,
      name: 'Salz',
    });
    expect(r.steps).toEqual(['{200 g} Linsen in Wasser kochen.', 'Abschmecken.']);
    expect(r.notes).toEqual(['Schmeckt am zweiten Tag besser.']);
  });

  it('given a file without a title, when parsed, then it is rejected', () => {
    // given
    const text = '## Zutaten\n- 1 Apfel';

    // when
    const parse = () => parseRecipe(text, UNITS);

    // then
    expect(parse).toThrow(/Titel/);
  });
});

describe('parseFiles', () => {
  it('given a broken file and known titles, when parsed, then the rest is kept and duplicates are marked', () => {
    const files = [
      { name: 'a.md', text: FILE },
      { name: 'b.md', text: 'kein Rezept' },
      { name: 'c.md', text: '# Pizza' },
      { name: 'd.md', text: '# pizza' },
    ];

    const result = parseFiles(files, UNITS, ['linsen-curry']);

    expect(result.map((f) => f.recipe?.title ?? null)).toEqual([
      'Linsen-Curry',
      null,
      'Pizza',
      'pizza',
    ]);
    expect(result.map((f) => f.duplicate)).toEqual([true, false, false, true]);
    expect(result[1]).toMatchObject({ fileName: 'b.md', error: expect.stringContaining('Titel') });
  });
});
