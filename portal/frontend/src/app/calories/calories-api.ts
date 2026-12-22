import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, tap } from 'rxjs';

export type Meal = 'BREAKFAST' | 'LUNCH' | 'DINNER' | 'SNACK';
export type EntryKind = 'FOOD' | 'RECIPE';
export type Unit = 'GRAM' | 'PORTION';

export const MEALS: { id: Meal; label: string }[] = [
  { id: 'BREAKFAST', label: 'Frühstück' },
  { id: 'LUNCH', label: 'Mittagessen' },
  { id: 'DINNER', label: 'Abendessen' },
  { id: 'SNACK', label: 'Snacks' },
];

export function mealLabel(meal: Meal): string {
  return MEALS.find((m) => m.id === meal)?.label ?? meal;
}

// per 100 g (GRAM) or per portion (PORTION), null is unknown, not zero
export interface Nutrients {
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  sugar: number | null;
  fiber: number | null;
  salt: number | null;
  saturatedFat: number | null;
}

export const NUTRIENTS: { key: keyof Nutrients; label: string; unit: string }[] = [
  { key: 'kcal', label: 'Energie', unit: 'kcal' },
  { key: 'protein', label: 'Eiweiß', unit: 'g' },
  { key: 'fat', label: 'Fett', unit: 'g' },
  { key: 'saturatedFat', label: 'davon gesättigt', unit: 'g' },
  { key: 'carbs', label: 'Kohlenhydrate', unit: 'g' },
  { key: 'sugar', label: 'davon Zucker', unit: 'g' },
  { key: 'fiber', label: 'Ballaststoffe', unit: 'g' },
  { key: 'salt', label: 'Salz', unit: 'g' },
];

export interface Goals {
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
}

export interface Pick {
  kind: EntryKind;
  ref: string;
  name: string;
  source: 'BLS' | 'CUSTOM' | null;
  barcode: string | null;
  unit: Unit;
  nutrients: Nutrients;
}

export interface Entry {
  id: number;
  meal: Meal;
  kind: EntryKind;
  ref: string;
  name: string;
  amount: number;
  unit: Unit;
  perUnit: Nutrients;
  total: Nutrients;
}

export interface Day {
  date: string;
  goals: Goals;
  total: Nutrients;
  withoutKcal: number;
  entries: Entry[];
}

export interface DaySummary {
  date: string;
  entries: number;
  kcal: number | null;
  protein: number | null;
}

export interface Template {
  id: number;
  name: string;
  kcal: number | null;
  items: Pick[];
}

export interface FoodInput extends Nutrients {
  name: string;
  barcode: string | null;
}

export function newFood(name: string, barcode: string | null): FoodInput {
  return {
    name,
    barcode,
    kcal: null,
    protein: null,
    fat: null,
    carbs: null,
    sugar: null,
    fiber: null,
    salt: null,
    saturatedFat: null,
  };
}

export const BARCODE = /^\d{8,14}$/;

// list entry of the recipe book (GET /api/recipes), values per portion
export interface RecipeSummary {
  id: number | string;
  title: string;
  servings: number | null;
  kcalPerServing: number | null;
  proteinPerServing: number | null;
  fatPerServing?: number | null;
  carbsPerServing?: number | null;
  tags?: string[];
}

export function recipePick(r: RecipeSummary): Pick {
  return {
    kind: 'RECIPE',
    ref: String(r.id),
    name: r.title,
    source: null,
    barcode: null,
    unit: 'PORTION',
    nutrients: {
      kcal: r.kcalPerServing ?? null,
      protein: r.proteinPerServing ?? null,
      fat: r.fatPerServing ?? null,
      carbs: r.carbsPerServing ?? null,
      sugar: null,
      fiber: null,
      salt: null,
      saturatedFat: null,
    },
  };
}

const BASE = '/api/calories';

@Injectable({ providedIn: 'root' })
export class CaloriesApi {
  private readonly http = inject(HttpClient);

  // bumped when the goals change, the day and week views read it to reload
  readonly revision = signal(0);

  day(date: string): Observable<Day> {
    return this.http.get<Day>(`${BASE}/days/${date}`);
  }

  range(from: string, to: string): Observable<DaySummary[]> {
    return this.http.get<DaySummary[]>(`${BASE}/days`, { params: { from, to } });
  }

  add(date: string, meal: Meal, pick: Pick, amount: number): Observable<Entry> {
    const recipe = pick.kind === 'RECIPE';
    return this.http.post<Entry>(`${BASE}/entries`, {
      date,
      meal,
      kind: pick.kind,
      ref: pick.ref,
      amount,
      // food values come from the server, recipe values travel with the entry
      name: recipe ? pick.name : null,
      nutrients: recipe ? pick.nutrients : null,
    });
  }

  change(id: number, amount: number, meal: Meal): Observable<Entry> {
    return this.http.patch<Entry>(`${BASE}/entries/${id}`, { amount, meal });
  }

  remove(id: number): Observable<void> {
    return this.http.delete<void>(`${BASE}/entries/${id}`);
  }

  search(q: string): Observable<Pick[]> {
    return this.http.get<Pick[]>(`${BASE}/foods`, { params: { q } });
  }

  recent(): Observable<Pick[]> {
    return this.http.get<Pick[]>(`${BASE}/foods/recent`);
  }

  ownFoods(): Observable<Pick[]> {
    return this.http.get<Pick[]>(`${BASE}/foods/own`);
  }

  saveFood(food: FoodInput, id?: string): Observable<Pick> {
    return id
      ? this.http.put<Pick>(`${BASE}/foods/${id}`, food)
      : this.http.post<Pick>(`${BASE}/foods`, food);
  }

  // Open Food Facts through the api, null if the product is unknown or the lookup is off
  lookup(barcode: string): Observable<FoodInput | null> {
    return this.http
      .get<FoodInput>(`${BASE}/foods/lookup/${barcode}`)
      .pipe(catchError(() => of(null)));
  }

  deleteFood(id: string): Observable<void> {
    return this.http.delete<void>(`${BASE}/foods/${id}`);
  }

  templates(): Observable<Template[]> {
    return this.http.get<Template[]>(`${BASE}/templates`);
  }

  saveTemplate(name: string, date: string, meal: Meal): Observable<Template> {
    return this.http.post<Template>(`${BASE}/templates`, { name, date, meal });
  }

  applyTemplate(id: number, date: string, meal: Meal): Observable<Entry[]> {
    return this.http.post<Entry[]>(`${BASE}/templates/${id}/apply`, { date, meal });
  }

  deleteTemplate(id: number): Observable<void> {
    return this.http.delete<void>(`${BASE}/templates/${id}`);
  }

  goals(): Observable<Goals> {
    return this.http.get<Goals>(`${BASE}/goals`);
  }

  saveGoals(goals: Goals): Observable<Goals> {
    return this.http
      .put<Goals>(`${BASE}/goals`, goals)
      .pipe(tap(() => this.revision.update((r) => r + 1)));
  }

  // the recipe book may be missing or not allowed for this user, then there are just no recipes
  recipes(): Observable<RecipeSummary[]> {
    return this.http.get<RecipeSummary[]>('/api/recipes').pipe(
      map((list) => (Array.isArray(list) ? list : [])),
      catchError(() => of([])),
    );
  }
}
