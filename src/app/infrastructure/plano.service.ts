import { Injectable, inject } from '@angular/core';
import { Firestore } from '@angular/fire/firestore';
import { BehaviorSubject } from 'rxjs';
import type { Unsubscribe } from '@angular/fire/firestore';
import { AuthService } from './auth.service';
import { FirebaseFirestoreAdapter } from './firebase-firestore.adapter';

export type Plano = 'free' | 'pro';

@Injectable({ providedIn: 'root' })
export class PlanoService {
  private firestore = inject(Firestore);
  private adapter = inject(FirebaseFirestoreAdapter);
  private auth = inject(AuthService);
  private planoSubject = new BehaviorSubject<Plano>('free');
  private cancelarPerfil?: Unsubscribe;
  readonly plano$ = this.planoSubject.asObservable();

  constructor() {
    this.auth.user$.subscribe(usuario => {
      this.cancelarPerfil?.();
      this.cancelarPerfil = undefined;
      if (!usuario) { this.planoSubject.next('free'); return; }
      const referencia = this.adapter.doc(this.firestore, 'users', usuario.uid);
      this.cancelarPerfil = this.adapter.onSnapshot(
        referencia,
        snapshot => this.planoSubject.next(snapshot.data()?.['plano'] === 'pro' ? 'pro' : 'free'),
        () => this.planoSubject.next('free')
      );
    });
  }
}
