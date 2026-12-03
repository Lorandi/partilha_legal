import { Routes } from '@angular/router';
import { AdminComponent } from './admin.component';

export const adminRoutes: Routes = [{
  path: '',
  component: AdminComponent,
  children: [
    { path: '', redirectTo: 'usuarios', pathMatch: 'full' },
    { path: 'usuarios', loadComponent: () => import('./pages/usuarios/usuarios-page.component').then(m => m.UsuariosPageComponent) },
    { path: 'usuarios/:uid', loadComponent: () => import('./pages/usuarios/usuario-detalhe.component').then(m => m.UsuarioDetalheComponent) },
    { path: 'itcmd', loadComponent: () => import('./pages/itcmd/itcmd-admin-page.component').then(m => m.ItcmdAdminPageComponent) }
  ]
}];
