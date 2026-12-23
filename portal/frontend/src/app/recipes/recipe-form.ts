import { HttpErrorResponse } from '@angular/common/http';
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
import { map } from 'rxjs';
import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatChipsModule } from '@angular/material/chips';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS, MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';

import { IngredientGroup, IngredientLine, Recipe, RecipeApi, RecipeInput } from './recipe-api';

type LineForm = FormGroup<{
  amount: FormControl<number | null>;
  amountMax: FormControl<number | null>;
  unit: FormControl<string | null>;
  name: FormControl<string>;
  note: FormControl<string>;
  scalable: FormControl<boolean>;
  pantry: FormControl<boolean>;
  shopCategory: FormControl<string | null>;
}>;

type GroupForm = FormGroup<{
  name: FormControl<string>;
  ingredients: FormArray<LineForm>;
}>;

// mirrors RecipeInput.Line on the server: amount and unit go together, the range must not go down
function lineValidator(control: AbstractControl): ValidationErrors | null {
  const { amount, amountMax, unit } = (control as LineForm).getRawValue();
  const errors: ValidationErrors = {};
  if (amount !== null && !unit) {
    errors['unitMissing'] = true;
  }
  if (amount === null && unit) {
    errors['amountMissing'] = true;
  }
  if (amountMax !== null && (amount === null || amountMax < amount)) {
    errors['range'] = true;
  }
  return Object.keys(errors).length ? errors : null;
}

