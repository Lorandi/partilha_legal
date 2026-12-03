import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { Firestore } from '@angular/fire/firestore';
import type { User } from '@angular/fire/auth';
import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import { FirebaseFirestoreAdapter } from './firebase-firestore.adapter';
import { PlanoService } from './plano.service';

describe('PlanoService', () => {
  it('acompanha o plano do perfil sem bloquear funcionalidades', () => {
    const usuario$ = new BehaviorSubject<User | null>(null);
    let publicarPerfil: ((snapshot: { data(): Record<string, unknown> }) => void) | undefined;
    const adapter = {
      doc: vi.fn().mockReturnValue({}),
      onSnapshot: vi.fn((_ref, next) => { publicarPerfil = next; return vi.fn(); }),
    };
    const injector = Injector.create({ providers: [
      { provide: Firestore, useValue: {} },
      { provide: AuthService, useValue: { user$: usuario$ } },
      { provide: FirebaseFirestoreAdapter, useValue: adapter },
    ] });
    const service = runInInjectionContext(injector, () => new PlanoService());
    const planos: string[] = [];
    service.plano$.subscribe(plano => planos.push(plano));

    usuario$.next({ uid: 'u1' } as User);
    publicarPerfil?.({ data: () => ({ plano: 'pro' }) });

    expect(planos.at(-1)).toBe('pro');
  });
});
