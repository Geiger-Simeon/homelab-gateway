import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { ThemeService } from '../../../../src/app/core/theme.service';

// public page on the bare domain, nginx sends /login on to the portal
@Component({
  selector: 'hl-start',
  imports: [MatButtonModule, MatIconModule],
  templateUrl: './start.html',
  styleUrl: './start.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Start {
  protected readonly themes = inject(ThemeService);
  protected readonly isDark = computed(() => this.themes.theme() === 'dark');
}
