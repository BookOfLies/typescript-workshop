import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent),
  },
  {
    path: 'module/:id',
    loadComponent: () =>
      import('./features/module-detail/module-detail.component').then(m => m.ModuleDetailComponent),
  },
  { path: '**', redirectTo: '' },
];
