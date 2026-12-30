import { strFromU8, unzipSync } from 'fflate';

const MAX_FILES = 100;
// a recipe is a few KB; together with MAX_FILES this caps what a crafted ZIP can unpack to
const MAX_BYTES = 100_000;

/**
 * Unpacks the .md and .txt files of a ZIP, everything else in it is ignored and never unpacked.
 *
 * @throws Error with a message for the user if it is no ZIP, holds no recipe or is over the limits
 */
export function unzipRecipes(zip: Uint8Array): { name: string; text: string }[] {
  let count = 0;
  let tooBig = false;
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zip, {
      filter: ({ name, originalSize }) => {
        // macOS adds "__MACOSX/._name.md" next to every file
        if (!/\.(md|txt)$/i.test(name) || /(^|\/)\./.test(name)) {
          return false;
        }
        count++;
        tooBig ||= originalSize > MAX_BYTES;
        return !tooBig && count <= MAX_FILES;
      },
    });
  } catch {
    throw new Error('Die ZIP-Datei konnte nicht gelesen werden.');
  }
  if (tooBig || count > MAX_FILES) {
    throw new Error(`Die ZIP-Datei ist zu groß (höchstens ${MAX_FILES} Rezepte mit je 100 KB).`);
  }
  if (!count) {
    throw new Error('Die ZIP-Datei enthält keine .md- oder .txt-Datei.');
  }
  return Object.entries(entries).map(([name, data]) => ({ name, text: strFromU8(data) }));
}
