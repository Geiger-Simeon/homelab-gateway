import { IngredientLine, UnitOption } from './recipe-api';

const FRACTIONS: Record<number, string> = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
const number = (value: number, digits: number) =>
  value.toLocaleString('de-DE', { maximumFractionDigits: digits });

/**
 * Scales one ingredient line from the recipe's servings to the shown ones and rounds the result to
 * something you can measure. Lines marked as not scalable (a pinch of salt) keep their amount.
 */
export function scaleLine(
  line: Pick<IngredientLine, 'amount' | 'amountMax' | 'unit' | 'scalable'>,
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
  const show = (v: number) => (big ? number(v / 1000, 2) : number(roundMass(v), 1));
  const value = amountMax === null ? show(amount) : `${show(amount)} bis ${show(amountMax)}`;
  return `${value} ${big ? (unit === 'g' ? 'kg' : 'l') : unit}`;
}

/** Grams and millilitres as shown: steps of 5 from 100, whole from 10, halves below. */
function roundMass(value: number): number {
  if (value >= 100) {
    return Math.round(value / 5) * 5;
  }
  return value >= 10 ? Math.round(value) : Math.round(value * 2) / 2;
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

const editNumber = (value: number, unit: string | null) =>
  String(unit === 'G' || unit === 'ML' ? roundMass(value) : Math.round(value * 100) / 100).replace(
    '.',
    ',',
  );

/** Amount without unit for an input field, always in the line's own unit: "1200", "0,5", "1-2". */
export function amountInput(
  amount: number | null,
  amountMax: number | null,
  unit: string | null,
): string {
  if (amount === null) {
    return '';
  }
  const from = editNumber(amount, unit);
  return amountMax === null ? from : `${from}-${editNumber(amountMax, unit)}`;
}

/** Reads what amountInput writes or the user typed. Null if it isn't an amount above zero. */
export function readAmountInput(text: string): { amount: number; amountMax: number | null } | null {
  const { amount, amountMax, rest } = parseAmount(text, []);
  if (amount === null || rest) {
    return null;
  }
  // the backend takes two decimals and eight digits before them
  const from = Math.round(amount * 100) / 100;
  const to = amountMax === null ? null : Math.round(amountMax * 100) / 100;
  if (from <= 0 || Math.max(from, to ?? 0) >= 1e8 || (to !== null && to < from)) {
    return null;
  }
  return { amount: from, amountMax: to };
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

const NUMBER = String.raw`(\d+(?:[.,]\d+)?\s*[½¼¾]?|[½¼¾])`;
const AMOUNT = new RegExp(
  String.raw`^${NUMBER}(?:\s*(?:-|–|bis)\s*${NUMBER})?(?:\s+|$|(?=\p{L}))`,
  'u',
);
const VULGAR: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75 };
// spellings that aren't the label or plural of a unit
const UNIT_ALIASES: Record<string, string> = { stück: 'STUECK', packung: 'PACKUNG', gramm: 'G' };

function toNumber(text: string): number {
  const t = text.replace(/\s/g, '');
  const vulgar = VULGAR[t.slice(-1)];
  if (vulgar !== undefined) {
    return (t.length > 1 ? Number(t.slice(0, -1)) : 0) + vulgar;
  }
  return Number(t.replace(',', '.'));
}

/**
 * Reads an amount at the start of a text: "250 g Nudeln", "1-2 Zehen Knoblauch", "½ TL", "2 Eier".
 * Without a known unit after the number the unit is pieces. Text without a leading number has no amount.
 */
export function parseAmount(
  text: string,
  units: UnitOption[],
): { amount: number | null; amountMax: number | null; unit: string | null; rest: string } {
  const m = AMOUNT.exec(text.trim());
  if (!m) {
    return { amount: null, amountMax: null, unit: null, rest: text.trim() };
  }
  let rest = text.trim().slice(m[0].length);
  const word = /^\S+/.exec(rest)?.[0] ?? '';
  const lower = word.toLowerCase();
  const known =
    units.find((u) => u.label.toLowerCase() === lower || u.plural.toLowerCase() === lower)?.id ??
    UNIT_ALIASES[lower];
  if (known) {
    rest = rest.slice(word.length).trim();
  }
  return {
    amount: toNumber(m[1]),
    amountMax: m[2] === undefined ? null : toNumber(m[2]),
    unit: known ?? 'STUECK',
    rest,
  };
}

export interface StepPart {
  text: string;
  amount: boolean;
}

/**
 * Splits a step into text and amounts. Amounts are written in braces, "{250 g} Nudeln kochen", and are
 * scaled like an ingredient line. A brace that doesn't hold an amount is shown as written.
 */
export function stepParts(step: string, factor: number, units: UnitOption[]): StepPart[] {
  const parts: StepPart[] = [];
  let last = 0;
  for (const m of step.matchAll(/\{([^{}]+)\}/g)) {
    if (m.index > last) {
      parts.push({ text: step.slice(last, m.index), amount: false });
    }
    const a = parseAmount(m[1], units);
    if (a.amount === null || a.rest) {
      parts.push({ text: m[1], amount: false });
    } else {
      const unit = a.unit === 'STUECK' && !/stk|stück/i.test(m[1]) ? null : a.unit;
      const scaled = scaleLine({ ...a, unit, scalable: true }, factor);
      parts.push({ text: amountText(scaled.amount, scaled.amountMax, unit, units), amount: true });
    }
    last = m.index + m[0].length;
  }
  if (last < step.length) {
    parts.push({ text: step.slice(last), amount: false });
  }
  return parts;
}
