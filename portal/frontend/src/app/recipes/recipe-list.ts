import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { PortalApi } from '../core/portal-api';
import { KcalFilterDialog } from './kcal-filter-dialog';
import { Category, KcalFilter, RecipeApi, RecipeSummary, RecipeTag, photoUrl } from './recipe-api';
import { durationText, labelOf } from './recipe-format';
import { ShoppingApi } from './shopping-api';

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
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly portal = inject(PortalApi);
  protected readonly shopping = inject(ShoppingApi);

  // app-kalorien alone only reads recipes, the backend answers 403 on every change
  protected readonly canEdit = toSignal(
    this.portal.me().pipe(
      map((m) => m.editRecipes),
      catchError(() => of(false)),
    ),
    { initialValue: false },
  );
  protected readonly schema = toSignal(this.api.schema());
  protected readonly recipes = signal<RecipeSummary[] | null>(null);
  protected readonly failed = signal(false);

  protected readonly query = signal('');
  protected readonly category = signal<Category | null>(null);
  protected readonly tags = signal<RecipeTag[]>([]);
  protected readonly kcalFilters = signal<KcalFilter[]>([]);
  // index into kcalFilters, one at a time
  protected readonly kcal = signal<number | null>(null);

  protected readonly shown = computed(() => {
    const q = this.query().trim().toLowerCase();
    const category = this.category();
    const tags = this.tags();
    const kcal = this.kcal() === null ? null : this.kcalFilters()[this.kcal()!];
    return (this.recipes() ?? []).filter(
      (r) =>
        (!q || r.title.toLowerCase().includes(q)) &&
        (!category || r.category === category) &&
        tags.every((t) => r.tags.includes(t)) &&
        (!kcal || inRange(r.kcalPerServing, kcal)),
    );
  });

  protected readonly durationText = durationText;
  protected readonly photoUrl = photoUrl;

  constructor() {
    this.load();
    this.api.filters().subscribe((f) => this.kcalFilters.set(f.filters));
    this.portal.me().subscribe({
      next: (m) => {
        if (m.editRecipes) {
          // fills the badge on the shopping list button
          this.shopping.get().subscribe({ error: () => undefined });
        }
      },
      error: () => undefined,
    });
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

  protected onKcal(value: number | undefined): void {
    this.kcal.set(value ?? null);
  }

  protected rangeText(f: KcalFilter): string {
    if (f.kcalMin !== null && f.kcalMax !== null) {
      return `${f.kcalMin}–${f.kcalMax}`;
    }
    if (f.kcalMin !== null) {
      return `ab ${f.kcalMin}`;
    }
    return f.kcalMax !== null ? `bis ${f.kcalMax}` : '';
  }

  protected editFilters(): void {
    this.dialog
      .open(KcalFilterDialog, { data: this.kcalFilters(), width: '520px' })
      .afterClosed()
      .subscribe((filters?: KcalFilter[]) => {
        if (!filters) {
          return;
        }
        this.api.saveFilters(filters).subscribe({
          next: (f) => {
            this.kcal.set(null);
            this.kcalFilters.set(f.filters);
          },
          error: () => this.snack.open('Filter konnten nicht gespeichert werden', 'OK'),
        });
      });
  }

  protected reset(): void {
    this.query.set('');
    this.category.set(null);
    this.tags.set([]);
    this.kcal.set(null);
  }
}

// recipes without kcal never match a kcal filter
function inRange(kcal: number | null, f: KcalFilter): boolean {
  return (
    kcal !== null &&
    (f.kcalMin === null || kcal >= f.kcalMin) &&
    (f.kcalMax === null || kcal <= f.kcalMax)
  );
}
