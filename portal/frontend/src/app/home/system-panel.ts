import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { iconOrFallback } from '../core/icons';
import { SystemCheck, SystemStatus } from '../core/portal-api';

const TIME_FORMAT = new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' });

@Component({
  selector: 'hl-system-panel',
  imports: [MatIconModule],
  template: `
    <section aria-labelledby="system-heading">
      <div class="head">
        <h2 id="system-heading">System</h2>
        <span class="updated" [class.stale]="status().stale">
          @if (status().stale) {
            Veraltet, Stand {{ updatedAt() }}
          } @else {
            Stand {{ updatedAt() }}
          }
        </span>
      </div>
      @for (group of groups(); track group.name) {
        <div class="group" [class.dimmed]="status().stale">
          @if (group.name) {
            <h3>{{ group.name }}</h3>
          }
          <ul class="checks">
            @for (check of group.checks; track check.id) {
              <li class="check">
                <mat-icon class="check-icon" [svgIcon]="icon(check.id)" aria-hidden="true" />
                <div class="check-text">
                  <span class="label">{{ check.label }}</span>
                  <span class="value" [class]="'state-' + check.state.toLowerCase()">
                    @if (check.state === 'OK' || check.state === 'FAIL') {
                      <span class="dot"></span>
                    }
                    {{ check.value }}
                  </span>
                </div>
              </li>
            }
          </ul>
        </div>
      }
    </section>
  `,
  styleUrl: './system-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemPanel {
  readonly status = input.required<SystemStatus>();

  // in the order the groups first appear, checks without a group get no heading
  protected readonly groups = computed(() => {
    const groups = new Map<string, SystemCheck[]>();
    for (const check of this.status().checks) {
      const name = check.group ?? '';
      groups.set(name, [...(groups.get(name) ?? []), check]);
    }
    return [...groups].map(([name, checks]) => ({ name, checks }));
  });

  protected readonly updatedAt = computed(() =>
    TIME_FORMAT.format(new Date(this.status().generatedAt)),
  );

  // disk-system and disk-data share the disk icon
  protected icon(id: string): string {
    return iconOrFallback(id.split('-')[0], 'server');
  }
}
