import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';

import { registerIcons } from '../core/icons';
import { WeekPage } from './week-page';

describe('WeekPage', () => {
  let fixture: ComponentFixture<WeekPage>;
  let http: HttpTestingController;

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [WeekPage],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    registerIcons(TestBed.inject(MatIconRegistry), TestBed.inject(DomSanitizer));
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('given two logged days, when the week loads, then seven bars and averages over logged days are shown', async () => {
    // given
    fixture = TestBed.createComponent(WeekPage);
    fixture.componentRef.setInput('tag', '2026-12-07');
    fixture.detectChanges();
    TestBed.tick();

    // when
    const range = http.expectOne((r) => r.url === '/api/calories/days');
    expect(range.request.params.get('from')).toBe('2026-12-01');
    expect(range.request.params.get('to')).toBe('2026-12-07');
    range.flush([
      { date: '2026-12-01', entries: 3, kcal: 2400, protein: 150 },
      { date: '2026-12-03', entries: 2, kcal: 1600, protein: 90 },
    ]);
    http
      .expectOne('/api/calories/goals')
      .flush({ kcal: 2000, protein: null, fat: null, carbs: null });
    await settle();

    // then
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.bar').length).toBe(7);
    expect(el.querySelectorAll('.bar.over').length).toBe(1);
    const stats = [...el.querySelectorAll('.stat-value')].map((s) => s.textContent?.trim());
    expect(stats).toEqual(['2.000', '120 g', '2 / 7']);
    expect(el.querySelector('.goal')?.textContent).toContain('Ziel 2.000');
  });
});
