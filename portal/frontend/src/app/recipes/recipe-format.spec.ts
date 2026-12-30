import { IngredientLine, UnitOption } from './recipe-api';
import {
  amountInput,
  amountText,
  durationText,
  parseAmount,
  readAmountInput,
  scaleLine,
  stepParts,
} from './recipe-format';

const UNITS: UnitOption[] = [
  { id: 'G', label: 'g', plural: 'g' },
  { id: 'ML', label: 'ml', plural: 'ml' },
  { id: 'EL', label: 'EL', plural: 'EL' },
  { id: 'TL', label: 'TL', plural: 'TL' },
  { id: 'PRISE', label: 'Prise', plural: 'Prisen' },
  { id: 'STUECK', label: 'Stk.', plural: 'Stk.' },
  { id: 'ZEHE', label: 'Zehe', plural: 'Zehen' },
];

function line(
  amount: number | null,
  unit: string | null,
  extra: Partial<IngredientLine> = {},
): IngredientLine {
  return {
    amount,
    amountMax: null,
    unit,
    name: 'x',
    note: null,
    scalable: true,
    pantry: false,
    shopCategory: null,
    ...extra,
  };
}

function scaled(l: IngredientLine, factor: number): string {
  const s = scaleLine(l, factor);
  return amountText(s.amount, s.amountMax, l.unit, UNITS);
}

describe('recipe-format', () => {
  it('given 250 g, when shown at factor 1, then the amount stays', () => {
    // given
    const l = line(250, 'G');

    // when
    const text = scaled(l, 1);

    // then
    expect(text).toBe('250 g');
  });

  it('given grams or millilitres, when scaled past 1000, then shown as kg and l', () => {
    // given
    const grams = line(800, 'G');
    const millilitres = line(400, 'ML');

    // when
    const kg = scaled(grams, 1.5);
    const l = scaled(millilitres, 3);

    // then
    expect(kg).toBe('1,2 kg');
    expect(l).toBe('1,2 l');
  });

  it('given grams, when scaled, then rounded to something you can weigh', () => {
    // given
    const lines = [line(250, 'G'), line(30, 'G'), line(5, 'G')];

    // when
    const texts = [scaled(lines[0], 0.75), scaled(lines[1], 0.5), scaled(lines[2], 0.25)];

    // then
    expect(texts).toEqual(['190 g', '15 g', '1,5 g']);
  });

  it('given 250 g for 3 servings, when scaled to 2, then the amount has at most two decimals', () => {
    // given
    const l = line(250, 'G');

    // when
    const { amount } = scaleLine(l, 2 / 3);

    // then
    expect(amount).toBe(166.67);
  });

  it('given spoons, when scaled, then shown in quarters with fraction signs', () => {
    // given
    const tl = line(1, 'TL');
    const el = line(1, 'EL');

    // when
    const texts = [scaled(tl, 0.5), scaled(el, 1.5), scaled(tl, 0.1)];

    // then
    expect(texts).toEqual(['½ TL', '1½ EL', '¼ TL']);
  });

  it('given one clove, when doubled, then the plural label is used', () => {
    // given
    const l = line(1, 'ZEHE');

    // when
    const texts = [scaled(l, 1), scaled(l, 2)];

    // then
    expect(texts).toEqual(['1 Zehe', '2 Zehen']);
  });

  it('given a range, when scaled, then both ends scale', () => {
    // given
    const l = line(1, 'ZEHE', { amountMax: 2 });

    // when
    const text = scaled(l, 2);

    // then
    expect(text).toBe('2 bis 4 Zehen');
  });

  it('given a line that must not scale, when scaled, then the amount stays', () => {
    // given
    const l = line(1, 'PRISE', { scalable: false });

    // when
    const text = scaled(l, 3);

    // then
    expect(text).toBe('1 Prise');
  });

  it('given pieces, when scaled, then rounded to halves', () => {
    // given
    const two = line(2, 'STUECK');
    const one = line(1, 'STUECK');

    // when
    const texts = [scaled(two, 0.75), scaled(one, 0.1)];

    // then
    expect(texts).toEqual(['1½ Stk.', '½ Stk.']);
  });

  it('given no amount, when scaled, then nothing is shown', () => {
    // given
    const l = line(null, null);

    // when
    const text = scaled(l, 2);

    // then
    expect(text).toBe('');
  });

  it('given minutes, when formatted, then minutes and hours are shown', () => {
    // given
    const minutes = [35, 120, 150, null];

    // when
    const texts = minutes.map(durationText);

    // then
    expect(texts).toEqual(['35 Min.', '2 Std.', '2 Std. 30 Min.', '']);
  });
});

