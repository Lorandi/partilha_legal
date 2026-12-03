import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { routes } from './app.routes';
import { authGuard } from './auth.guard';
import { adminGuard } from './admin/admin.guard';
import { HomeComponent } from './home/home.component';
import { InventarioComponent } from './inventario/inventario.component';
import { LandingComponent } from './landing/landing.component';
import { NotFoundComponent } from './not-found/not-found.component';

describe('app routes', () => {
  const rota = (path: string) => routes.find(r => r.path === path);

  it('a raiz usa LandingComponent e nao redireciona', () => {
    const raiz = rota('');
    expect(raiz?.component).toBe(LandingComponent);
    expect(raiz?.redirectTo).toBeUndefined();
  });

  it('/entrar permanece HomeComponent', () => {
    expect(rota('entrar')?.component).toBe(HomeComponent);
  });

  it('/inventario permanece InventarioComponent protegido por authGuard', () => {
    const inventario = rota('inventario');
    expect(inventario?.component).toBe(InventarioComponent);
    expect(inventario?.canActivate).toEqual([authGuard]);
  });

  it('wildcard permanece NotFoundComponent', () => {
    expect(rota('**')?.component).toBe(NotFoundComponent);
  });

  it('/admin usa carregamento lazy e exige adminGuard', () => {
    const admin = rota('admin');
    expect(admin?.canActivate).toEqual([adminGuard]);
    expect(admin?.loadChildren).toBeTypeOf('function');
  });

  it('nao existem rotas comerciais alem da administracao solicitada', () => {
    const paths = routes.map(r => r.path);
    expect(paths.sort()).toEqual(['', '**', 'admin', 'entrar', 'inventario']);
    for (const proibido of ['planos', 'suporte', 'contato']) {
      expect(paths).not.toContain(proibido);
    }
  });
});
