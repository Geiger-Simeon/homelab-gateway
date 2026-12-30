import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  filter,
  finalize,
  map,
  of,
  switchMap,
} from 'rxjs';

import { barcodeSupported, readBarcode } from './barcode';
import {
  BARCODE,
  CaloriesApi,
  FoodInput,
  MEALS,
  Meal,
  Pick,
  RecipeSummary,
  Template,
  newFood,
  recipePick,
} from './calories-api';
import { FoodDialog, FoodDialogData } from './food-dialog';
import { kcal } from './format';
import { NutrientTable } from './nutrient-table';

export interface AddDialogData {
  date: string;
  meal: Meal;
}

type Tab = 'recent' | 'recipes' | 'templates' | 'own';

const TABS: { id: Tab; label: string }[] = [
  { id: 'recent', label: 'Zuletzt' },
  { id: 'recipes', label: 'Rezepte' },
  { id: 'templates', label: 'Vorlagen' },
  { id: 'own', label: 'Eigene' },
];

// search a food, recipe or saved meal, then pick amount and meal; closes with true when something was added
@Component({
  selector: 'hl-add-dialog',
  imports: [
    FormsModule,
    MatButtonModule,
    MatChipsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatTooltipModule,
    NgTemplateOutlet,
    NutrientTable,
  ],
  templateUrl: './add-dialog.html',
  styleUrl: './add-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddDialog {
  private readonly api = inject(CaloriesApi);
  private readonly dialog = inject(MatDialog);
  private readonly ref = inject(MatDialogRef<AddDialog, boolean>);
  private readonly destroy = inject(DestroyRef);
  protected readonly data = inject<AddDialogData>(MAT_DIALOG_DATA);

  protected readonly tabs = TABS;
  protected readonly meals = MEALS;
  protected readonly barcode = barcodeSupported();

  protected readonly meal = signal<Meal>(this.data.meal);
  protected readonly query = signal('');
  protected readonly tab = signal<Tab>('recent');
  protected readonly picked = signal<Pick | null>(null);
  protected readonly amount = signal<number | null>(null);
  protected readonly busy = signal(false);
  protected readonly scanning = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly recent = signal<Pick[] | null>(null);
  protected readonly recipes = signal<RecipeSummary[]>([]);
  protected readonly templates = signal<Template[] | null>(null);
  protected readonly own = signal<Pick[] | null>(null);

  private readonly found = toSignal(
    toObservable(this.query).pipe(
      map((q) => q.trim()),
      debounceTime(150),
      distinctUntilChanged(),
      switchMap((q) =>
        q.length < 2 ? of(null) : this.api.search(q).pipe(catchError(() => of([]))),
      ),
    ),
    { initialValue: null },
  );

  // recipes match by title on the client, they come first like own foods
  protected readonly results = computed<Pick[] | null>(() => {
    const q = norm(this.query().trim());
    const found = this.found();
    if (q.length < 2 || found == null) {
      return null;
    }
    const words = q.split(' ');
    const recipes = this.recipes()
      .filter((r) => words.every((w) => norm(r.title).includes(w)))
      .map(recipePick);
    return [...recipes, ...found];
  });

  protected readonly recipePicks = computed(() => this.recipes().map(recipePick));
  protected readonly quick = computed(() =>
    this.picked()?.unit === 'PORTION' ? [0.5, 1, 1.5, 2] : [50, 100, 150, 200, 250],
  );
  protected readonly valid = computed(() => (this.amount() ?? 0) > 0);
  protected readonly kcal = kcal;
  protected readonly decimal = (v: number) => v.toLocaleString('de-DE');

  constructor() {
    this.api
      .recent()
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: (l) => this.recent.set(l),
        error: () => this.recent.set([]),
      });
    this.api
      .recipes()
      .pipe(takeUntilDestroyed())
      .subscribe((l) => this.recipes.set(l));
    this.loadTemplates();
    this.loadOwn();
  }

  protected perUnit(p: Pick): string {
    const k = p.nutrients.kcal;
    return `${k == null ? '?' : kcal(k)} kcal / ${p.unit === 'GRAM' ? '100 g' : 'Portion'}`;
  }

  protected pick(p: Pick): void {
    this.error.set(null);
    this.picked.set(p);
    this.amount.set(p.unit === 'GRAM' ? 100 : 1);
  }

  protected back(): void {
    this.error.set(null);
    this.picked.set(null);
  }

  protected add(): void {
    const p = this.picked();
    if (!p || !this.valid()) {
      return;
    }
    this.busy.set(true);
    this.api.add(this.data.date, this.meal(), p, this.amount()!).subscribe({
      next: () => this.ref.close(true),
      error: () => {
        this.busy.set(false);
        this.error.set('Eintragen fehlgeschlagen.');
      },
    });
  }

  protected applyTemplate(t: Template): void {
    this.busy.set(true);
    this.api.applyTemplate(t.id, this.data.date, this.meal()).subscribe({
      next: () => this.ref.close(true),
      error: () => {
        this.busy.set(false);
        this.error.set('Eintragen fehlgeschlagen.');
      },
    });
  }

  protected deleteTemplate(t: Template): void {
    this.api.deleteTemplate(t.id).subscribe(() => this.loadTemplates());
  }

  protected editFood(food?: Pick, draft?: FoodInput): void {
    const data: FoodDialogData = { food, draft };
    this.dialog
      .open(FoodDialog, { data, width: '520px', maxWidth: '100vw', autoFocus: 'first-tabbable' })
      .afterClosed()
      .pipe(
        filter((r): r is Pick | 'deleted' => !!r),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe((r) => {
        this.loadOwn();
        if (r !== 'deleted' && draft) {
          // scanned or searched and just created: go straight to the amount
          this.pick(r);
        }
      });
  }

  // nothing found: a typed barcode is looked up first, any other text becomes the name
  protected createFood(): void {
    const q = this.query().trim();
    if (BARCODE.test(q)) {
      this.findBarcode(q);
    } else {
      this.editFood(undefined, newFood(q, null));
    }
  }

  protected async scan(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    this.scanning.set(true);
    const code = await readBarcode(file).catch(() => null);
    this.scanning.set(false);
    if (!code) {
      this.query.set('');
      this.error.set('Kein Barcode erkannt.');
      return;
    }
    this.findBarcode(code);
  }

  // own foods first, then Open Food Facts; a hit or nothing both end in the form with the barcode
  // filled in, a failed search too, the form then shows its own error when saving fails
  private findBarcode(code: string): void {
    this.error.set(null);
    this.scanning.set(true);
    this.api
      .search(code)
      .pipe(
        switchMap((hits) => (hits.length ? of(hits[0]) : this.api.lookup(code))),
        catchError(() => of(null)),
        finalize(() => this.scanning.set(false)),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe((found) => {
        if (found && 'kind' in found) {
          this.pick(found);
        } else {
          this.editFood(undefined, found ?? newFood('', code));
        }
      });
  }

  private loadTemplates(): void {
    this.api.templates().subscribe({
      next: (l) => this.templates.set(l),
      error: () => this.templates.set([]),
    });
  }

  private loadOwn(): void {
    this.api.ownFoods().subscribe({
      next: (l) => this.own.set(l),
      error: () => this.own.set([]),
    });
  }
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim();
}
