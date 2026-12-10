import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';

import { RecipeApi } from './recipe-api';
import { amountText } from './recipe-format';
import { ShoppingApi, ShoppingItem, ShoppingView } from './shopping-api';

// buying half a can doesn't work, these are rounded up on the list
const WHOLE_UNITS = new Set(['STUECK', 'DOSE', 'PACKUNG', 'BUND']);

@Component({
  selector: 'hl-shopping-list',
  imports: [RouterLink, MatButtonModule, MatCheckboxModule, MatIconModule, MatProgressBarModule],
  templateUrl: './shopping-list.html',
  styleUrl: './shopping-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShoppingList {
  private readonly api = inject(ShoppingApi);
  private readonly snack = inject(MatSnackBar);
  private readonly schema = toSignal(inject(RecipeApi).schema());

  protected readonly view = signal<ShoppingView | null>(null);
  protected readonly failed = signal(false);
  protected readonly clearArmed = signal(false);

  protected readonly open = computed(() => this.view()?.items.filter((i) => !i.done).length ?? 0);

  protected readonly sources = computed(() => {
    const sums = new Map<string, number>();
    for (const s of this.view()?.sources ?? []) {
      sums.set(s.title, (sums.get(s.title) ?? 0) + s.servings);
    }
    return [...sums].map(([title, servings]) => ({ title, servings }));
  });

  /** Items grouped by aisle in store order, unknown aisle last. */
  protected readonly groups = computed(() => {
    const categories = this.schema()?.shopCategories ?? [];
    const items = this.view()?.items ?? [];
    const order = [...categories.map((c) => c.id), null];
    return order
      .map((id) => ({
        label: id === null ? 'Sonstiges' : categories.find((c) => c.id === id)!.label,
        items: items
          .filter(
            (i) =>
              (i.shopCategory ?? null) === id ||
              (id === null && !categories.some((c) => c.id === i.shopCategory)),
          )
          .sort((a, b) => a.name.localeCompare(b.name, 'de')),
      }))
      .filter((g) => g.items.length > 0);
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.failed.set(false);
    this.api.get().subscribe({
      next: (v) => this.view.set(v),
      error: () => this.failed.set(true),
    });
  }

  protected amount(item: ShoppingItem): string {
    let { amount, amountMax } = item;
    if (amount !== null && item.unit && WHOLE_UNITS.has(item.unit)) {
      amount = Math.ceil(amount - 1e-9);
      amountMax = amountMax === null ? null : Math.ceil(amountMax - 1e-9);
    }
    return amountText(amount, amountMax, item.unit, this.schema()?.units ?? []);
  }

  protected toggle(item: ShoppingItem, done: boolean): void {
    this.update((v) => ({
      ...v,
      items: v.items.map((i) => (i.id === item.id ? { ...i, done } : i)),
    }));
    this.api.setDone(item.id, done).subscribe({ error: () => this.failedChange() });
  }

  protected remove(item: ShoppingItem): void {
    this.update((v) => {
      const items = v.items.filter((i) => i.id !== item.id);
      return { items, sources: items.length ? v.sources : [] };
    });
    this.api.remove(item.id).subscribe({ error: () => this.failedChange() });
  }

  protected clearDone(): void {
    this.api
      .clear(true)
      .subscribe({ next: (v) => this.view.set(v), error: () => this.failedChange() });
  }

  // first click arms, second within 4 s empties the list
  protected clearAll(): void {
    if (!this.clearArmed()) {
      this.clearArmed.set(true);
      setTimeout(() => this.clearArmed.set(false), 4000);
      return;
    }
    this.clearArmed.set(false);
    this.api
      .clear(false)
      .subscribe({ next: (v) => this.view.set(v), error: () => this.failedChange() });
  }

  /** One line per open item, Todoist turns every line into a task. */
  protected async copy(): Promise<void> {
    const lines = this.groups()
      .flatMap((g) => g.items)
      .filter((i) => !i.done)
      .map((i) => {
        const a = this.amount(i);
        return a ? `${i.name} (${a})` : i.name;
      });
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      this.snack.open('Kopiert. Jetzt in Todoist einfügen.', undefined, { duration: 3000 });
    } catch {
      this.snack.open('Der Browser hat das Kopieren blockiert', 'OK');
    }
  }

  private update(change: (v: ShoppingView) => ShoppingView): void {
    const v = this.view();
    if (v) {
      const next = change(v);
      this.view.set(next);
      this.api.count(next);
    }
  }

  private failedChange(): void {
    this.snack.open('Änderung fehlgeschlagen, Liste neu geladen', 'OK', { duration: 4000 });
    this.load();
  }
}
