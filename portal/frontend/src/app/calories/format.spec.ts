import { addDays, amount, dayLabel, grams, kcal } from './format';

describe('format', () => {
  it('given numbers, when formatted, then german separators and sensible precision are used', () => {
    // given
    const values = { kcal: 1234.6, smallGrams: 6.65, bigGrams: 42.4 };

    // when
    const text = [
      kcal(values.kcal),
      kcal(null),
      grams(values.smallGrams),
      grams(values.bigGrams),
      amount(150, 'GRAM'),
      amount(1, 'PORTION'),
      amount(1.5, 'PORTION'),
    ];

    // then
    expect(text).toEqual(['1.235', '–', '6,7', '42', '150 g', '1 Portion', '1,5 Portionen']);
  });

  it('given dates around today, when labelled, then relative names are used', () => {
    // given
    const now = '2026-12-10';

    // when
    const labels = [dayLabel(now, now), dayLabel('2026-12-09', now), dayLabel('2026-12-11', now)];

    // then
    expect(labels).toEqual(['Heute', 'Gestern', 'Morgen']);
  });

  it('given a month or year end, when adding days, then the calendar rolls over', () => {
    // when
    const next = [addDays('2026-12-31', 1), addDays('2026-03-01', -1)];

    // then
    expect(next).toEqual(['2027-01-01', '2026-02-28']);
  });
});
