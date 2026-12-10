import { bootstrapApplication } from '@angular/platform-browser';
import { inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';

import { registerIcons } from '../../../src/app/core/icons';
import { Start } from './app/start';

bootstrapApplication(Start, {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideAppInitializer(() => registerIcons(inject(MatIconRegistry), inject(DomSanitizer))),
  ],
}).catch((err) => console.error(err));
