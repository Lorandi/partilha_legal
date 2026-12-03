import { Injectable, inject } from '@angular/core';
import {
  Auth,
  GoogleAuthProvider
} from '@angular/fire/auth';
import type { User, UserCredential } from '@angular/fire/auth';
import { Firestore } from '@angular/fire/firestore';
import { Observable } from 'rxjs';
import { FirebaseAuthAdapter } from './firebase-auth.adapter';
import { FirebaseFirestoreAdapter } from './firebase-firestore.adapter';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private auth = inject(Auth);
  private firestore = inject(Firestore);
  private authAdapter = inject(FirebaseAuthAdapter);
  private firestoreAdapter = inject(FirebaseFirestoreAdapter);
  private googleProvider = this.criarGoogleProvider();

  readonly user$: Observable<User | null> = this.authAdapter.user$(this.auth);

  get uid(): string | null { return this.auth.currentUser?.uid ?? null; }
  get email(): string | null { return this.auth.currentUser?.email ?? null; }

  loginGoogle(): Promise<UserCredential> {
    return this.authAdapter.signInWithPopup(this.auth, this.googleProvider);
  }

  loginEmailSenha(email: string, senha: string): Promise<UserCredential> {
    return this.authAdapter.signInWithEmailAndPassword(this.auth, email, senha);
  }

  registerEmailSenha(email: string, senha: string): Promise<UserCredential> {
    return this.authAdapter.createUserWithEmailAndPassword(this.auth, email, senha);
  }

  salvarPerfilUsuario(uid: string, nome: string, email: string): Promise<void> {
    const ref = this.firestoreAdapter.doc(this.firestore, 'users', uid);
    const lastLoginAt = new Date().toISOString();
    return this.firestoreAdapter.setDoc(ref, { uid, nome, email, plano: 'free', lastLoginAt }, { merge: true });
  }

  async perfilUsuarioExiste(uid: string): Promise<boolean> {
    const ref = this.firestoreAdapter.doc(this.firestore, 'users', uid);
    const snap = await this.firestoreAdapter.getDoc(ref);
    return snap.exists();
  }

  async garantirPerfilUsuario(uid: string, nome: string, email: string): Promise<void> {
    const ref = this.firestoreAdapter.doc(this.firestore, 'users', uid);
    const snap = await this.firestoreAdapter.getDoc(ref);

    const lastLoginAt = new Date().toISOString();

    if (!snap.exists()) {
      await this.firestoreAdapter.setDoc(ref, { uid, nome, email, plano: 'free', lastLoginAt });
      return;
    }

    const dados = snap.data() as Record<string, unknown>;
    const precisaCompletarPerfil = !dados['uid'] || !dados['nome'] || !dados['email'] || !dados['plano'];

    if (precisaCompletarPerfil) {
      await this.firestoreAdapter.setDoc(
        ref,
        { uid, nome, email, plano: dados['plano'] === 'pro' ? 'pro' : 'free', lastLoginAt },
        { merge: true }
      );
    } else {
      await this.firestoreAdapter.setDoc(ref, { lastLoginAt }, { merge: true });
    }
  }

  resetarSenha(email: string): Promise<void> {
    return this.authAdapter.sendPasswordResetEmail(this.auth, email);
  }

  logout(): Promise<void> {
    return this.authAdapter.signOut(this.auth);
  }

  private criarGoogleProvider(): GoogleAuthProvider {
    const provider = this.authAdapter.createGoogleProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return provider;
  }
}
