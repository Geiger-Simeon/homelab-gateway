import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';

// ids of the fixed units and aisles, labels come from GET /api/recipes/schema
export type Unit = string;
export type ShopCategory = string;

export interface RecipeSummary {
  id: number;
  title: string;
  servings: number;
  durationMinutes: number | null;
  kcalPerServing: number | null;
  proteinPerServing: number | null;
  fatPerServing: number | null;
  carbsPerServing: number | null;
  // free text, a tag exists as long as a recipe uses it
  tags: string[];
  // null without photo, part of the photo URL so a new upload isn't served from the browser cache
  photoVersion: number | null;
}

export interface IngredientLine {
  amount: number | null;
  amountMax: number | null;
  unit: Unit | null;
  name: string;
  note: string | null;
  scalable: boolean;
  // usually at home, unticked when added to the shopping list
  pantry: boolean;
  shopCategory: ShopCategory | null;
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
export type RecipeInput = Omit<Recipe, 'id' | 'version' | 'photoVersion'> & { version?: number };

export interface KcalFilter {
  name: string;
  kcalMin: number | null;
  kcalMax: number | null;
}

export interface Option {
  id: string;
  label: string;
}

export interface UnitOption extends Option {
  plural: string;
}

export interface RecipeSchema {
  units: UnitOption[];
  shopCategories: Option[];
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

  renameTag(from: string, to: string): Observable<void> {
    return this.http.put<void>('/api/recipes/tags', { from, to });
  }

  deleteTag(name: string): Observable<void> {
    return this.http.delete<void>('/api/recipes/tags', { params: { name } });
  }

  filters(): Observable<{ filters: KcalFilter[] }> {
    return this.http.get<{ filters: KcalFilter[] }>('/api/recipes/filters');
  }

  saveFilters(filters: KcalFilter[]): Observable<{ filters: KcalFilter[] }> {
    return this.http.put<{ filters: KcalFilter[] }>('/api/recipes/filters', { filters });
  }

  uploadPhoto(id: number, jpeg: Blob): Observable<{ photoVersion: number }> {
    return this.http.put<{ photoVersion: number }>(`/api/recipes/${id}/photo`, jpeg, {
      headers: { 'Content-Type': 'image/jpeg' },
    });
  }

  deletePhoto(id: number): Observable<void> {
    return this.http.delete<void>(`/api/recipes/${id}/photo`);
  }
}

export function photoUrl(r: { id: number; photoVersion: number | null }): string | null {
  return r.photoVersion === null ? null : `/api/recipes/${r.id}/photo?v=${r.photoVersion}`;
}

/**
 * Scales a picked image down to at most 1600 px on the long side and re-encodes it as JPEG, so phone
 * photos of several MB fit the upload limit and EXIF data (location) is dropped.
 */
export async function toJpeg(file: File, maxSide = 1600): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', 0.85),
  );
}
