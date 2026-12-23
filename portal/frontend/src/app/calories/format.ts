import { Unit } from './calories-api';

const INT = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const ONE = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const TWO = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });

export function kcal(v: number | null | undefined): string {
  return v == null ? '–' : INT.format(v);
}

// one decimal below 10 g, whole grams above
export function grams(v: number | null | undefined): string {
  if (v == null) {
    return '–';
  }
  return (Math.abs(v) < 10 ? ONE : INT).format(v);
}

export function amount(v: number, unit: Unit): string {
  if (unit === 'GRAM') {
    return `${INT.format(v)} g`;
  }
  return v === 1 ? '1 Portion' : `${TWO.format(v)} Portionen`;
}

export function factor(v: number, unit: Unit): number {
  return unit === 'GRAM' ? v / 100 : v;
}

export function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function fromIso(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s: string, n: number): string {
  const d = fromIso(s);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

export function today(): string {
  return isoDate(new Date());
}

const WEEKDAY = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const SHORT = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });
const DOW = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });

export function dayLabel(s: string, now = today()): string {
  if (s === now) {
    return 'Heute';
  }
  if (s === addDays(now, -1)) {
    return 'Gestern';
  }
  if (s === addDays(now, 1)) {
    return 'Morgen';
  }
  return WEEKDAY.format(fromIso(s));
}

export function shortDate(s: string): string {
  return SHORT.format(fromIso(s));
}

export function weekday(s: string): string {
  return DOW.format(fromIso(s));
}
