import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';

import { CaloriesApi, DaySummary, Goals } from './calories-api';
import { addDays, grams, kcal, shortDate, today, weekday } from './format';

// seven days ending with ?tag (default today)
@Component({
  selector: 'hl-week-page',
  imports: [MatButtonModule, MatButtonToggleModule, MatIconModule, RouterLink],
  templateUrl: './week-page.html',
  styleUrl: './week-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WeekPage {
  private readonly api = inject(CaloriesApi);
  private readonly router = inject(Router);

  readonly tag = input<string | undefined>();

  protected readonly end = computed(() => {
    const t = this.tag();
    return t && /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : today();
  });
  protected readonly start = computed(() => addDays(this.end(), -6));
  protected readonly isCurrent = computed(() => this.end() >= today());
  protected readonly label = computed(
    () => `${shortDate(this.start())} – ${shortDate(this.end())}`,
  );
  protected readonly view = signal<'chart' | 'table'>('chart');

  protected readonly range = httpResource<DaySummary[]>(() => ({
    url: '/api/calories/days',
    params: { from: this.start(), to: this.end() },
  }));
  protected readonly goals = httpResource<Goals>(() => {
    this.api.revision();
    return '/api/calories/goals';
  });

  protected readonly days = computed(() => {
    const list = this.range.value();
    if (!list) {
      return null;
    }
    const goal = this.goals.value()?.kcal ?? null;
    const byDate = new Map(list.map((d) => [d.date, d]));
    const rows = Array.from({ length: 7 }, (_, i) => {
      const date = addDays(this.start(), i);
      const d = byDate.get(date);
      return {
        date,
        weekday: weekday(date),
        short: shortDate(date),
        entries: d?.entries ?? 0,
        kcal: d?.kcal ?? null,
        protein: d?.protein ?? null,
        today: date === today(),
      };
    });
    const max = Math.max(goal ?? 0, ...rows.map((r) => r.kcal ?? 0)) * 1.1 || 1;
    return {
      goal,
      goalPos: goal == null ? null : (goal / max) * 100,
      rows: rows.map((r) => ({ ...r, height: r.kcal ? Math.max(2, (r.kcal / max) * 100) : 0 })),
    };
  });

  protected readonly stats = computed(() => {
    const rows = this.days()?.rows.filter((r) => r.entries > 0) ?? [];
    const avg = (f: (r: (typeof rows)[number]) => number | null) =>
      rows.length ? rows.reduce((s, r) => s + (f(r) ?? 0), 0) / rows.length : null;
    return { kcal: avg((r) => r.kcal), protein: avg((r) => r.protein), logged: rows.length };
  });

  protected readonly kcal = kcal;
  protected readonly grams = grams;

  protected go(weeks: number): void {
    const end = addDays(this.end(), weeks * 7);
    void this.router.navigate([], {
      queryParams: { tag: end >= today() ? null : end },
      replaceUrl: true,
    });
  }

  protected dayParams(date: string): { tag: string | null } {
    return { tag: date === today() ? null : date };
  }
}
