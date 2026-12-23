import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Observable } from 'rxjs';

import { CaloriesApi, Entry, MEALS, Meal } from './calories-api';
import { NutrientTable } from './nutrient-table';

// change amount or meal of a diary entry, or delete it
@Component({
  selector: 'hl-entry-dialog',
  imports: [
    FormsModule,
    MatButtonModule,
    MatChipsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    NutrientTable,
  ],
  template: `
    <h2 mat-dialog-title>{{ entry.name }}</h2>
    <mat-dialog-content class="content">
      <mat-form-field class="amount">
        <mat-label>Menge</mat-label>
        <input
          matInput
          type="number"
          inputmode="decimal"
          min="0"
          [max]="maxAmount"
          [step]="unitStep"
          [ngModel]="amount()"
          (ngModelChange)="amount.set($event)"
        />
        <span matTextSuffix>{{ entry.unit === 'GRAM' ? 'g' : 'Portionen' }}</span>
      </mat-form-field>
      <mat-chip-listbox
        aria-label="Mahlzeit"
        [value]="meal()"
        (change)="$event.value && meal.set($event.value)"
      >
        @for (m of meals; track m.id) {
          <mat-chip-option [value]="m.id">{{ m.label }}</mat-chip-option>
        }
      </mat-chip-listbox>
      <hl-nutrient-table [perUnit]="entry.perUnit" [unit]="entry.unit" [amount]="amount() ?? 0" />
      @if (failed()) {
        <p class="error" role="alert">{{ failed() }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions>
      <button mat-button type="button" class="delete" (click)="remove()" [disabled]="busy()">
        Löschen
      </button>
      <span class="spacer"></span>
      <button mat-button type="button" mat-dialog-close>Abbrechen</button>
      <button mat-flat-button type="button" (click)="save()" [disabled]="!valid() || busy()">
        Speichern
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .content {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .amount {
      max-width: 220px;
    }
    .delete,
    .error {
      color: var(--mat-sys-error);
    }
    .spacer {
      flex: 1;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EntryDialog {
  private readonly api = inject(CaloriesApi);
  private readonly ref = inject(MatDialogRef<EntryDialog, boolean>);
  protected readonly entry = inject<Entry>(MAT_DIALOG_DATA);

  protected readonly meals = MEALS;
  protected readonly unitStep = this.entry.unit === 'GRAM' ? 1 : 0.25;
  protected readonly amount = signal<number | null>(this.entry.amount);
  protected readonly meal = signal<Meal>(this.entry.meal);
  // same limit as the backend (EntryChange)
  protected readonly maxAmount = 100000;
  protected readonly busy = signal(false);
  protected readonly failed = signal<string | null>(null);
  protected readonly valid = computed(() => {
    const a = this.amount() ?? 0;
    return a > 0 && a <= this.maxAmount;
  });

  protected save(): void {
    this.run(
      this.api.change(this.entry.id, this.amount()!, this.meal()),
      'Speichern fehlgeschlagen.',
    );
  }

  protected remove(): void {
    this.run(this.api.remove(this.entry.id), 'Löschen fehlgeschlagen.');
  }

  private run(request: Observable<unknown>, message: string): void {
    this.busy.set(true);
    this.failed.set(null);
    request.subscribe({
      next: () => this.ref.close(true),
      error: () => {
        this.busy.set(false);
        this.failed.set(message);
      },
    });
  }
}
