import { IngredientLine, UnitOption } from './recipe-api';
import { amountText, durationText, scaleLine } from './recipe-format';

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
  it('keeps the amount at factor 1', () => {
    expect(scaled(line(250, 'G'), 1)).toBe('250 g');
  });

  it('switches to kg and l from 1000 on', () => {
    expect(scaled(line(800, 'G'), 1.5)).toBe('1,2 kg');
    expect(scaled(line(400, 'ML'), 3)).toBe('1,2 l');
  });

  it('rounds grams to something you can weigh', () => {
    expect(scaled(line(250, 'G'), 0.75)).toBe('190 g');
    expect(scaled(line(30, 'G'), 0.5)).toBe('15 g');
    expect(scaled(line(5, 'G'), 0.25)).toBe('1,5 g');
  });

  it('shows spoons in quarters with fraction signs', () => {
    expect(scaled(line(1, 'TL'), 0.5)).toBe('½ TL');
    expect(scaled(line(1, 'EL'), 1.5)).toBe('1½ EL');
    expect(scaled(line(1, 'TL'), 0.1)).toBe('¼ TL');
  });

  it('uses the plural label above one', () => {
    expect(scaled(line(1, 'ZEHE'), 1)).toBe('1 Zehe');
    expect(scaled(line(1, 'ZEHE'), 2)).toBe('2 Zehen');
  });

  it('scales ranges on both ends', () => {
    expect(scaled(line(1, 'ZEHE', { amountMax: 2 }), 2)).toBe('2 bis 4 Zehen');
  });

  it('leaves lines alone that must not scale', () => {
    expect(scaled(line(1, 'PRISE', { scalable: false }), 3)).toBe('1 Prise');
  });

  it('rounds pieces to halves', () => {
    expect(scaled(line(2, 'STUECK'), 0.75)).toBe('1½ Stk.');
    expect(scaled(line(1, 'STUECK'), 0.1)).toBe('½ Stk.');
  });

  it('shows nothing without amount', () => {
    expect(scaled(line(null, null), 2)).toBe('');
  });

  it('formats durations', () => {
    expect(durationText(35)).toBe('35 Min.');
    expect(durationText(120)).toBe('2 Std.');
    expect(durationText(150)).toBe('2 Std. 30 Min.');
    expect(durationText(null)).toBe('');
  });
});
