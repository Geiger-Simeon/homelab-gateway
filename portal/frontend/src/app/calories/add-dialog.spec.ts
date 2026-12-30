import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { registerIcons } from '../core/icons';
import { AddDialog, AddDialogData } from './add-dialog';
import { FoodInput, Pick, RecipeSummary } from './calories-api';

const OATS: Pick = {
  kind: 'FOOD',
  ref: '1',
  name: 'Hafer Flocken',
  source: 'BLS',
  barcode: null,
  unit: 'GRAM',
  nutrients: {
    kcal: 348,
    protein: 13.2,
    fat: 6.7,
    carbs: 53.3,
    sugar: 0.7,
    fiber: 11,
    salt: 0,
    saturatedFat: 1.3,
  },
};

const RECIPES: RecipeSummary[] = [
  { id: 7, title: 'Hafer-Porridge', servings: 2, kcalPerServing: 420, proteinPerServing: 18 },
  { id: 8, title: 'Linsencurry', servings: 4, kcalPerServing: 510, proteinPerServing: 24 },
];

describe('AddDialog', () => {
  let fixture: ComponentFixture<AddDialog>;
  let http: HttpTestingController;
  const close = vi.fn();

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function buttons(el: HTMLElement, selector: string): HTMLButtonElement[] {
    return [...el.querySelectorAll<HTMLButtonElement>(selector)];
  }

  async function open(): Promise<HTMLElement> {
    const data: AddDialogData = { date: '2026-12-01', meal: 'BREAKFAST' };
    TestBed.configureTestingModule({
      imports: [AddDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    registerIcons(TestBed.inject(MatIconRegistry), TestBed.inject(DomSanitizer));
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AddDialog);
    await settle();
    http.expectOne('/api/calories/foods/recent').flush([OATS]);
    http.expectOne('/api/recipes').flush(RECIPES);
    http.expectOne('/api/calories/templates').flush([]);
    http.expectOne('/api/calories/foods/own').flush([]);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }

  async function type(el: HTMLElement, q: string): Promise<void> {
    const input = el.querySelector<HTMLInputElement>('input[type=search]')!;
    input.value = q;
    input.dispatchEvent(new Event('input'));
    await settle();
    await new Promise((r) => setTimeout(r, 200));
    await settle();
  }

  // the food form opens as a dialog of its own, only its data matters here
  function spyOnFoodForm() {
    return vi
      .spyOn(MatDialog.prototype, 'open')
      .mockReturnValue({ afterClosed: () => of(undefined) } as ReturnType<MatDialog['open']>);
  }

  async function createByBarcode(el: HTMLElement, code: string): Promise<void> {
    await type(el, code);
    http.expectOne((r) => r.url === '/api/calories/foods' && r.params.get('q') === code).flush([]);
    await settle();
    buttons(el, 'button')
      .find((b) => b.textContent?.includes('Eigenes Lebensmittel anlegen'))!
      .click();
    await settle();
  }

  afterEach(() => {
    http.verify();
    close.mockReset();
    vi.restoreAllMocks();
  });

  it('given recent foods, when a food is picked and added, then the entry is posted with the amount', async () => {
    // given
    const el = await open();
    expect(
      buttons(el, 'button.pick').map((b) => b.querySelector('.pick-name')?.textContent?.trim()),
    ).toEqual(['Hafer Flocken']);

    // when
    buttons(el, 'button.pick')[0].click();
    await settle();
    buttons(el, 'mat-dialog-actions button')
      .find((b) => b.textContent?.includes('Hinzufügen'))!
      .click();

    // then
    const req = http.expectOne('/api/calories/entries');
    expect(req.request.body).toEqual({
      date: '2026-12-01',
      meal: 'BREAKFAST',
      kind: 'FOOD',
      ref: '1',
      amount: 100,
      name: null,
      nutrients: null,
    });
    req.flush({});
    expect(close).toHaveBeenCalledWith(true);
  });

  it('given a search, when results arrive, then matching recipes come before foods', async () => {
    // given
    const el = await open();

    // when
    await type(el, 'hafer');
    http
      .expectOne((r) => r.url === '/api/calories/foods' && r.params.get('q') === 'hafer')
      .flush([OATS]);
    await settle();

    // then
    const names = buttons(el, 'button.pick').map((b) =>
      b.querySelector('.pick-name')?.firstChild?.textContent?.trim(),
    );
    expect(names).toEqual(['Hafer-Porridge', 'Hafer Flocken']);
  });

  it('given a search without results, when a food is created, then its amount is asked next', async () => {
    // given
    const el = await open();
    await type(el, 'riegel');
    http.expectOne((r) => r.url === '/api/calories/foods').flush([]);
    await settle();
    const own: Pick = { ...OATS, ref: '9', name: 'Riegel', source: 'CUSTOM' };
    const dialog = fixture.debugElement.injector.get(MatDialog);
    vi.spyOn(dialog, 'open').mockReturnValue({
      afterClosed: () => of(own),
    } as MatDialogRef<unknown>);

    // when
    buttons(el, '.none button')[0].click();
    await settle();

    // then
    http.expectOne('/api/calories/foods/own').flush([own]);
    await settle();
    expect(el.querySelector('h2')!.textContent).toBe('Riegel');
    expect(el.querySelector('input[type=number]')).not.toBeNull();
  });

  it('given a recipe, when it is added, then name and values per portion travel with the entry', async () => {
    // given
    const el = await open();
    await type(el, 'curry');
    http.expectOne((r) => r.url === '/api/calories/foods').flush([]);
    await settle();

    // when
    buttons(el, 'button.pick')[0].click();
    await settle();
    buttons(el, 'mat-dialog-actions button')
      .find((b) => b.textContent?.includes('Hinzufügen'))!
      .click();

    // then
    const body = http.expectOne('/api/calories/entries').request.body;
    expect(body.kind).toBe('RECIPE');
    expect(body.ref).toBe('8');
    expect(body.amount).toBe(1);
    expect(body.name).toBe('Linsencurry');
    expect(body.nutrients.kcal).toBe(510);
  });

  it('given an unknown barcode, when open food facts knows it, then the form opens with its values', async () => {
    // given
    const el = await open();
    const form = spyOnFoodForm();
    const draft: FoodInput = {
      name: 'Salat Bowl',
      barcode: '4000000000017',
      kcal: 95,
      protein: 4.5,
      fat: 3.1,
      carbs: 11,
      sugar: null,
      fiber: null,
      salt: 0.8,
      saturatedFat: null,
    };

    // when
    await createByBarcode(el, '4000000000017');
    http
      .expectOne((r) => r.url === '/api/calories/foods' && r.params.get('q') === '4000000000017')
      .flush([]);
    http.expectOne('/api/calories/foods/lookup/4000000000017').flush(draft);
    await settle();

    // then
    expect(form).toHaveBeenCalledOnce();
    expect(form.mock.calls[0][1]?.data).toEqual({ food: undefined, draft });
    expect(el.querySelector('mat-progress-bar')).toBeNull();
  });

  it('given a barcode, when the search fails, then the form opens with the barcode and the progress ends', async () => {
    // given
    const el = await open();
    const form = spyOnFoodForm();

    // when
    await createByBarcode(el, '4000000000017');
    http
      .expectOne((r) => r.url === '/api/calories/foods' && r.params.get('q') === '4000000000017')
      .flush('down', { status: 502, statusText: 'Bad Gateway' });
    await settle();

    // then
    expect(form).toHaveBeenCalledOnce();
    expect((form.mock.calls[0][1]?.data as { draft: FoodInput }).draft.barcode).toBe(
      '4000000000017',
    );
    expect(el.querySelector('mat-progress-bar')).toBeNull();
  });

  it('given the dialog, when it opens, then the photo button exists but is disabled', async () => {
    // when
    const el = await open();

    // then
    const photo = buttons(el, 'button').find((b) => b.textContent?.includes('Foto'));
    expect(photo?.disabled).toBe(true);
  });
});
