import { Injectable, inject } from '@angular/core';
import { Firestore } from '@angular/fire/firestore';
import type { ItcmdParametroFirestore } from '../domain/itcmd/itcmd-parametros.port';
import { FirebaseFirestoreAdapter } from './firebase-firestore.adapter';
import { ItcmdParametrosRepository } from './itcmd-parametros.repository';

const TEMPO_LIMITE_MS = 4000;

@Injectable({ providedIn: 'root' })
export class ItcmdParametrosBootstrapService {
  private firestore = inject(Firestore);
  private adapter = inject(FirebaseFirestoreAdapter);
  private repository = inject(ItcmdParametrosRepository);

  async carregar(): Promise<void> {
    const cargaRemota = this.carregarRemoto();
    try {
      await Promise.race([
        cargaRemota,
        new Promise<void>((_, rejeitar) => setTimeout(() => rejeitar(new Error('tempo limite excedido')), TEMPO_LIMITE_MS)),
      ]);
    } catch (erro) {
      console.warn('[ItcmdParametros] Firestore indisponível; usando parâmetros locais.', erro);
    }
  }

  private async carregarRemoto(): Promise<void> {
    const snapshot = await this.adapter.getDocs(this.adapter.collection(this.firestore, 'itcmd_parametros'));
    if (snapshot.empty) return;
    const documentos = new Map<string, ItcmdParametroFirestore>();
    snapshot.forEach(item => documentos.set(item.id, item.data() as ItcmdParametroFirestore));
    this.repository.sincronizarCache(documentos);
  }
}
