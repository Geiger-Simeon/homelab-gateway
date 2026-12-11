import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

import { CaloriesApi, FoodInput, NUTRIENTS, Nutrients, Pick } from './calories-api';

export interface FoodDialogData {
  food?: Pick;
  barcode?: string;
}

// own food with values per 100 g; closes with the saved food or 'deleted'
@Component({
  selector: 'hl-food-dialog',
  imports: [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule],
  template: `
    <h2 mat-dialog-title>{{ data.food ? 'Lebensmittel bearbeiten' : 'Neues Lebensmittel' }}</h2>
    <mat-dialog-content>
      <div class="grid">
        <mat-form-field class="wide">
          <mat-label>Name</mat-label>
          <input
            matInput
            maxlength="120"
            required
            [ngModel]="name()"
            (ngModelChange)="name.set($event)"
          />
        </mat-form-field>
        <mat-form-field class="wide">
          <mat-label>Barcode</mat-label>
          <input
            matInput
            inputmode="numeric"
            maxlength="14"
            [ngModel]="barcode()"
            (ngModelChange)="barcode.set($event)"
          />
          @if (badBarcode()) {
            <mat-error>8 bis 14 Ziffern</mat-error>
          }
        </mat-form-field>
        @for (n of fields; track n.key) {
          <mat-form-field [class.sub]="n.label.startsWith('davon')">
            <mat-label>{{ n.label }}</mat-label>
            <input
              matInput
              type="number"
              inputmode="decimal"
              min="0"
              [required]="n.key === 'kcal'"
              [ngModel]="values()[n.key]"
              (ngModelChange)="set(n.key, $event)"
            />
            <span matTextSuffix>{{ n.unit }}</span>
          </mat-form-field>
        }
      </div>
      <p class="hint">Werte je 100 g</p>
      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions>
      @if (data.food) {
        <button mat-button type="button" class="delete" (click)="remove()" [disabled]="busy()">
          Löschen
        </button>
      }
      <span class="spacer"></span>
      <button mat-button type="button" mat-dialog-close>Abbrechen</button>
      <button mat-flat-button type="button" (click)="save()" [disabled]="!valid() || busy()">
        Speichern
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0 12px;
    }
    .wide {
      grid-column: 1 / -1;
    }
    .hint {
      margin: 0;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .error {
      color: var(--mat-sys-error);
    }
    .delete {
      color: var(--mat-sys-error);
    }
    .spacer {
      flex: 1;
    }
    @media (max-width: 420px) {
      .grid {
        grid-template-columns: 1fr;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FoodDialog {
  private readonly api = inject(CaloriesApi);
  private readonly ref = inject(MatDialogRef<FoodDialog, Pick | 'deleted'>);
  protected readonly data = inject<FoodDialogData>(MAT_DIALOG_DATA);

  protected readonly fields = NUTRIENTS;
  protected readonly name = signal(this.data.food?.name ?? '');
  protected readonly barcode = signal(this.data.food?.barcode ?? this.data.barcode ?? '');
  protected readonly values = signal<Nutrients>(
    this.data.food?.nutrients ?? {
      kcal: null,
      protein: null,
      fat: null,
      carbs: null,
      sugar: null,
      fiber: null,
      salt: null,
      saturatedFat: null,
    },
  );
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly badBarcode = computed(() => {
    const b = this.barcode().trim();
    return b !== '' && !/^\d{8,14}$/.test(b);
  });
  protected readonly valid = computed(() => {
    const k = this.values().kcal;
    return this.name().trim() !== '' && k != null && k >= 0 && !this.badBarcode();
  });

  protected set(key: keyof Nutrients, value: number | string | null): void {
    const v = value === '' || value == null ? null : Number(value);
    this.values.update((n) => ({ ...n, [key]: v != null && Number.isFinite(v) ? v : null }));
  }

  protected save(): void {
    if (!this.valid()) {
      return;
    }
    const food: FoodInput = {
      ...this.values(),
      name: this.name().trim(),
      barcode: this.barcode().trim() || null,
    };
    this.busy.set(true);
    this.api.saveFood(food, this.data.food?.ref).subscribe({
      next: (saved) => this.ref.close(saved),
      error: (e: HttpErrorResponse) => {
        this.busy.set(false);
        this.error.set(
          e.status === 409 ? 'Barcode ist schon vergeben.' : 'Speichern fehlgeschlagen.',
        );
      },
    });
  }

  protected remove(): void {
    const id = this.data.food?.ref;
    if (!id) {
      return;
    }
    this.busy.set(true);
    this.api.deleteFood(id).subscribe({
      next: () => this.ref.close('deleted'),
      error: () => {
        this.busy.set(false);
        this.error.set('Löschen fehlgeschlagen.');
      },
    });
  }
}
