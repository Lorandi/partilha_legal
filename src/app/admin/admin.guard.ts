import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Firestore } from '@angular/fire/firestore';
import { catchError, map, switchMap, take } from 'rxjs/operators';
import { from, of } from 'rxjs';
import { AuthService } from '../infrastructure/auth.service';
import { FirebaseFirestoreAdapter } from '../infrastructure/firebase-firestore.adapter';

export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const firestore = inject(Firestore);
  const adapter = inject(FirebaseFirestoreAdapter);
  return auth.user$.pipe(
    take(1),
    switchMap(usuario => {
      if (!usuario) return of(router.createUrlTree(['/entrar']));
      const referencia = adapter.doc(firestore, 'admins', usuario.uid);
      return from(adapter.getDoc(referencia)).pipe(
        map(snapshot => snapshot.exists() ? true : router.createUrlTree(['/entrar'])),
        catchError(() => of(router.createUrlTree(['/entrar'])))
      );
    })
  );
};
