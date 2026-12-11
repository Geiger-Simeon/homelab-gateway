import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';

import { CaloriesApi, Goals } from './calories-api';

const FIELDS: { key: keyof Goals; label: string; unit: string; max: number }[] = [
  { key: 'kcal', label: 'Energie', unit: 'kcal', max: 20000 },
  { key: 'protein', label: 'Eiweiß', unit: 'g', max: 2000 },
  { key: 'fat', label: 'Fett', unit: 'g', max: 2000 },
  { key: 'carbs', label: 'Kohlenhydrate', unit: 'g', max: 2000 },
];

// daily goals, an empty field means no goal; closes with true after saving
// limits as in the backend (GoalsInput)
@Component({
  selector: 'hl-goals-dialog',
  imports: [
    FormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
  ],
  template: `
    <h2 mat-dialog-title>Tagesziele</h2>
    <mat-dialog-content>
      @if (goals(); as g) {
        @for (f of fields; track f.key) {
          <mat-form-field class="full">
            <mat-label>{{ f.label }}</mat-label>
            <input
              matInput
              type="number"
              inputmode="numeric"
              min="0"
              [max]="f.max"
              [ngModel]="g[f.key]"
              (ngModelChange)="set(f.key, $event)"
            />
            <span matTextSuffix>{{ f.unit }}</span>
          </mat-form-field>
        }
        @if (failed()) {
          <p class="error" role="alert">Speichern fehlgeschlagen.</p>
        }
      } @else if (loadFailed()) {
        <p class="error" role="alert">Die Ziele konnten nicht geladen werden.</p>
      } @else {
        <mat-progress-bar mode="indeterminate" aria-label="Lädt" />
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Abbrechen</button>
      <button mat-flat-button type="button" (click)="save()" [disabled]="!valid() || busy()">
        Speichern
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .full {
      width: 100%;
    }
    .error {
      color: var(--mat-sys-error);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoalsDialog {
  private readonly api = inject(CaloriesApi);
  private readonly ref = inject(MatDialogRef<GoalsDialog, boolean>);

  protected readonly fields = FIELDS;
  protected readonly goals = signal<Goals | null>(null);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly loadFailed = signal(false);

  protected readonly valid = computed(() => {
    const g = this.goals();
    return !!g && FIELDS.every((f) => g[f.key] == null || (g[f.key]! >= 0 && g[f.key]! <= f.max));
  });

  constructor() {
    this.api.goals().subscribe({
      next: (g) => this.goals.set(g),
      // no empty form: saving it would clear the goals that could not be loaded
      error: () => this.loadFailed.set(true),
    });
  }

  protected set(key: keyof Goals, value: number | string | null): void {
    const v = value === '' || value == null ? null : Math.round(Number(value));
    this.goals.update((g) => g && { ...g, [key]: v != null && Number.isFinite(v) ? v : null });
  }

  protected save(): void {
    const g = this.goals();
    if (!g || !this.valid()) {
      return;
    }
    this.busy.set(true);
    this.api.saveGoals(g).subscribe({
      next: () => this.ref.close(true),
      error: () => {
        this.busy.set(false);
        this.failed.set(true);
      },
    });
  }
}
