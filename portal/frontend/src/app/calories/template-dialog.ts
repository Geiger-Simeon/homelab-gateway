import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

// asks for the name of a new saved meal, closes with the name
@Component({
  selector: 'hl-template-dialog',
  imports: [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule],
  template: `
    <h2 mat-dialog-title>Als Vorlage speichern</h2>
    <mat-dialog-content>
      <mat-form-field class="full">
        <mat-label>Name</mat-label>
        <input
          matInput
          maxlength="60"
          [ngModel]="name()"
          (ngModelChange)="name.set($event)"
          cdkFocusInitial
          (keydown.enter)="name().trim() && close()"
        />
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Abbrechen</button>
      <button mat-flat-button type="button" [disabled]="!name().trim()" (click)="close()">
        Speichern
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .full {
      width: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateDialog {
  private readonly data = inject<{ name: string }>(MAT_DIALOG_DATA);
  protected readonly name = signal(this.data.name);
  private readonly ref = inject(MatDialogRef<TemplateDialog, string>);

  protected close(): void {
    this.ref.close(this.name().trim());
  }
}
