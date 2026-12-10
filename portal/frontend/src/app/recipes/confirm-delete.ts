import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';

@Component({
  selector: 'hl-confirm-delete',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>Rezept löschen?</h2>
    <mat-dialog-content>„{{ title }}“ wird endgültig gelöscht.</mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [mat-dialog-close]="false">Abbrechen</button>
      <button mat-flat-button type="button" class="danger" [mat-dialog-close]="true">
        Löschen
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .danger {
      --mat-button-filled-container-color: var(--mat-sys-error);
      --mat-button-filled-label-text-color: var(--mat-sys-on-error);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDelete {
  protected readonly title = inject<string>(MAT_DIALOG_DATA);
}
