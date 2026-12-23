import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';

import { RecipeApi, RecipeSummary, photoUrl, toJpeg } from './recipe-api';

/** Photo on top of the recipe with upload, replace and remove; emits the new photo version (null = removed). */
@Component({
  selector: 'hl-recipe-photo',
  imports: [MatIconModule],
  template: `
    <div class="hero" [class.empty-photo]="!src()">
      @if (src(); as url) {
        <img [src]="url" [alt]="'Foto: ' + recipe().title" />
      }
      @if (editable()) {
        <div class="photo-actions">
          <label class="photo-button" [class.busy]="uploading()">
            <mat-icon svgIcon="image" />
            {{ uploading() ? 'Lädt hoch …' : src() ? 'Foto ändern' : 'Foto hinzufügen' }}
            <input
              type="file"
              accept="image/*"
              (change)="upload($event)"
              [disabled]="uploading()"
            />
          </label>
          @if (src()) {
            <button type="button" class="photo-button" (click)="remove()">Entfernen</button>
          }
        </div>
      }
    </div>
  `,
  styleUrl: './recipe-photo.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecipePhoto {
  private readonly api = inject(RecipeApi);
  private readonly snack = inject(MatSnackBar);

  readonly recipe = input.required<RecipeSummary>();
  // upload and remove only for app-rezepte
  readonly editable = input(false);
  readonly changed = output<number | null>();

  protected readonly uploading = signal(false);
  protected readonly src = computed(() => photoUrl(this.recipe()));

  protected async upload(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    this.uploading.set(true);
    let jpeg: Blob;
    try {
      jpeg = await toJpeg(file);
    } catch {
      this.uploading.set(false);
      this.snack.open('Die Datei konnte nicht als Bild gelesen werden', 'OK');
      return;
    }
    this.api.uploadPhoto(this.recipe().id, jpeg).subscribe({
      next: (v) => {
        this.uploading.set(false);
        this.changed.emit(v.photoVersion);
      },
      error: () => {
        this.uploading.set(false);
        this.snack.open('Foto konnte nicht gespeichert werden', 'OK');
      },
    });
  }

  protected remove(): void {
    this.api.deletePhoto(this.recipe().id).subscribe({
      next: () => this.changed.emit(null),
      error: () => this.snack.open('Foto konnte nicht entfernt werden', 'OK'),
    });
  }
}
