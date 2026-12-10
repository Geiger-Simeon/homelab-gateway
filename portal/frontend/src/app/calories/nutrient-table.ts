import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { NUTRIENTS, Nutrients, Unit } from './calories-api';
import { factor, grams, kcal } from './format';

// values per 100 g / portion next to the values for the chosen amount
@Component({
  selector: 'hl-nutrient-table',
  template: `
    <table>
      <thead>
        <tr>
          <th scope="col"><span class="visually-hidden">Nährwert</span></th>
          <th scope="col">{{ unit() === 'GRAM' ? '100 g' : '1 Portion' }}</th>
          <th scope="col">Menge</th>
        </tr>
      </thead>
      <tbody>
        @for (r of rows(); track r.key) {
          <tr [class.sub]="r.sub">
            <th scope="row">{{ r.label }}</th>
            <td>{{ r.base }}</td>
            <td>
              <b>{{ r.total }}</b>
            </td>
          </tr>
        }
      </tbody>
    </table>
  `,
  styles: `
    table {
      width: 100%;
      border-collapse: collapse;
      font-variant-numeric: tabular-nums;
    }
    th,
    td {
      padding: 6px 4px;
      text-align: right;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
    }
    th[scope='row'],
    thead th:first-child {
      text-align: left;
      font-weight: 400;
    }
    thead th {
      font: var(--mat-sys-label-medium);
      color: var(--mat-sys-on-surface-variant);
    }
    tr.sub th {
      padding-left: 16px;
      color: var(--mat-sys-on-surface-variant);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NutrientTable {
  readonly perUnit = input.required<Nutrients>();
  readonly unit = input.required<Unit>();
  readonly amount = input.required<number>();

  protected readonly rows = computed(() => {
    const f = factor(this.amount(), this.unit());
    const n = this.perUnit();
    return NUTRIENTS.map((x) => {
      const v = n[x.key];
      const fmt = (y: number | null) =>
        y == null ? '–' : x.unit === 'kcal' ? `${kcal(y)} kcal` : `${grams(y)} g`;
      return {
        key: x.key,
        label: x.label,
        sub: x.label.startsWith('davon'),
        base: fmt(v),
        total: fmt(v == null ? null : v * f),
      };
    });
  });
}
