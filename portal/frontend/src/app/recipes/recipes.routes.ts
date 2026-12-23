import { CanDeactivateFn, Routes } from '@angular/router';

import { RecipeDetail } from './recipe-detail';
import { RecipeForm } from './recipe-form';
import { RecipeList } from './recipe-list';
import { ShoppingList } from './shopping-list';

const confirmLeave: CanDeactivateFn<RecipeForm> = (form) =>
  !form.hasUnsavedChanges() || window.confirm('Ungespeicherte Änderungen verwerfen?');

export const RECIPE_ROUTES: Routes = [
  { path: '', component: RecipeList, title: 'Rezepte' },
  { path: 'einkaufsliste', component: ShoppingList, title: 'Einkaufsliste' },
  { path: 'neu', component: RecipeForm, title: 'Neues Rezept', canDeactivate: [confirmLeave] },
  { path: ':id', component: RecipeDetail, title: 'Rezept' },
  {
    path: ':id/bearbeiten',
    component: RecipeForm,
    title: 'Rezept bearbeiten',
    canDeactivate: [confirmLeave],
  },
];
