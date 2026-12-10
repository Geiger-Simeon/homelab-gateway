import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { GoalsDialog } from './goals-dialog';

@Component({
  selector: 'hl-calories',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatTabsModule,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
  ],
  template: `
    <main class="page">
      <header class="head">
        <h1>Kalorien</h1>
        <nav
          mat-tab-nav-bar
          mat-stretch-tabs="false"
          [tabPanel]="panel"
          aria-label="Ansicht"
          class="tabs"
        >
          <a
            mat-tab-link
            routerLink="."
            [routerLinkActiveOptions]="{ exact: true }"
            queryParamsHandling="preserve"
            routerLinkActive
            #day="routerLinkActive"
            [active]="day.isActive"
            >Tag</a
          >
          <a
            mat-tab-link
            routerLink="woche"
            queryParamsHandling="preserve"
            routerLinkActive
            #week="routerLinkActive"
            [active]="week.isActive"
            >Woche</a
          >
        </nav>
        <button mat-icon-button type="button" (click)="openGoals()" aria-label="Tagesziele">
          <mat-icon svgIcon="settings" />
        </button>
      </header>
      <mat-tab-nav-panel #panel>
        <router-outlet />
      </mat-tab-nav-panel>
    </main>
  `,
  styleUrl: './calories.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Calories {
  private readonly dialog = inject(MatDialog);

  protected openGoals(): void {
    this.dialog.open(GoalsDialog, {
      width: '420px',
      maxWidth: '100vw',
      autoFocus: 'first-tabbable',
    });
  }
}
