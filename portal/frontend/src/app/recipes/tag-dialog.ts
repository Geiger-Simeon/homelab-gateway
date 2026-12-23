import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

export interface TagCount {
  name: string;
  count: number;
}

export type TagChange = { rename: string; to: string } | { remove: string };

/**
 * Renames or removes the tags in use. New tags are added in the recipe form, a tag nobody uses doesn't
 * exist. Closes with the changes or undefined on cancel.
 */
@Component({
  selector: 'hl-tag-dialog',
  imports: [
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  template: `
    <h2 mat-dialog-title>Tags</h2>
    <mat-dialog-content>
      <p class="hint">
        Umbenennen gilt für alle Rezepte, ein Name, den es schon gibt, führt beide zusammen. Neue
        Tags vergibst du beim Bearbeiten eines Rezepts.
      </p>
      @for (t of rows(); track t.name) {
        <div class="row" [class.removed]="t.removed">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ t.count }} {{ t.count === 1 ? 'Rezept' : 'Rezepte' }}</mat-label>
            <input matInput [(ngModel)]="t.to" maxlength="30" [disabled]="t.removed" />
          </mat-form-field>
          <button
            mat-icon-button
            type="button"
            [attr.aria-label]="t.removed ? 'Tag behalten' : 'Tag von allen Rezepten entfernen'"
            (click)="t.removed = !t.removed"
          >
            <mat-icon [svgIcon]="t.removed ? 'back' : 'delete'" />
          </button>
        </div>
      } @empty {
        <p class="hint">Noch kein Rezept hat Tags.</p>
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
      grid-template-columns: 1fr auto;
      gap: 8px;
      align-items: center;
      margin-bottom: 8px;
    }
    .removed {
      opacity: 0.5;
      text-decoration: line-through;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TagDialog {
  private readonly ref = inject(MatDialogRef<TagDialog, TagChange[]>);
  protected readonly rows = signal(
    inject<TagCount[]>(MAT_DIALOG_DATA).map((t) => ({ ...t, to: t.name, removed: false })),
  );

  protected save(): void {
    const changes: TagChange[] = [];
    for (const t of this.rows()) {
      const to = t.to.trim();
      if (t.removed) {
        changes.push({ remove: t.name });
      } else if (to && to !== t.name) {
        changes.push({ rename: t.name, to });
      }
    }
    this.ref.close(changes);
  }
}
