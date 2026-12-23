import { Routes } from '@angular/router';

import { meResolver } from './core/me.resolver';
import { Home } from './home/home';

// withComponentInputBinding (app.config) hands resolved data and route params to inputs of the same name
export const routes: Routes = [
  { path: '', component: Home, resolve: { me: meResolver }, title: 'homelab' },
  {
    path: 'rezepte',
    loadChildren: () => import('./recipes/recipes.routes').then((m) => m.RECIPE_ROUTES),
  },
  {
    path: 'kalorien',
    loadChildren: () => import('./calories/calories.routes').then((m) => m.CALORIES_ROUTES),
  },
  { path: '**', redirectTo: '' },
];