describe('parseAmount', () => {
  it('given lines with amount, range and unit spellings, when parsed, then amount, unit and rest split', () => {
    // given
    const texts = [
      '250 g Nudeln',
      '1-2 Zehen Knoblauch',
      '1 bis 2 TL Zimt',
      '½ TL Salz',
      '2 Zwiebeln',
      '200g Feta',
      'Salz',
    ];

    // when
    const parsed = texts.map((t) => parseAmount(t, UNITS));

    // then
    expect(parsed).toEqual([
      { amount: 250, amountMax: null, unit: 'G', rest: 'Nudeln' },
      { amount: 1, amountMax: 2, unit: 'ZEHE', rest: 'Knoblauch' },
      { amount: 1, amountMax: 2, unit: 'TL', rest: 'Zimt' },
      { amount: 0.5, amountMax: null, unit: 'TL', rest: 'Salz' },
      { amount: 2, amountMax: null, unit: 'STUECK', rest: 'Zwiebeln' },
      { amount: 200, amountMax: null, unit: 'G', rest: 'Feta' },
      { amount: null, amountMax: null, unit: null, rest: 'Salz' },
    ]);
  });
});

describe('stepParts', () => {
  it('given amounts in braces, when shown for double the servings, then they are scaled and marked', () => {
    // given
    const step = '{250 g} Nudeln mit {2} Zwiebeln und {1 bis 2 Zehen} Knoblauch 10 Minuten kochen.';

    // when
    const parts = stepParts(step, 2, UNITS);

    // then
    expect(parts.map((p) => (p.amount ? `[${p.text}]` : p.text)).join('')).toBe(
      '[500 g] Nudeln mit [4] Zwiebeln und [2 bis 4 Zehen] Knoblauch 10 Minuten kochen.',
    );
  });

  it('given a brace without an amount, when shown, then the text stays as written', () => {
    // given
    const step = 'Mit {etwas} Salz abschmecken.';

    // when
    const parts = stepParts(step, 2, UNITS);

    // then
    expect(parts.map((p) => p.text).join('')).toBe('Mit etwas Salz abschmecken.');
    expect(parts.some((p) => p.amount)).toBe(false);
  });
});

describe('amount input', () => {
  it('given amounts, when shown in an input field, then they stay in their own unit', () => {
    expect(amountInput(265, null, 'G')).toBe('265');
    expect(amountInput(1200, null, 'G')).toBe('1200');
    expect(amountInput(176.67, null, 'G')).toBe('175');
    expect(amountInput(0.5, null, 'TL')).toBe('0,5');
    expect(amountInput(1, 2, 'ZEHE')).toBe('1-2');
    expect(amountInput(null, null, null)).toBe('');
  });

  it('given a typed amount, when read, then comma, point, fraction and range work', () => {
    expect(readAmountInput(' 1,5 ')).toEqual({ amount: 1.5, amountMax: null });
    expect(readAmountInput('1.5')).toEqual({ amount: 1.5, amountMax: null });
    expect(readAmountInput('½')).toEqual({ amount: 0.5, amountMax: null });
    expect(readAmountInput('1-2')).toEqual({ amount: 1, amountMax: 2 });
  });

  it('given text that is no usable amount, when read, then there is none', () => {
    for (const text of ['', '0', '-1', 'abc', '2 kg', '2-1', '0,001', '123456789']) {
      expect(readAmountInput(text), text).toBeNull();
    }
  });
});
