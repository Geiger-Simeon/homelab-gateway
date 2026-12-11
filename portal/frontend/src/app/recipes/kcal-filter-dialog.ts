import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

import { KcalFilter } from './recipe-api';

/** Edits the named kcal ranges, closes with the new list or undefined on cancel. */
@Component({
  selector: 'hl-kcal-filter-dialog',
  imports: [
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  template: `
    <h2 mat-dialog-title>Kalorienfilter</h2>
    <mat-dialog-content>
      <p class="hint">kcal pro Portion, Grenzen inklusive. Leeres Feld heißt keine Grenze.</p>
      @for (f of rows(); track $index; let i = $index) {
        <div class="row">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Name</mat-label>
            <input matInput [(ngModel)]="f.name" maxlength="30" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>von</mat-label>
            <input matInput type="number" min="0" [(ngModel)]="f.kcalMin" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>bis</mat-label>
            <input matInput type="number" min="0" [(ngModel)]="f.kcalMax" />
          </mat-form-field>
          <button mat-icon-button type="button" aria-label="Filter entfernen" (click)="remove(i)">
            <mat-icon svgIcon="remove" />
          </button>
        </div>
      }
      <button mat-button type="button" (click)="add()"><mat-icon svgIcon="add" /> Filter</button>
      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Abbrechen</button>
      <button mat-flat-button type="button" (click)="save()">Speichern</button>
    </mat-dialog-actions>
  `,
  styles: `
    .hint {
      margin: 0 0 12px;
      color: var(--mat-sys-on-surface-variant);
    }
    .row {
      display: grid;
      grid-template-columns: 1fr 6rem 6rem auto;
      gap: 8px;
      align-items: center;
      margin-bottom: 8px;
    }
    .error {
      color: var(--mat-sys-error);
      margin: 8px 0 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KcalFilterDialog {
  private readonly ref = inject(MatDialogRef<KcalFilterDialog, KcalFilter[]>);
  protected readonly rows = signal(inject<KcalFilter[]>(MAT_DIALOG_DATA).map((f) => ({ ...f })));
  protected readonly error = signal('');

  protected add(): void {
    this.rows.update((r) => [...r, { name: '', kcalMin: null, kcalMax: null }]);
  }

  protected remove(index: number): void {
    this.rows.update((r) => r.filter((_, i) => i !== index));
  }

  protected save(): void {
    // number inputs give '' when cleared
    const num = (v: unknown) =>
      v === '' || v === null || v === undefined ? null : Math.max(0, Math.round(Number(v)));
    const out: KcalFilter[] = [];
    for (const f of this.rows()) {
      const name = f.name.trim();
      if (!name) {
        continue;
      }
      const kcalMin = num(f.kcalMin);
      const kcalMax = num(f.kcalMax);
      if (kcalMin !== null && kcalMax !== null && kcalMin > kcalMax) {
        this.error.set(`„${name}“: von ist größer als bis`);
        return;
      }
      out.push({ name, kcalMin, kcalMax });
    }
    this.ref.close(out);
  }
}
