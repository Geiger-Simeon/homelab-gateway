import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';

import { registerIcons } from '../core/icons';
import { RecipeList } from './recipe-list';

describe('RecipeList import', () => {
  let fixture: ComponentFixture<RecipeList>;
  let http: HttpTestingController;

  async function settle(): Promise<void> {
    // reading the files takes a few turns of the event loop
    await new Promise((r) => setTimeout(r, 20));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [RecipeList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    registerIcons(TestBed.inject(MatIconRegistry), TestBed.inject(DomSanitizer));
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RecipeList);
    http.match('/api/me').forEach((r) => r.flush({ editRecipes: true }));
    http.match('/api/recipes').forEach((r) => r.flush([]));
    await settle();
  });

  it('given three files, one known and one refused, when imported, then the rest is stored', async () => {
    const input = fixture.nativeElement.querySelector('input[type=file]') as HTMLInputElement;
    const files = ['# Alt', '# Neu', '# Kaputt'].map((t, i) => new File([t], `${i}.md`));
    Object.defineProperty(input, 'files', { value: files });
    input.dispatchEvent(new Event('change'));
    http.expectOne('/api/recipes/schema').flush({ units: [], shopCategories: [] });
    await settle();
    // stored since the page was opened
    http.expectOne('/api/recipes').flush([{ title: 'alt', tags: [] }]);
    await settle();

    const save = document.querySelector<HTMLButtonElement>(
      'hl-import-dialog button[mat-flat-button]',
    )!;
    expect(save.textContent).toContain('(2)');
    save.click();
    await settle();
    const first = http.expectOne({ method: 'POST', url: '/api/recipes' });
    expect(first.request.body.title).toBe('Neu');
    first.flush({});
    const second = http.expectOne({ method: 'POST', url: '/api/recipes' });
    second.flush(null, { status: 400, statusText: 'Bad Request' });
    await settle();

    expect(document.querySelector('mat-snack-bar-container')?.textContent).toContain(
      '1 von 2 Rezepten gespeichert. Bitte einzeln importieren: Kaputt',
    );
    http.expectOne({ method: 'GET', url: '/api/recipes' });
  });
});
