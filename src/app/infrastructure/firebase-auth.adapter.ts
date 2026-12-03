import { Injectable } from '@angular/core';
import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  user
} from '@angular/fire/auth';
import type { Auth, User, UserCredential } from '@angular/fire/auth';
import type { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class FirebaseAuthAdapter {
  user$(auth: Auth): Observable<User | null> {
    return user(auth);
  }

  createGoogleProvider(): GoogleAuthProvider {
    return new GoogleAuthProvider();
  }

  signInWithPopup(auth: Auth, provider: GoogleAuthProvider): Promise<UserCredential> {
    return signInWithPopup(auth, provider);
  }

  signInWithEmailAndPassword(auth: Auth, email: string, senha: string): Promise<UserCredential> {
    return signInWithEmailAndPassword(auth, email, senha);
  }

  createUserWithEmailAndPassword(auth: Auth, email: string, senha: string): Promise<UserCredential> {
    return createUserWithEmailAndPassword(auth, email, senha);
  }

  sendPasswordResetEmail(auth: Auth, email: string): Promise<void> {
    return sendPasswordResetEmail(auth, email);
  }

  signOut(auth: Auth): Promise<void> {
    return signOut(auth);
  }
}
