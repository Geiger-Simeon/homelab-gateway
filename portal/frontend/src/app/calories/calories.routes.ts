import { Routes } from '@angular/router';

import { Calories } from './calories';
import { DayPage } from './day-page';
import { WeekPage } from './week-page';

export const CALORIES_ROUTES: Routes = [
  {
    path: '',
    component: Calories,
    children: [
      { path: '', component: DayPage, title: 'Kalorien' },
      { path: 'woche', component: WeekPage, title: 'Kalorien – Woche' },
    ],
  },
];
