import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { catchError, concat, firstValueFrom, last, map, of, toArray } from 'rxjs';

import { PortalApi } from '../core/portal-api';
import { ImportDialog } from './import-dialog';
import { KcalFilterDialog } from './kcal-filter-dialog';
import { KcalFilter, RecipeApi, RecipeInput, RecipeSummary, photoUrl } from './recipe-api';
import { durationText } from './recipe-format';
import { parseFiles, parseRecipe } from './recipe-import';
import { unzipRecipes } from './recipe-zip';
import { ShoppingApi } from './shopping-api';
import { TagChange, TagCount, TagDialog } from './tag-dialog';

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
    MatMenuModule,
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
  private readonly router = inject(Router);
  protected readonly shopping = inject(ShoppingApi);

  // app-kalorien alone only reads recipes, the backend answers 403 on every change
  protected readonly canEdit = toSignal(
    this.portal.me().pipe(
      map((m) => m.editRecipes),
      catchError(() => of(false)),
    ),
    { initialValue: false },
  );
  protected readonly recipes = signal<RecipeSummary[] | null>(null);
  protected readonly failed = signal(false);

  protected readonly query = signal('');
  protected readonly tags = signal<string[]>([]);
  protected readonly kcalFilters = signal<KcalFilter[]>([]);
  // index into kcalFilters, one at a time
  protected readonly kcal = signal<number | null>(null);

  protected readonly shown = computed(() => {
    const q = this.query().trim().toLowerCase();
    const tags = this.tags();
    const kcal = this.kcal() === null ? null : this.kcalFilters()[this.kcal()!];
    return (this.recipes() ?? []).filter(
      (r) =>
        (!q || r.title.toLowerCase().includes(q)) &&
        tags.every((t) => r.tags.includes(t)) &&
        (!kcal || inRange(r.kcalPerServing, kcal)),
    );
  });

  /** Only tags that a recipe uses, with how many use them. */
  protected readonly usedTags = computed<TagCount[]>(() => {
    const counts = new Map<string, number>();
    for (const r of this.recipes() ?? []) {
      r.tags.forEach((t) => counts.set(t, (counts.get(t) ?? 0) + 1));
    }
    return [...counts]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, 'de'));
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

  protected onQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected onTags(value: string[] | undefined): void {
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

  /**
   * One recipe opens the form with it, several are listed in a dialog and stored from there. A ZIP
   * counts as the recipes in it.
   */
  protected async importFiles(input: HTMLInputElement): Promise<void> {
    const files = [...(input.files ?? [])];
    input.value = '';
    if (!files.length) {
      return;
    }
    try {
      const { units } = await firstValueFrom(this.api.schema());
      const texts = (await Promise.all(files.map(readFile))).flat();
      if (texts.length === 1) {
        const draft = parseRecipe(texts[0].text, units);
        await this.router.navigate(['/rezepte/neu'], { state: { draft } });
        return;
      }
      // the list on the page can be old or missing
      const titles = (await firstValueFrom(this.api.list())).map((r) => r.title);
      this.dialog
        .open(ImportDialog, { data: parseFiles(texts, units, titles), width: '520px' })
        .afterClosed()
        .subscribe((recipes?: RecipeInput[]) => {
          if (recipes?.length) {
            this.saveAll(recipes);
          }
        });
    } catch (e) {
      this.snack.open(e instanceof Error ? e.message : 'Datei konnte nicht gelesen werden', 'OK');
    }
  }

  // one after the other, two recipes can bring the same new tag in different spelling
  private saveAll(recipes: RecipeInput[]): void {
    this.snack.open('Rezepte werden gespeichert …');
    concat(
      ...recipes.map((r) =>
        this.api.create(r).pipe(
          map(() => null),
          catchError(() => of(r.title)),
        ),
      ),
    )
      .pipe(toArray())
      .subscribe((results) => {
        const failed = results.filter((t) => t !== null);
        const saved = `${recipes.length - failed.length} von ${recipes.length} Rezepten gespeichert`;
        if (failed.length) {
          // the form marks the fields the backend refused
          this.snack.open(`${saved}. Bitte einzeln importieren: ${failed.join(', ')}`, 'OK');
        } else {
          this.snack.open(saved, 'OK', { duration: 4000 });
        }
        this.load();
      });
  }

  protected editTags(): void {
    this.dialog
      .open(TagDialog, { data: this.usedTags(), width: '480px' })
      .afterClosed()
      .subscribe((changes?: TagChange[]) => {
        if (!changes?.length) {
          return;
        }
        // one after the other, a rename can merge into a tag that is renamed in the same dialog
        concat(
          ...changes.map((c) =>
            'remove' in c ? this.api.deleteTag(c.remove) : this.api.renameTag(c.rename, c.to),
          ),
        )
          .pipe(last(undefined, undefined))
          .subscribe({
            complete: () => {
              this.tags.set([]);
              this.load();
            },
            error: () => {
              this.snack.open('Tags konnten nicht gespeichert werden', 'OK');
              this.load();
            },
          });
      });
  }

  protected reset(): void {
    this.query.set('');
    this.tags.set([]);
    this.kcal.set(null);
  }
}

async function readFile(file: File): Promise<{ name: string; text: string }[]> {
  return /\.zip$/i.test(file.name)
    ? unzipRecipes(new Uint8Array(await file.arrayBuffer()))
    : [{ name: file.name, text: await file.text() }];
}

// recipes without kcal never match a kcal filter
function inRange(kcal: number | null, f: KcalFilter): boolean {
  return (
    kcal !== null &&
    (f.kcalMin === null || kcal >= f.kcalMin) &&
    (f.kcalMax === null || kcal <= f.kcalMax)
  );
}
