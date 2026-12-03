import { Routes } from '@angular/router';
import { LandingComponent } from './landing/landing.component';
import { HomeComponent } from './home/home.component';
import { InventarioComponent } from './inventario/inventario.component';
import { NotFoundComponent } from './not-found/not-found.component';
import { authGuard } from './auth.guard';

export const routes: Routes = [
  { path: '', component: LandingComponent, pathMatch: 'full' },
  { path: 'entrar', component: HomeComponent },
  { path: 'inventario', component: InventarioComponent, canActivate: [authGuard] },
  { path: '**', component: NotFoundComponent }
];
