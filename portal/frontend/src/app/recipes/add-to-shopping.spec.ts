import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { AddToShopping, AddToShoppingData, ShoppingChoice } from './add-to-shopping';
import { ShoppingLine } from './shopping-api';

function choice(
  name: string,
  amount: number | null,
  unit: ShoppingLine['unit'],
  extra: { amountMax?: number; pantry?: boolean } = {},
): ShoppingChoice {
  return {
    line: { name, unit, amount, amountMax: extra.amountMax ?? null, shopCategory: null },
    amountText: amount === null ? '' : String(amount),
    pantry: extra.pantry ?? false,
  };
}

function open(...choices: ShoppingChoice[]) {
  let closed: ShoppingLine[] | undefined;
  const data: AddToShoppingData = { title: 'x', servings: 2, units: [], choices };
  TestBed.configureTestingModule({
    providers: [
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close: (l: ShoppingLine[]) => (closed = l) } },
    ],
  });
  const fixture = TestBed.createComponent(AddToShopping);
  fixture.detectChanges();
  const root: HTMLElement = fixture.nativeElement;
  const click = (el: HTMLElement) => {
    el.click();
    fixture.detectChanges();
  };
  const field = (name: string) =>
    root.querySelector<HTMLInputElement>(`input[aria-label^="${name}, Menge"]`);
  return {
    field,
    type: (name: string, text: string) => {
      const input = field(name)!;
      input.value = text;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    },
    press: (label: string) =>
      click(root.querySelector<HTMLElement>(`button[aria-label="${label}"]`)!),
    tick: (index: number) =>
      click(root.querySelectorAll<HTMLElement>('input[type=checkbox]')[index]),
    added: () => {
      click(root.querySelector<HTMLElement>('button[mat-flat-button]')!);
      return closed?.map((l) => [l.name, l.amount, l.amountMax]);
    },
  };
}

describe('AddToShopping', () => {
  it('given two peppers, when one is taken off, then one goes on the list', () => {
    const d = open(choice('Paprika', 2, 'STUECK'));
    d.press('Paprika weniger');
    expect(d.added()).toEqual([['Paprika', 1, null]]);
  });

  it('given a typed amount, when added, then the list gets it', () => {
    const d = open(choice('Schokolade', 265, 'G'));
    d.type('Schokolade', '165');
    expect(d.added()).toEqual([['Schokolade', 165, null]]);
  });

  it('given untouched amounts, when added, then they stay exact', () => {
    const d = open(
      choice('Mehl', 176.67, 'G'),
      choice('Knoblauch', 1, 'ZEHE', { amountMax: 2 }),
      choice('Pfeffer', null, null),
    );
    expect(d.field('Mehl')!.value).toBe('175');
    expect(d.field('Pfeffer')).toBeNull();
    expect(d.added()).toEqual([
      ['Mehl', 176.67, null],
      ['Knoblauch', 1, 2],
      ['Pfeffer', null, null],
    ]);
  });

  it('given the amount is stepped to zero, when ticked again, then the recipe amount is back', () => {
    const d = open(choice('Ei', 1, 'STUECK'), choice('Mehl', 180, 'G'));
    d.press('Ei weniger');
    expect(d.field('Ei')!.value).toBe('');
    d.tick(0);
    expect(d.field('Ei')!.value).toBe('1');
    d.type('Mehl', '');
    expect(d.added()).toEqual([['Ei', 1, null]]);
  });

  it('given an unticked pantry item, when its amount changes, then it is picked', () => {
    const d = open(choice('Salz', 1, 'PRISE', { pantry: true }), choice('Ei', 5, 'STUECK'));
    d.press('Salz mehr');
    expect(d.added()).toEqual([
      ['Salz', 2, null],
      ['Ei', 5, null],
    ]);
  });
});
