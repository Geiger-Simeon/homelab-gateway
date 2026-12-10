import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';

import { ShopCategory, Unit } from './recipe-api';

export interface ShoppingItem {
  id: number;
  name: string;
  unit: Unit | null;
  amount: number | null;
  amountMax: number | null;
  shopCategory: ShopCategory | null;
  done: boolean;
}

export interface ShoppingView {
  items: ShoppingItem[];
  sources: { title: string; servings: number }[];
}

export interface ShoppingLine {
  name: string;
  unit: Unit | null;
  amount: number | null;
  amountMax: number | null;
  shopCategory: ShopCategory | null;
}

/** The signed-in user's list. Keeps the number of open items for the badge in the recipe list. */
@Injectable({ providedIn: 'root' })
export class ShoppingApi {
  private readonly http = inject(HttpClient);

  readonly open = signal<number | null>(null);

  get(): Observable<ShoppingView> {
    return this.http.get<ShoppingView>('/api/shopping').pipe(tap((v) => this.count(v)));
  }

  add(recipeTitle: string, servings: number, lines: ShoppingLine[]): Observable<ShoppingView> {
    return this.http
      .post<ShoppingView>('/api/shopping', { recipeTitle, servings, lines })
      .pipe(tap((v) => this.count(v)));
  }

  setDone(id: number, done: boolean): Observable<void> {
    return this.http.patch<void>(`/api/shopping/items/${id}`, { done });
  }

  remove(id: number): Observable<void> {
    return this.http.delete<void>(`/api/shopping/items/${id}`);
  }

  clear(onlyDone: boolean): Observable<ShoppingView> {
    return this.http
      .delete<ShoppingView>('/api/shopping', { params: onlyDone ? { done: 'true' } : {} })
      .pipe(tap((v) => this.count(v)));
  }

  count(v: ShoppingView): void {
    this.open.set(v.items.filter((i) => !i.done).length);
  }
}
