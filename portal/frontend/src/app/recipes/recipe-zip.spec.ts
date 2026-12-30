import { strToU8, zipSync } from 'fflate';

import { unzipRecipes } from './recipe-zip';

describe('unzipRecipes', () => {
  it('reads .md and .txt, also in folders, and ignores everything else', () => {
    const zip = zipSync({
      'a.md': strToU8('# Käsespätzle'),
      'ordner/b.TXT': strToU8('# B'),
      'virus.exe': strToU8('x'),
      'bild.md.png': strToU8('x'),
      '__MACOSX/._a.md': strToU8('x'),
    });

    expect(unzipRecipes(zip)).toEqual([
      { name: 'a.md', text: '# Käsespätzle' },
      { name: 'ordner/b.TXT', text: '# B' },
    ]);
  });

  it('refuses broken, empty and oversized files', () => {
    expect(() => unzipRecipes(strToU8('kein zip'))).toThrow('nicht gelesen');
    expect(() => unzipRecipes(zipSync({ 'a.exe': strToU8('x') }))).toThrow('enthält keine');
    expect(() => unzipRecipes(zipSync({ 'a.md': new Uint8Array(100_001) }))).toThrow('zu groß');
    const many = Object.fromEntries(
      Array.from({ length: 101 }, (_, i) => [`${i}.md`, strToU8('# x')]),
    );
    expect(() => unzipRecipes(zipSync(many))).toThrow('zu groß');
  });

  it('never unpacks more than the size the ZIP declares', () => {
    const zip = zipSync({ 'a.md': new Uint8Array(5_000_000) });
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    // uncompressed size in the central directory, offset 24 after its signature
    for (let i = 0; i < zip.length - 4; i++) {
      if (view.getUint32(i, true) === 0x02014b50) {
        view.setUint32(i + 24, 10, true);
      }
    }

    let size = 0;
    try {
      size = unzipRecipes(zip)[0].text.length;
    } catch {
      // refusing it is fine as well
    }
    expect(size).toBeLessThanOrEqual(10);
  });
});
