import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { UnitOption } from './recipe-api';
import { amountInput, readAmountInput } from './recipe-format';
import { ShoppingLine } from './shopping-api';

export interface ShoppingChoice {
  line: ShoppingLine;
  amountText: string;
  pantry: boolean;
}

export interface AddToShoppingData {
  title: string;
  servings: number;
  units: UnitOption[];
  choices: ShoppingChoice[];
}

// typed only, everything else is counted and gets − and +
const MEASURED_UNITS = new Set(['G', 'KG', 'ML', 'L']);

interface Row {
  picked: boolean;
  text: string;
}

/**
 * Lets the user pick the ingredients for the list and change how much to buy; pantry items start
 * unticked. Closes with the picked lines.
 */
@Component({
  selector: 'hl-add-to-shopping',
  imports: [MatDialogModule, MatButtonModule, MatCheckboxModule, MatIconModule],
  template: `
    <h2 mat-dialog-title>Zur Einkaufsliste</h2>
    <mat-dialog-content>
      <p class="hint">
        {{ data.title }} · {{ data.servings }} {{ data.servings === 1 ? 'Portion' : 'Portionen' }}
      </p>
      <ul>
        @for (c of choices; track $index; let i = $index) {
          @let row = rows()[i];
          <li>
            <mat-checkbox [checked]="row.picked" (change)="toggle(i, $event.checked)">
              <span class="name">{{ c.line.name }}</span>
              @if (c.amountText || c.pantry) {
                <span class="recipe" [class.changed]="row.picked && row.text !== c.text">
                  {{ c.amountText ? 'Rezept: ' + c.amountText : '' }}
                  {{ c.amountText && c.pantry ? '·' : '' }}
                  {{ c.pantry ? 'Vorrat' : '' }}
                </span>
              }
            </mat-checkbox>
            @if (c.text) {
              <div class="amount">
                @if (c.counted) {
                  <button
                    mat-icon-button
                    type="button"
                    [attr.aria-label]="c.line.name + ' weniger'"
                    [disabled]="!row.text"
                    (click)="step(i, -1)"
                  >
                    <mat-icon svgIcon="remove" />
                  </button>
                }
                <input
                  type="text"
                  inputmode="decimal"
                  autocomplete="off"
                  maxlength="12"
                  [class.counted]="c.counted"
                  [attr.aria-label]="c.line.name + ', Menge' + (c.unit ? ' in ' + c.unit : '')"
                  [value]="row.text"
                  (input)="type(i, field.value)"
                  (focus)="field.select()"
                  #field
                />
                @if (c.counted) {
                  <button
                    mat-icon-button
                    type="button"
                    [attr.aria-label]="c.line.name + ' mehr'"
                    (click)="step(i, 1)"
                  >
                    <mat-icon svgIcon="add" />
                  </button>
                } @else {
                  <span class="unit" aria-hidden="true">{{ c.unit }}</span>
                }
              </div>
            }
          </li>
        }
      </ul>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="all(true)">Alle</button>
      <button mat-button type="button" (click)="all(false)">Keine</button>
      <button mat-button type="button" mat-dialog-close>Abbrechen</button>
      <button mat-flat-button type="button" [disabled]="count() === 0" (click)="ok()">
        Hinzufügen ({{ count() }})
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .hint {
      margin: 0 0 8px;
      color: var(--mat-sys-on-surface-variant);
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 60px;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
    }
    mat-checkbox {
      flex: 1;
      min-width: 0;
      /* lines the box up with the text above, long names need the room on a phone */
      margin-left: -11px;
    }
    .name,
    .recipe {
      display: block;
      overflow-wrap: anywhere;
      hyphens: auto;
    }
    .recipe {
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .recipe.changed {
      color: var(--hl-warn-fg);
    }
    .amount {
      flex: none;
      display: flex;
      align-items: center;
      width: 128px;
      height: 44px;
      box-sizing: border-box;
      border: 1px solid var(--mat-sys-outline);
      border-radius: 8px;

      &:focus-within {
        border-color: var(--mat-sys-primary);
      }
    }
    input {
      flex: 1;
      min-width: 0;
      height: 100%;
      box-sizing: border-box;
      padding: 0 6px 0 12px;
      border: 0;
      outline: 0;
      background: none;
      color: var(--mat-sys-on-surface);
      /* below 16px iOS zooms into the field */
      font: var(--mat-sys-body-large);
      text-align: right;

      &.counted {
        padding: 0;
        text-align: center;
      }
    }
    .unit {
      padding-right: 12px;
      color: var(--mat-sys-on-surface-variant);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddToShopping {
  protected readonly data = inject<AddToShoppingData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<AddToShopping, ShoppingLine[]>);

  protected readonly choices = this.data.choices.map((c) => ({
    ...c,
    // the recipe's amount as the field shows it, empty without an amount
    text: amountInput(c.line.amount, c.line.amountMax, c.line.unit),
    unit: this.data.units.find((u) => u.id === c.line.unit)?.label ?? '',
    counted: !MEASURED_UNITS.has(c.line.unit ?? ''),
  }));
  protected readonly rows = signal<Row[]>(
    this.choices.map((c) => ({ picked: !c.pantry, text: c.text })),
  );
  protected readonly count = computed(() => this.rows().filter((r) => r.picked).length);

  protected toggle(index: number, picked: boolean): void {
    this.update(index, (r) => this.pick(index, r, picked));
  }

  protected all(picked: boolean): void {
    this.rows.update((rows) => rows.map((r, i) => this.pick(i, r, picked)));
  }

  /** Changing the amount also picks the ingredient, no usable amount unpicks it. */
  protected type(index: number, text: string): void {
    this.update(index, () => ({ text, picked: readAmountInput(text) !== null }));
  }

  protected step(index: number, delta: number): void {
    const now = readAmountInput(this.rows()[index].text);
    // a range counts from its upper end, "1-2" minus one is 1
    const next = Math.max(0, (now ? (now.amountMax ?? now.amount) : 0) + delta);
    this.type(index, next ? amountInput(next, null, this.choices[index].line.unit) : '');
  }

  protected ok(): void {
    const rows = this.rows();
    this.ref.close(
      this.choices.flatMap((c, i) => {
        if (!rows[i].picked) {
          return [];
        }
        // untouched lines keep the exact amount, the field shows it rounded
        const typed = rows[i].text === c.text ? null : readAmountInput(rows[i].text);
        return [typed ? { ...c.line, ...typed } : c.line];
      }),
    );
  }

  // picking an ingredient without a usable amount brings the recipe's amount back
  private pick(index: number, row: Row, picked: boolean): Row {
    const reset = picked && readAmountInput(row.text) === null;
    return { picked, text: reset ? this.choices[index].text : row.text };
  }

  private update(index: number, change: (r: Row) => Row): void {
    this.rows.update((rows) => rows.map((r, i) => (i === index ? change(r) : r)));
  }
}
