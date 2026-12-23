import { inject } from '@angular/core';
import { ResolveFn } from '@angular/router';

import { Me, PortalApi } from './portal-api';

// PortalApi caches /api/me, so this costs no extra request after the toolbar loaded it
export const meResolver: ResolveFn<Me> = () => inject(PortalApi).me();
