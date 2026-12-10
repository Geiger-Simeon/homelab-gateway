import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';

// ids of the fixed schema, labels come from GET /api/recipes/schema
export type Category = 'FRUEHSTUECK' | 'HAUPTGERICHT' | 'SNACK' | 'DESSERT';
export type RecipeTag = 'EINFRIERBAR' | 'KALT' | 'VEGETARISCH';
export type Unit = string;

export interface RecipeSummary {
  id: number;
  title: string;
  category: Category;
  servings: number;
  durationMinutes: number | null;
  kcalPerServing: number | null;
  proteinPerServing: number | null;
  fatPerServing: number | null;
  carbsPerServing: number | null;
  tags: RecipeTag[];
}

export interface IngredientLine {
  amount: number | null;
  amountMax: number | null;
  unit: Unit | null;
  name: string;
  note: string | null;
  scalable: boolean;
}

export interface IngredientGroup {
  name: string | null;
  ingredients: IngredientLine[];
}

export interface Recipe extends RecipeSummary {
  version: number;
  ingredientGroups: IngredientGroup[];
  steps: string[];
  notes: string[];
}

// what create and update take, version only matters for update
export type RecipeInput = Omit<Recipe, 'id' | 'version'> & { version?: number };

export interface Option<T extends string = string> {
  id: T;
  label: string;
}

export interface UnitOption extends Option {
  plural: string;
}

export interface RecipeSchema {
  categories: Option<Category>[];
  tags: Option<RecipeTag>[];
  units: UnitOption[];
}

@Injectable({ providedIn: 'root' })
export class RecipeApi {
  private readonly http = inject(HttpClient);

  // fixed per backend version, one request per page load is enough
  private readonly schema$ = this.http
    .get<RecipeSchema>('/api/recipes/schema')
    .pipe(shareReplay({ bufferSize: 1, refCount: false }));

  schema(): Observable<RecipeSchema> {
    return this.schema$;
  }

  list(): Observable<RecipeSummary[]> {
    return this.http.get<RecipeSummary[]>('/api/recipes');
  }

  get(id: number): Observable<Recipe> {
    return this.http.get<Recipe>(`/api/recipes/${id}`);
  }

  create(recipe: RecipeInput): Observable<Recipe> {
    return this.http.post<Recipe>('/api/recipes', recipe);
  }

  update(id: number, recipe: RecipeInput): Observable<Recipe> {
    return this.http.put<Recipe>(`/api/recipes/${id}`, recipe);
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`/api/recipes/${id}`);
  }
}
