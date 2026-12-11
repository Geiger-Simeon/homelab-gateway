import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';

import { registerIcons } from '../core/icons';
import { Day, Nutrients } from './calories-api';
import { DayPage } from './day-page';

function n(kcal: number | null, protein = 0): Nutrients {
  return {
    kcal,
    protein,
    fat: 1,
    carbs: 2,
    sugar: null,
    fiber: null,
    salt: null,
    saturatedFat: null,
  };
}

const DAY: Day = {
  date: '2026-12-01',
  goals: { kcal: 2000, protein: 150, fat: null, carbs: null },
  total: n(2174, 106.6),
  withoutKcal: 1,
  entries: [
    {
      id: 1,
      meal: 'BREAKFAST',
      kind: 'FOOD',
      ref: '1',
      name: 'Hafer Flocken',
      amount: 50,
      unit: 'GRAM',
      perUnit: n(348, 13.2),
      total: n(174, 6.6),
    },
    {
      id: 2,
      meal: 'DINNER',
      kind: 'RECIPE',
      ref: '7',
      name: 'Linsencurry',
      amount: 2,
      unit: 'PORTION',
      perUnit: n(1000, 50),
      total: n(2000, 100),
    },
    {
      id: 3,
      meal: 'SNACK',
      kind: 'RECIPE',
      ref: '8',
      name: 'Proteinriegel',
      amount: 1,
      unit: 'PORTION',
      perUnit: n(null),
      total: n(null),
    },
  ],
};

describe('DayPage', () => {
  let fixture: ComponentFixture<DayPage>;
  let http: HttpTestingController;

  async function render(tag?: string): Promise<HTMLElement> {
    fixture = TestBed.createComponent(DayPage);
    fixture.componentRef.setInput('tag', tag);
    fixture.detectChanges();
    TestBed.tick();
    return fixture.nativeElement as HTMLElement;
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DayPage],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    registerIcons(TestBed.inject(MatIconRegistry), TestBed.inject(DomSanitizer));
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('given a day over the goal, when it loads, then totals, overshoot, meals and missing kcal are shown', async () => {
    // given
    const el = await render('2026-12-01');

    // when
    http.expectOne('/api/calories/days/2026-12-01').flush(DAY);
    await settle();

    // then
    const text = el.textContent ?? '';
    expect(el.querySelector('.eaten')?.textContent?.trim()).toBe('2.174');
    expect(text).toContain('von 2.000 kcal');
    expect(text).toContain('174 drüber');
    expect(text).toContain('1 Eintrag ohne kcal');
    expect([...el.querySelectorAll('.meal h3')].map((h) => h.textContent?.trim())).toEqual([
      'Frühstück',
      'Mittagessen',
      'Abendessen',
      'Snacks',
    ]);
    expect(text).toContain('Hafer Flocken');
    expect(text).toContain('2 Portionen');
  });

  it('given an invalid tag, when the page loads, then today is requested', async () => {
    // given
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    // when
    const el = await render('gestern');

    // then
    http
      .expectOne(`/api/calories/days/${iso}`)
      .flush({ ...DAY, date: iso, entries: [], total: n(0), withoutKcal: 0 });
    await settle();
    expect(el.querySelector('.date')?.textContent?.trim()).toBe('Heute');
  });

  it('given a failing request, when it loads, then a retry is offered', async () => {
    // given
    const el = await render('2026-12-01');

    // when
    http.expectOne('/api/calories/days/2026-12-01').flush('', { status: 500, statusText: 'error' });
    await settle();

    // then
    expect(el.textContent).toContain('Erneut versuchen');
  });
});
