import { IngredientLine, Option, UnitOption } from './recipe-api';

const FRACTIONS: Record<number, string> = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
const number = (value: number, digits: number) =>
  value.toLocaleString('de-DE', { maximumFractionDigits: digits });

/**
 * Scales one ingredient line from the recipe's servings to the shown ones and rounds the result to
 * something you can measure. Lines marked as not scalable (a pinch of salt) keep their amount.
 */
export function scaleLine(
  line: IngredientLine,
  factor: number,
): { amount: number | null; amountMax: number | null } {
  if (line.amount === null || !line.scalable || factor === 1) {
    return { amount: line.amount, amountMax: line.amountMax };
  }
  return {
    amount: roundFor(line.amount * factor, line.unit),
    amountMax: line.amountMax === null ? null : roundFor(line.amountMax * factor, line.unit),
  };
}

function roundFor(value: number, unit: string | null): number {
  if (value <= 0) {
    return 0;
  }
  switch (unit) {
    // two decimals like the shopping list, the display rounds g and ml further (massText)
    case 'G':
    case 'ML':
    case 'KG':
    case 'L':
      return Math.round(value * 100) / 100;
    case 'EL':
    case 'TL':
      return Math.max(0.25, Math.round(value * 4) / 4);
    default:
      return Math.max(0.5, Math.round(value * 2) / 2);
  }
}

/**
 * Amount with unit as shown in the list, e.g. "1,5 kg", "½ TL", "1 bis 2 Zehen". Empty without amount.
 */
export function amountText(
  amount: number | null,
  amountMax: number | null,
  unit: string | null,
  units: UnitOption[],
): string {
  if (amount === null) {
    return '';
  }
  if (unit === 'G' || unit === 'ML') {
    return massText(amount, amountMax, unit === 'G' ? 'g' : 'ml');
  }
  const option = units.find((u) => u.id === unit);
  const many = (amountMax ?? amount) > 1;
  const label = option ? (many ? option.plural : option.label) : '';
  const value =
    amountMax === null ? fraction(amount) : `${fraction(amount)} bis ${fraction(amountMax)}`;
  return label ? `${value} ${label}` : value;
}

function massText(amount: number, amountMax: number | null, unit: 'g' | 'ml'): string {
  const big = (amountMax ?? amount) >= 1000;
  const show = (v: number) => {
    if (big) {
      return number(v / 1000, 2);
    }
    if (v >= 100) {
      return number(Math.round(v / 5) * 5, 0);
    }
    if (v >= 10) {
      return number(Math.round(v), 0);
    }
    return number(Math.round(v * 2) / 2, 1);
  };
  const value = amountMax === null ? show(amount) : `${show(amount)} bis ${show(amountMax)}`;
  return `${value} ${big ? (unit === 'g' ? 'kg' : 'l') : unit}`;
}

function fraction(value: number): string {
  const quarters = Math.round(value * 4) / 4;
  const whole = Math.floor(quarters);
  const rest = FRACTIONS[quarters - whole];
  if (rest) {
    return whole ? `${whole}${rest}` : rest;
  }
  return number(value, 2);
}

/** "35 Min.", "2 Std.", "2 Std. 30 Min." */
export function durationText(minutes: number | null): string {
  if (!minutes) {
    return '';
  }
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) {
    return `${m} Min.`;
  }
  return m ? `${h} Std. ${m} Min.` : `${h} Std.`;
}

export function labelOf(options: Option[] | undefined, id: string): string {
  return options?.find((o) => o.id === id)?.label ?? id;
}
