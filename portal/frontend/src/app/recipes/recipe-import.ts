import { IngredientGroup, RecipeInput, UnitOption } from './recipe-api';
import { parseAmount } from './recipe-format';

/**
 * Reads a recipe from the Markdown format in docs/recipe-import-format.md, the result goes into the form
 * and is only stored when saved there.
 *
 * @throws Error with a message for the user if the file has no title
 */
export function parseRecipe(text: string, units: UnitOption[]): RecipeInput {
  const recipe: RecipeInput = {
    title: '',
    servings: 4,
    durationMinutes: null,
    kcalPerServing: null,
    proteinPerServing: null,
    fatPerServing: null,
    carbsPerServing: null,
    tags: [],
    ingredientGroups: [],
    steps: [],
    notes: [],
  };
  let section = '';
  let group: IngredientGroup | null = null;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      continue;
    }
    if (/^#(?!#)/.test(line)) {
      recipe.title = line.replace(/^#\s*/, '');
      continue;
    }
    if (/^##(?!#)/.test(line)) {
      section = line.replace(/^##\s*/, '').toLowerCase();
      group = null;
      continue;
    }
    if (/^###/.test(line)) {
      group = { name: line.replace(/^###\s*/, ''), ingredients: [] };
      recipe.ingredientGroups.push(group);
      continue;
    }
    const item = line.replace(/^(?:[-*•]|\d+[.)])\s*/, '');
    if (section.startsWith('zutaten')) {
      if (!group) {
        group = { name: null, ingredients: [] };
        recipe.ingredientGroups.push(group);
      }
      const a = parseAmount(item, units);
      const comma = a.rest.indexOf(', ');
      group.ingredients.push({
        amount: a.amount,
        amountMax: a.amountMax,
        unit: a.unit,
        name: (comma < 0 ? a.rest : a.rest.slice(0, comma)).trim(),
        note: comma < 0 ? null : a.rest.slice(comma + 2).trim(),
        scalable: true,
        pantry: false,
        shopCategory: null,
      });
    } else if (section.startsWith('zubereitung')) {
      recipe.steps.push(item);
    } else if (section.startsWith('hinweis')) {
      recipe.notes.push(item);
    } else {
      field(recipe, line);
    }
  }
  recipe.ingredientGroups = recipe.ingredientGroups.filter((g) => g.ingredients.length);
  if (!recipe.title) {
    throw new Error('Die Datei hat keinen Titel (erste Zeile „# Titel“).');
  }
  return recipe;
}

export interface ImportFile {
  fileName: string;
  // null if the file could not be read, error says why
  recipe: RecipeInput | null;
  error: string | null;
  // a stored recipe or an earlier file has the same title
  duplicate: boolean;
}

/** Parses several files at once, a broken one doesn't stop the others. */
export function parseFiles(
  files: { name: string; text: string }[],
  units: UnitOption[],
  existingTitles: string[],
): ImportFile[] {
  const seen = new Set(existingTitles.map((t) => t.toLowerCase()));
  return files.map(({ name, text }) => {
    try {
      const recipe = parseRecipe(text, units);
      const title = recipe.title.toLowerCase();
      const duplicate = seen.has(title);
      seen.add(title);
      return { fileName: name, recipe, error: null, duplicate };
    } catch (e) {
      const error = e instanceof Error ? e.message : 'Datei konnte nicht gelesen werden';
      return { fileName: name, recipe: null, error, duplicate: false };
    }
  });
}

// "Portionen: 4", "Dauer: 1 Std. 20 Min.", "kcal: 520", "Tags: Vegetarisch, Einfrierbar"
function field(recipe: RecipeInput, line: string): void {
  const m = /^([^:]+):\s*(.*)$/.exec(line);
  if (!m) {
    return;
  }
  const key = m[1].trim().toLowerCase();
  const value = m[2].trim();
  const num = Number(/\d+/.exec(value)?.[0] ?? NaN);
  const int = Number.isNaN(num) ? null : num;
  if (key === 'tags') {
    recipe.tags = value
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
  } else if (key === 'portionen') {
    recipe.servings = int ?? recipe.servings;
  } else if (key === 'dauer') {
    const h = Number(/(\d+)\s*(?:std|h)/i.exec(value)?.[1] ?? 0);
    const min = Number(/(\d+)\s*min/i.exec(value)?.[1] ?? (h ? 0 : (int ?? 0)));
    recipe.durationMinutes = h * 60 + min || null;
  } else if (key === 'kcal') {
    recipe.kcalPerServing = int;
  } else if (key === 'eiweiß' || key === 'eiweiss' || key === 'protein') {
    recipe.proteinPerServing = int;
  } else if (key === 'fett') {
    recipe.fatPerServing = int;
  } else if (key === 'kohlenhydrate') {
    recipe.carbsPerServing = int;
  }
}
