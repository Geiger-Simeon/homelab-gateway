import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  numberAttribute,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { PortalApi } from '../core/portal-api';
import { AddToShopping, AddToShoppingData } from './add-to-shopping';
import { ConfirmDelete } from './confirm-delete';
import { RecipePhoto } from './recipe-photo';
import { Recipe, RecipeApi } from './recipe-api';
import { amountText, durationText, scaleLine, stepParts } from './recipe-format';
import { ShoppingApi, ShoppingLine } from './shopping-api';

const MAX_SERVINGS = 100;

@Component({
  selector: 'hl-recipe-detail',
  imports: [RouterLink, MatButtonModule, MatIconModule, MatProgressBarModule, RecipePhoto],
  templateUrl: './recipe-detail.html',
  styleUrl: './recipe-detail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecipeDetail {
  private readonly api = inject(RecipeApi);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly router = inject(Router);
  private readonly shopping = inject(ShoppingApi);

  // route parameter :id
  readonly id = input.required({ transform: numberAttribute });

  // app-kalorien alone only reads recipes, the backend answers 403 on every change
  protected readonly canEdit = toSignal(
    inject(PortalApi)
      .me()
      .pipe(
        map((m) => m.editRecipes),
        catchError(() => of(false)),
      ),
    { initialValue: false },
  );
  protected readonly schema = toSignal(this.api.schema());
  protected readonly recipe = signal<Recipe | null>(null);
  protected readonly missing = signal(false);
  protected readonly failed = signal(false);
  protected readonly servings = signal(1);

  protected readonly info = computed(() => {
    const r = this.recipe();
    if (!r) {
      return '';
    }
    const duration = durationText(r.durationMinutes);
    return duration ? `Dauer ${duration}` : '';
  });

  // amounts in braces follow the servings stepper like the ingredient list
  protected readonly steps = computed(() => {
    const r = this.recipe();
    const units = this.schema()?.units ?? [];
    return r ? r.steps.map((s) => stepParts(s, this.servings() / r.servings, units)) : [];
  });

  protected readonly nutrition = computed(() => {
    const r = this.recipe();
    if (!r) {
      return [];
    }
    return [
      { label: 'kcal pro Portion', value: r.kcalPerServing, unit: '' },
      { label: 'Eiweiß pro Portion', value: r.proteinPerServing, unit: ' g' },
      { label: 'Fett pro Portion', value: r.fatPerServing, unit: ' g' },
      { label: 'Kohlenhydrate pro Portion', value: r.carbsPerServing, unit: ' g' },
    ].filter((n) => n.value !== null);
  });

  protected readonly groups = computed(() => {
    const r = this.recipe();
    const units = this.schema()?.units ?? [];
    if (!r) {
      return [];
    }
    const factor = this.servings() / r.servings;
    return r.ingredientGroups.map((g) => ({
      name: g.name,
      lines: g.ingredients.map((line) => {
        const scaled = scaleLine(line, factor);
        return {
          amount: amountText(scaled.amount, scaled.amountMax, line.unit, units),
          name: line.name,
          note: line.note,
          fixed: !line.scalable && line.amount !== null && factor !== 1,
        };
      }),
    }));
  });

  constructor() {
    effect(() => this.load(this.id()));
  }

  private load(id: number): void {
    this.recipe.set(null);
    this.missing.set(false);
    this.failed.set(false);
    this.api.get(id).subscribe({
      next: (r) => {
        this.recipe.set(r);
        this.servings.set(r.servings);
      },
      error: (e: unknown) =>
        e instanceof HttpErrorResponse && e.status === 404
          ? this.missing.set(true)
          : this.failed.set(true),
    });
  }

  protected retry(): void {
    this.load(this.id());
  }

  protected changeServings(delta: number): void {
    this.servings.update((s) => Math.min(MAX_SERVINGS, Math.max(1, s + delta)));
  }

  protected addToShopping(): void {
    const r = this.recipe();
    if (!r) {
      return;
    }
    const units = this.schema()?.units ?? [];
    const factor = this.servings() / r.servings;
    const data: AddToShoppingData = {
      title: r.title,
      servings: this.servings(),
      units,
      choices: r.ingredientGroups
        .flatMap((g) => g.ingredients)
        .map((line) => {
          const scaled = scaleLine(line, factor);
          return {
            line: {
              name: line.name,
              unit: line.unit,
              amount: scaled.amount,
              amountMax: scaled.amountMax,
              shopCategory: line.shopCategory,
            },
            amountText: amountText(scaled.amount, scaled.amountMax, line.unit, units),
            pantry: line.pantry,
          };
        }),
    };
    this.dialog
      .open(AddToShopping, { data, width: '520px' })
      .afterClosed()
      .subscribe((lines?: ShoppingLine[]) => {
        if (!lines?.length) {
          return;
        }
        this.shopping.add(r.title, this.servings(), lines).subscribe({
          next: () =>
            this.snack
              .open(`${lines.length} Zutaten hinzugefügt`, 'Ansehen', { duration: 4000 })
              .onAction()
              .subscribe(() => this.router.navigate(['/rezepte/einkaufsliste'])),
          error: () => this.snack.open('Hinzufügen fehlgeschlagen', 'OK'),
        });
      });
  }

  protected remove(): void {
    const r = this.recipe();
    if (!r) {
      return;
    }
    this.dialog
      .open(ConfirmDelete, { data: r.title })
      .afterClosed()
      .subscribe((yes) => {
        if (!yes) {
          return;
        }
        this.api.delete(r.id).subscribe({
          next: () => {
            this.snack.open('Rezept gelöscht', undefined, { duration: 3000 });
            this.router.navigate(['/rezepte']);
          },
          error: () => this.snack.open('Löschen fehlgeschlagen', 'OK'),
        });
      });
  }
}
