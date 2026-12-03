import { Injectable, inject } from '@angular/core';
import { Firestore } from '@angular/fire/firestore';
import { FirebaseFirestoreAdapter } from '../infrastructure/firebase-firestore.adapter';

export type PlanoUsuario = 'free' | 'pro';
export interface UsuarioAdmin { uid: string; nome: string; email: string; plano: PlanoUsuario; lastLoginAt?: string; }

@Injectable({ providedIn: 'root' })
export class AdminDataService {
  private firestore = inject(Firestore);
  private adapter = inject(FirebaseFirestoreAdapter);

  async getUsers(): Promise<UsuarioAdmin[]> {
    const snapshot = await this.adapter.getDocs(this.adapter.collection(this.firestore, 'users'));
    return snapshot.docs.map(documento => this.mapearUsuario(documento.id, documento.data() as Record<string, unknown>));
  }

  async getUser(uid: string): Promise<UsuarioAdmin | null> {
    const snapshot = await this.adapter.getDoc(this.adapter.doc(this.firestore, 'users', uid));
    return snapshot.exists() ? this.mapearUsuario(uid, snapshot.data() as Record<string, unknown>) : null;
  }

  updateUserPlan(uid: string, plano: PlanoUsuario): Promise<void> {
    return this.adapter.setDoc(this.adapter.doc(this.firestore, 'users', uid), { plano }, { merge: true });
  }

  private mapearUsuario(uid: string, dados: Record<string, unknown>): UsuarioAdmin {
    return {
      uid,
      nome: typeof dados['nome'] === 'string' ? dados['nome'] : '',
      email: typeof dados['email'] === 'string' ? dados['email'] : '',
      plano: dados['plano'] === 'pro' ? 'pro' : 'free',
      lastLoginAt: typeof dados['lastLoginAt'] === 'string' ? dados['lastLoginAt'] : undefined,
    };
  }
}
