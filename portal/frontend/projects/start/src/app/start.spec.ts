import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';

import { registerIcons } from '../../../../src/app/core/icons';
import { Start } from './start';

describe('Start', () => {
  let fixture: ComponentFixture<Start>;

  beforeEach(() => {
    localStorage.clear();
    registerIcons(TestBed.inject(MatIconRegistry), TestBed.inject(DomSanitizer));
    fixture = TestBed.createComponent(Start);
    fixture.detectChanges();
  });

  it('given the start page, when it renders, then the login button leads to /login', () => {
    // given, when: rendered in beforeEach
    const login = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>(
      'a.login',
    );

    // then
    expect(login?.getAttribute('href')).toBe('/login');
    expect(login?.textContent?.trim()).toBe('Anmelden');
  });

  it('given the dark theme, when the toggle is clicked, then the theme is light', () => {
    // given
    const toggle = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      'button.theme',
    );
    expect(toggle?.getAttribute('aria-label')).toBe('Helles Design');

    // when
    toggle?.click();
    fixture.detectChanges();

    // then
    expect(localStorage.getItem('hl-theme')).toBe('light');
    expect(toggle?.getAttribute('aria-label')).toBe('Dunkles Design');
  });
});
