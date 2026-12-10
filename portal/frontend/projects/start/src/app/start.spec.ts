import { TestBed } from '@angular/core/testing';
import { MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';

import { registerIcons } from '../../../../src/app/core/icons';
import { Start } from './start';

describe('Start', () => {
  it('given the start page, when it renders, then the login button leads to /login', () => {
    // given
    registerIcons(TestBed.inject(MatIconRegistry), TestBed.inject(DomSanitizer));

    // when
    const fixture = TestBed.createComponent(Start);
    fixture.detectChanges();

    // then
    const login = (fixture.nativeElement as HTMLElement).querySelector('a.login');
    expect(login?.getAttribute('href')).toBe('/login');
    expect(login?.textContent?.trim()).toBe('Anmelden');
  });
});
