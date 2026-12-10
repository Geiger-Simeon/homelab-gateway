import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';

import { Category, RecipeApi, RecipeSummary, RecipeTag } from './recipe-api';
import { durationText, labelOf } from './recipe-format';

@Component({
  selector: 'hl-recipe-list',
  imports: [
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatChipsModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
  ],
  templateUrl: './recipe-list.html',
  styleUrl: './recipe-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecipeList {
  private readonly api = inject(RecipeApi);

  protected readonly schema = toSignal(this.api.schema());
  protected readonly recipes = signal<RecipeSummary[] | null>(null);
  protected readonly failed = signal(false);

  protected readonly query = signal('');
  protected readonly category = signal<Category | null>(null);
  protected readonly tags = signal<RecipeTag[]>([]);

  protected readonly shown = computed(() => {
    const q = this.query().trim().toLowerCase();
    const category = this.category();
    const tags = this.tags();
    return (this.recipes() ?? []).filter(
      (r) =>
        (!q || r.title.toLowerCase().includes(q)) &&
        (!category || r.category === category) &&
        tags.every((t) => r.tags.includes(t)),
    );
  });

  protected readonly durationText = durationText;

  constructor() {
    this.load();
  }

  protected load(): void {
    this.failed.set(false);
    this.api.list().subscribe({
      next: (r) => this.recipes.set(r),
      error: () => this.failed.set(true),
    });
  }

  protected label(id: string): string {
    const s = this.schema();
    return labelOf([...(s?.categories ?? []), ...(s?.tags ?? [])], id);
  }

  protected onQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected onCategory(value: Category | undefined): void {
    this.category.set(value ?? null);
  }

  protected onTags(value: RecipeTag[] | undefined): void {
    this.tags.set(value ?? []);
  }

  protected reset(): void {
    this.query.set('');
    this.category.set(null);
    this.tags.set([]);
  }
}
