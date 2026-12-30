import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { RecipeInput } from './recipe-api';
import { ImportFile } from './recipe-import';

/** Lists what was read from several files; titles that already exist start unticked. Closes with the picked recipes. */
@Component({
  selector: 'hl-import-dialog',
  imports: [MatDialogModule, MatButtonModule, MatCheckboxModule],
  template: `
    <h2 mat-dialog-title>Rezepte importieren</h2>
    <mat-dialog-content>
      <ul>
        @for (f of files; track $index; let i = $index) {
          <li>
            @if (f.recipe; as r) {
              <mat-checkbox [checked]="picked()[i]" (change)="toggle(i, $event.checked)">
                {{ r.title }}
                <span class="info">{{ info(r) }}</span>
                @if (f.duplicate) {
                  <span class="info">Titel schon vorhanden, wird sonst doppelt angelegt</span>
                }
              </mat-checkbox>
            } @else {
              <p class="error">{{ f.fileName }}: {{ f.error }}</p>
            }
          </li>
        }
      </ul>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Abbrechen</button>
      <button mat-flat-button type="button" [disabled]="count() === 0" (click)="ok()">
        Speichern ({{ count() }})
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    li {
      padding: 4px 0;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
    }
    .info {
      display: block;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .error {
      margin: 8px 12px;
      color: var(--mat-sys-error);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportDialog {
  protected readonly files = inject<ImportFile[]>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ImportDialog, RecipeInput[]>);

  protected readonly picked = signal(this.files.map((f) => !!f.recipe && !f.duplicate));
  protected readonly count = computed(() => this.picked().filter(Boolean).length);

  protected info(r: RecipeInput): string {
    const ingredients = r.ingredientGroups.reduce((n, g) => n + g.ingredients.length, 0);
    return [
      `${ingredients} ${ingredients === 1 ? 'Zutat' : 'Zutaten'}`,
      `${r.steps.length} ${r.steps.length === 1 ? 'Schritt' : 'Schritte'}`,
      ...r.tags,
    ].join(' · ');
  }

  protected toggle(index: number, checked: boolean): void {
    this.picked.update((p) => p.map((v, i) => (i === index ? checked : v)));
  }

  protected ok(): void {
    this.ref.close(this.files.flatMap((f, i) => (f.recipe && this.picked()[i] ? [f.recipe] : [])));
  }
}
