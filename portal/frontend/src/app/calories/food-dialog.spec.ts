import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { vi } from 'vitest';

import { FoodInput, newFood } from './calories-api';
import { FoodDialog, FoodDialogData } from './food-dialog';

describe('FoodDialog', () => {
  it('given a draft from Open Food Facts, when saved unchanged, then the draft is posted as own food', async () => {
    // given
    const draft: FoodInput = { ...newFood('Salat Bowl', '4000000000017'), kcal: 95, protein: 4.5 };
    const close = vi.fn();
    TestBed.configureTestingModule({
      imports: [FoodDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: { draft } satisfies FoodDialogData },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(FoodDialog);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    // when
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Speichern'))!.click();

    // then
    const req = http.expectOne('/api/calories/foods');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(draft);
    req.flush({ kind: 'FOOD', ref: '99' });
    expect(close).toHaveBeenCalledWith({ kind: 'FOOD', ref: '99' });
    http.verify();
  });
});
