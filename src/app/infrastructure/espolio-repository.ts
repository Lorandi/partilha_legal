import { Injectable, inject } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import {
  Firestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  query,
  where
} from '@angular/fire/firestore';
import { sanitizarColacoes, sanitizarItensTestamento, sanitizarObservacoes, sanitizarParentescos, sanitizarVinculosDeHerdeirosVivos } from '../domain/entities/espolio-sanitization';
import type { Espolio } from '../domain/entities/espolio.types';

type EspolioLegado = Espolio & { dataBase?: string };

/** Remove campos `undefined` recursivamente — Firestore rejeita undefined. */
function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

const STORAGE_KEY_PREFIX = 'partilha_legal_espolios_v1';

@Injectable({ providedIn: 'root' })
export class EspolioRepository {

  private auth = inject(Auth);
  private firestore = inject(Firestore);

  get uid(): string | null { return this.auth.currentUser?.uid ?? null; }

  // ── localStorage ──────────────────────────────────────────────────────────────

  listarLocal(uid: string | null = this.uid): Espolio[] {
    const raw = localStorage.getItem(this.storageKey(uid));
    if (!raw) return [];
    const lista: Espolio[] = JSON.parse(raw);
    for (const e of lista) {
      if (!e.dividas)         e.dividas         = [];
      if (!e.itensTestamento) e.itensTestamento = [];
      if (!e.colacoes)        e.colacoes        = [];
      sanitizarParentescos(e);
      sanitizarColacoes(e);
      if (!e.reembolsos)      e.reembolsos      = [];
      if (!e.atribuicoes)     e.atribuicoes     = [];
      sanitizarObservacoes(e);
      const legado = e as EspolioLegado;
      if (!e.dataFalecimento && typeof legado.dataBase === 'string') {
        e.dataFalecimento = legado.dataBase;
      }
    }
    return lista;
  }

  salvarLocal(lista: Espolio[], uid: string | null = this.uid): void {
    localStorage.setItem(this.storageKey(uid), JSON.stringify(lista));
  }

  limparLocal(uid: string | null = this.uid): void {
    localStorage.removeItem(this.storageKey(uid));
  }

  // ── Firestore ─────────────────────────────────────────────────────────────────

  salvarFirestore(espolio: Espolio): void {
    this.persistirEspolioFirestore(espolio).catch(err => console.error('[Firestore] setDoc error:', err));
  }

  removerFirestore(id: string): void {
    const ref = doc(this.firestore, 'espolios', id);
    deleteDoc(ref).catch(err => console.error('[Firestore] deleteDoc error:', err));
  }

  async sincronizar(uid: string): Promise<void> {
    const espoliosLocais = this.sanitizarRascunhosLocais(uid);
    const promoveuRascunhos = await this.persistirRascunhosSemUsuario(uid, espoliosLocais);
    if (promoveuRascunhos) {
      this.salvarLocal(espoliosLocais, uid);
    }

    const espoliosRemotos = await this.buscarEspoliosRemotos(uid);
    await this.sanitizarRemotosAntesDoCache(espoliosRemotos);
    this.salvarLocal(espoliosRemotos, uid);
  }

  private sanitizarRascunhosLocais(uid: string): Espolio[] {
    const espolios = this.listarLocal(uid);
    let alterou = false;

    for (const espolio of espolios) {
      const a1 = sanitizarVinculosDeHerdeirosVivos(espolio);
      const a2 = sanitizarItensTestamento(espolio);
      const a3 = sanitizarObservacoes(espolio);
      alterou = a1 || a2 || a3 || alterou;
    }

    if (alterou) {
      this.salvarLocal(espolios, uid);
    }

    return espolios;
  }

  private async persistirRascunhosSemUsuario(uid: string, espolios: Espolio[]): Promise<boolean> {
    const rascunhosSemUsuario = espolios.filter(espolio => !espolio.userId);
    for (const espolio of rascunhosSemUsuario) {
      espolio.userId = uid;
      await this.persistirEspolioFirestore(espolio);
    }
    return rascunhosSemUsuario.length > 0;
  }

  private async buscarEspoliosRemotos(uid: string): Promise<Espolio[]> {
    const q = query(collection(this.firestore, 'espolios'), where('userId', '==', uid));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(d => d.data() as Espolio);
  }

  private async sanitizarRemotosAntesDoCache(espolios: Espolio[]): Promise<void> {
    for (const espolio of espolios) {
      if (!espolio.colacoes) espolio.colacoes = [];
      const a1 = sanitizarParentescos(espolio);
      const a2 = sanitizarVinculosDeHerdeirosVivos(espolio);
      const a3 = sanitizarColacoes(espolio);
      const a4 = sanitizarItensTestamento(espolio);
      const a5 = sanitizarObservacoes(espolio);
      if (a1 || a2 || a3 || a4 || a5) await this.persistirEspolioFirestore(espolio);
    }
  }

  private async persistirEspolioFirestore(espolio: Espolio): Promise<void> {
    const ref = doc(this.firestore, 'espolios', espolio.id);
    await setDoc(ref, stripUndefined(espolio));
  }

  private storageKey(uid: string | null): string {
    return uid ? `${STORAGE_KEY_PREFIX}:${uid}` : `${STORAGE_KEY_PREFIX}:anon`;
  }
}
