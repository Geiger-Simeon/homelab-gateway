import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { ShoppingLine } from './shopping-api';

export interface ShoppingChoice {
  line: ShoppingLine;
  amountText: string;
  pantry: boolean;
}

export interface AddToShoppingData {
  title: string;
  servings: number;
  choices: ShoppingChoice[];
}

/** Lets the user pick the ingredients for the list; pantry items start unticked. Closes with the picked lines. */
@Component({
  selector: 'hl-add-to-shopping',
  imports: [MatDialogModule, MatButtonModule, MatCheckboxModule],
  template: `
    <h2 mat-dialog-title>Zur Einkaufsliste</h2>
    <mat-dialog-content>
      <p class="hint">
        {{ data.title }} · {{ data.servings }} {{ data.servings === 1 ? 'Portion' : 'Portionen' }}
      </p>
      <ul>
        @for (c of data.choices; track $index; let i = $index) {
          <li>
            <mat-checkbox [checked]="picked()[i]" (change)="toggle(i, $event.checked)">
              {{ c.line.name }}
              @if (c.amountText) {
                <span class="amount">{{ c.amountText }}</span>
              }
            </mat-checkbox>
            @if (c.pantry) {
              <span class="pantry">Vorrat</span>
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
      border-bottom: 1px solid var(--mat-sys-outline-variant);
    }
    .amount {
      margin-left: 6px;
      color: var(--mat-sys-on-surface-variant);
    }
    .pantry {
      font: var(--mat-sys-label-small);
      padding: 2px 8px;
      border-radius: 8px;
      background: var(--mat-sys-surface-container-highest);
      color: var(--mat-sys-on-surface-variant);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddToShopping {
  protected readonly data = inject<AddToShoppingData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<AddToShopping, ShoppingLine[]>);

  protected readonly picked = signal(this.data.choices.map((c) => !c.pantry));
  protected readonly count = computed(() => this.picked().filter(Boolean).length);

  protected toggle(index: number, checked: boolean): void {
    this.picked.update((p) => p.map((v, i) => (i === index ? checked : v)));
  }

  protected all(checked: boolean): void {
    this.picked.update((p) => p.map(() => checked));
  }

  protected ok(): void {
    this.ref.close(this.data.choices.filter((_, i) => this.picked()[i]).map((c) => c.line));
  }
}