@Component({
  selector: 'hl-recipe-form',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCheckboxModule,
    MatChipsModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
  ],
  // outline keeps the labels visible at the compact density set in the scss
  providers: [{ provide: MAT_FORM_FIELD_DEFAULT_OPTIONS, useValue: { appearance: 'outline' } }],
  templateUrl: './recipe-form.html',
  styleUrl: './recipe-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecipeForm {
  private readonly api = inject(RecipeApi);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);

  // route parameter :id, missing on /rezepte/neu
  readonly id = input<number | undefined, unknown>(undefined, {
    transform: (v: unknown) => (v === undefined || v === null ? undefined : numberAttribute(v)),
  });

  protected readonly schema = toSignal(this.api.schema());
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly saving = signal(false);
  private version: number | undefined;
  private saved = false;

  protected readonly form = this.fb.group({
    title: ['', [Validators.required, Validators.maxLength(120)]],
    servings: this.fb.control<number | null>(4, [
      Validators.required,
      Validators.min(1),
      Validators.max(100),
    ]),
    durationMinutes: this.fb.control<number | null>(null, [
      Validators.min(1),
      Validators.max(10_000),
    ]),
    kcalPerServing: this.fb.control<number | null>(null, [
      Validators.min(0),
      Validators.max(10_000),
    ]),
    proteinPerServing: this.fb.control<number | null>(null, [
      Validators.min(0),
      Validators.max(1_000),
    ]),
    fatPerServing: this.fb.control<number | null>(null, [Validators.min(0), Validators.max(1_000)]),
    carbsPerServing: this.fb.control<number | null>(null, [
      Validators.min(0),
      Validators.max(1_000),
    ]),
    tags: this.fb.control<string[]>([]),
    ingredientGroups: this.fb.array<GroupForm>([this.group()]),
    steps: this.fb.array<FormControl<string>>([this.text(1000)]),
    notes: this.fb.array<FormControl<string>>([]),
  });

  // tags of all recipes plus new ones typed here, so a tag is picked instead of retyped
  private readonly existingTags = toSignal(
    this.api.list().pipe(map((l) => l.flatMap((r) => r.tags))),
    {
      initialValue: [],
    },
  );
  private readonly addedTags = signal<string[]>([]);
  protected readonly tagOptions = computed(() =>
    [...new Set([...this.existingTags(), ...this.addedTags(), ...this.formTags()])].sort((a, b) =>
      a.localeCompare(b, 'de'),
    ),
  );
  private readonly formTags = toSignal(this.form.controls.tags.valueChanges, { initialValue: [] });

  constructor() {
    // file import from the recipe list, see parseRecipe
    const draft = this.router.currentNavigation()?.extras.state?.['draft'] as
      RecipeInput | undefined;
    if (draft) {
      this.fill({ ...draft, id: 0, version: 0, photoVersion: null });
      this.version = undefined;
      this.form.markAsDirty();
    }
    effect(() => {
      const id = this.id();
      if (id !== undefined) {
        this.load(id);
      }
    });
  }

  get groups(): FormArray<GroupForm> {
    return this.form.controls.ingredientGroups;
  }

  get steps(): FormArray<FormControl<string>> {
    return this.form.controls.steps;
  }

  get notes(): FormArray<FormControl<string>> {
    return this.form.controls.notes;
  }

  /** for the route's canDeactivate */
  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.saved;
  }

  protected load(id: number): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.api.get(id).subscribe({
      next: (r) => {
        this.fill(r);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadFailed.set(true);
      },
    });
  }

  protected addTag(input: HTMLInputElement): void {
    const name = input.value.trim();
    input.value = '';
    if (!name) {
      return;
    }
    const existing = this.tagOptions().find((t) => t.toLowerCase() === name.toLowerCase()) ?? name;
    this.addedTags.update((t) => [...t, existing]);
    const tags = this.form.controls.tags;
    if (!tags.value.includes(existing)) {
      tags.setValue([...tags.value, existing]);
      tags.markAsDirty();
    }
  }

  private fill(r: Recipe): void {
    this.version = r.version;
    this.groups.clear();
    for (const g of r.ingredientGroups) {
      this.groups.push(this.group(g));
    }
    this.steps.clear();
    r.steps.forEach((s) => this.steps.push(this.text(1000, s)));
    this.notes.clear();
    r.notes.forEach((n) => this.notes.push(this.text(500, n)));
    this.form.patchValue({
      title: r.title,
      servings: r.servings,
      durationMinutes: r.durationMinutes,
      kcalPerServing: r.kcalPerServing,
      proteinPerServing: r.proteinPerServing,
      fatPerServing: r.fatPerServing,
      carbsPerServing: r.carbsPerServing,
      tags: r.tags,
    });
    this.form.markAsPristine();
  }

  protected group(g?: IngredientGroup): GroupForm {
    const lines = g?.ingredients.map((l) => this.line(l)) ?? [this.line()];
    return this.fb.group({
      name: [g?.name ?? '', Validators.maxLength(60)],
      ingredients: this.fb.array<LineForm>(lines),
    });
  }

  protected line(l?: IngredientLine): LineForm {
    return this.fb.group(
      {
        amount: this.fb.control<number | null>(l?.amount ?? null, Validators.min(0)),
        amountMax: this.fb.control<number | null>(l?.amountMax ?? null, Validators.min(0)),
        unit: this.fb.control<string | null>(l?.unit ?? null),
        name: [l?.name ?? '', [Validators.required, Validators.maxLength(120)]],
        note: [l?.note ?? '', Validators.maxLength(120)],
        scalable: [l?.scalable ?? true],
        pantry: [l?.pantry ?? false],
        shopCategory: this.fb.control<string | null>(l?.shopCategory ?? null),
      },
      { validators: lineValidator },
    );
  }

  private text(max: number, value = ''): FormControl<string> {
    return this.fb.control(value, Validators.maxLength(max));
  }

  protected addLine(group: GroupForm): void {
    group.controls.ingredients.push(this.line());
    this.form.markAsDirty();
  }

  protected removeLine(group: GroupForm, index: number): void {
    group.controls.ingredients.removeAt(index);
    if (group.controls.ingredients.length === 0) {
      this.groups.removeAt(this.groups.controls.indexOf(group));
    }
    this.form.markAsDirty();
  }

  protected addGroup(): void {
    this.groups.push(this.group());
    this.form.markAsDirty();
  }

  protected removeGroup(index: number): void {
    this.groups.removeAt(index);
    this.form.markAsDirty();
  }

  protected addText(list: FormArray<FormControl<string>>, max: number): void {
    list.push(this.text(max));
    this.form.markAsDirty();
  }

  protected removeText(list: FormArray<FormControl<string>>, index: number): void {
    list.removeAt(index);
    this.form.markAsDirty();
  }

  protected save(): void {
    this.dropEmptyRows();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.snack.open('Bitte die markierten Felder prüfen', 'OK', { duration: 4000 });
      return;
    }
    const id = this.id();
    const body = this.body();
    const request = id === undefined ? this.api.create(body) : this.api.update(id, body);
    this.saving.set(true);
    request.subscribe({
      next: (r) => {
        this.saved = true;
        this.saving.set(false);
        this.router.navigate(['/rezepte', r.id]);
      },
      error: (e: unknown) => {
        this.saving.set(false);
        if (e instanceof HttpErrorResponse && e.status === 409) {
          this.snack
            .open('Das Rezept wurde inzwischen woanders geändert.', 'Neu laden')
            .onAction()
            .subscribe(() => id !== undefined && this.load(id));
        } else {
          this.snack.open('Speichern fehlgeschlagen', 'OK');
        }
      },
    });
  }

  // a line with neither name nor amount and blank steps or notes are just leftovers of the form
  private dropEmptyRows(): void {
    for (let g = this.groups.length - 1; g >= 0; g--) {
      const lines = this.groups.at(g).controls.ingredients;
      for (let i = lines.length - 1; i >= 0; i--) {
        const { name, amount } = lines.at(i).getRawValue();
        if (!name.trim() && amount === null) {
          lines.removeAt(i);
        }
      }
      if (lines.length === 0) {
        this.groups.removeAt(g);
      }
    }
    for (const list of [this.steps, this.notes]) {
      for (let i = list.length - 1; i >= 0; i--) {
        if (!list.at(i).value.trim()) {
          list.removeAt(i);
        }
      }
    }
  }

  // servings is set once the form is valid; the server strips the text fields
  private body(): RecipeInput {
    return { ...this.form.getRawValue(), version: this.version } as RecipeInput;
  }
}
