import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { filter } from 'rxjs';

import { AddDialog, AddDialogData } from './add-dialog';
import { CaloriesApi, Day, Entry, MEALS, Meal } from './calories-api';
import { EntryDialog } from './entry-dialog';
import { addDays, amount, dayLabel, grams, kcal, today } from './format';
import { TemplateDialog } from './template-dialog';

const MACROS = [
  { key: 'protein', label: 'Eiweiß' },
  { key: 'fat', label: 'Fett' },
  { key: 'carbs', label: 'Kohlenhydrate' },
] as const;

@Component({
  selector: 'hl-day-page',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatProgressBarModule],
  templateUrl: './day-page.html',
  styleUrl: './day-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DayPage {
  private readonly api = inject(CaloriesApi);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);

  // ?tag=2026-12-10, bound by the router
  readonly tag = input<string | undefined>();

  protected readonly date = computed(() => {
    const t = this.tag();
    return t && /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : today();
  });
  protected readonly isToday = computed(() => this.date() === today());
  protected readonly label = computed(() => dayLabel(this.date()));

  protected readonly day = httpResource<Day>(() => {
    this.api.revision();
    return `/api/calories/days/${this.date()}`;
  });

  protected readonly meals = computed(() => {
    const entries = this.day.value()?.entries ?? [];
    return MEALS.map((m) => {
      const list = entries.filter((e) => e.meal === m.id);
      return { ...m, entries: list, kcal: list.reduce((s, e) => s + (e.total.kcal ?? 0), 0) };
    });
  });

  protected readonly summary = computed(() => {
    const d = this.day.value();
    if (!d) {
      return null;
    }
    const goal = d.goals.kcal;
    const eaten = d.total.kcal ?? 0;
    return {
      eaten,
      goal,
      rest: goal == null ? null : goal - eaten,
      percent: goal ? Math.min(100, (eaten / goal) * 100) : null,
      macros: MACROS.map((m) => {
        const value = d.total[m.key] ?? 0;
        const target = d.goals[m.key];
        return {
          ...m,
          value,
          target,
          percent: target ? Math.min(100, (value / target) * 100) : null,
        };
      }),
      withoutKcal: d.withoutKcal,
    };
  });

  protected readonly kcal = kcal;
  protected readonly grams = grams;
  protected readonly amount = amount;

  protected go(days: number): void {
    this.show(addDays(this.date(), days));
  }

  protected goToday(): void {
    this.show(today());
  }

  private show(date: string): void {
    void this.router.navigate([], {
      queryParams: { tag: date === today() ? null : date },
      replaceUrl: true,
    });
  }

  protected add(meal?: Meal): void {
    const data: AddDialogData = { date: this.date(), meal: meal ?? defaultMeal() };
    this.dialog
      .open(AddDialog, {
        data,
        width: '600px',
        maxWidth: '100vw',
        panelClass: 'hl-sheet',
        autoFocus: false,
      })
      .afterClosed()
      .pipe(filter(Boolean))
      .subscribe(() => this.day.reload());
  }

  protected edit(entry: Entry): void {
    this.dialog
      .open(EntryDialog, { data: entry, width: '480px', maxWidth: '100vw', autoFocus: false })
      .afterClosed()
      .pipe(filter(Boolean))
      .subscribe(() => this.day.reload());
  }

  protected saveAsTemplate(meal: Meal, label: string): void {
    this.dialog
      .open(TemplateDialog, { data: { name: label }, width: '400px', maxWidth: '100vw' })
      .afterClosed()
      .pipe(filter((name): name is string => !!name))
      .subscribe((name) =>
        this.api.saveTemplate(name, this.date(), meal).subscribe({
          next: () => this.snack.open('Vorlage gespeichert', undefined, { duration: 2500 }),
          error: () => this.snack.open('Speichern fehlgeschlagen', undefined, { duration: 4000 }),
        }),
      );
  }
}

function defaultMeal(): Meal {
  const h = new Date().getHours();
  if (h < 11) {
    return 'BREAKFAST';
  }
  if (h < 15) {
    return 'LUNCH';
  }
  if (h >= 17 && h < 22) {
    return 'DINNER';
  }
  return 'SNACK';
}
