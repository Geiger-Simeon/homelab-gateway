import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';

import { GoalsDialog } from './goals-dialog';

describe('GoalsDialog', () => {
  it('given the goals fail to load, when the dialog opens, then an error and no form to save', async () => {
    // given
    TestBed.configureTestingModule({
      imports: [GoalsDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MatDialogRef, useValue: { close: () => undefined } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(GoalsDialog);
    fixture.detectChanges();

    // when
    http.expectOne('/api/calories/goals').flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    await fixture.whenStable();

    // then
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('nicht geladen');
    expect(el.querySelector('input')).toBeNull();
    const save = [...el.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Speichern'),
    );
    expect(save?.disabled).toBe(true);
  });
});
