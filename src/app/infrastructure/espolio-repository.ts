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

interface FalhaPendente { rotulo: string; operacao: () => Promise<void>; }

const STORAGE_KEY_PREFIX = 'partilha_legal_espolios_v1';

@Injectable({ providedIn: 'root' })
export class EspolioRepository {

  private auth = inject(Auth);
  private firestore = inject(Firestore);

  private readonly filasPorEspolio = new Map<string, Promise<void>>();
  private readonly falhasPendentes = new Map<string, FalhaPendente>();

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
    // Falha já registrada pela cauda da fila; o resultado é ignorado conscientemente (fire-and-forget).
    void this.persistirEspolioFirestore(espolio).catch(() => undefined);
  }

  removerFirestore(id: string): void {
    void this.enfileirarOperacao(id, 'deleteDoc', () => deleteDoc(doc(this.firestore, 'espolios', id)))
      .catch(() => undefined);
  }

  /**
   * Resolve somente quando todas as operações enfileiradas terminaram E nenhuma alteração ficou sem
   * persistir. Uma operação que falhou é reexecutada uma vez aqui; se continuar falhando, rejeita —
   * para que logout e sincronização não descartem o cache local com dados ainda não confirmados.
   */
  async aguardarOperacoesPendentes(): Promise<void> {
    await this.aguardarFilas();

    const falhas = [...this.falhasPendentes];
    if (falhas.length > 0) {
      await Promise.allSettled(falhas.map(([id, falha]) => this.enfileirarOperacao(
        id,
        falha.rotulo,
        // Só reexecuta se esta continua sendo a falha mais recente do inventário.
        () => this.falhasPendentes.get(id) === falha ? falha.operacao() : Promise.resolve(),
        falha
      )));
      await this.aguardarFilas();
    }

    if (this.falhasPendentes.size > 0) {
      throw new Error('Existem alterações ainda não persistidas no servidor.');
    }
  }

  private async aguardarFilas(): Promise<void> {
    while (this.filasPorEspolio.size > 0) {
      await Promise.all([...this.filasPorEspolio.values()]);
    }
  }

  /**
   * Serializa as operações remotas de um mesmo inventário (setDoc/deleteDoc) na ordem solicitada.
   * IDs diferentes não se bloqueiam. Retorna o resultado da operação (pode rejeitar); a cauda da fila
   * sempre resolve para não travar as próximas operações. A falha fica registrada em
   * `falhasPendentes` até uma operação posterior do mesmo ID ter sucesso.
   */
  private enfileirarOperacao(
    id: string,
    rotulo: string,
    operacao: () => Promise<void>,
    falhaExistente?: FalhaPendente
  ): Promise<void> {
    const anterior = this.filasPorEspolio.get(id) ?? Promise.resolve();
    const falhaDestaOperacao: FalhaPendente = falhaExistente ?? { rotulo, operacao };
    const resultado = anterior.then(operacao).then(
      () => { this.falhasPendentes.delete(id); },
      (erro: unknown) => {
        this.falhasPendentes.set(id, falhaDestaOperacao);
        throw erro;
      }
    );
    const cauda = resultado.catch(err => {
      console.error(`[Firestore] ${rotulo} error:`, err);
    });
    this.filasPorEspolio.set(id, cauda);
    void cauda.then(() => {
      if (this.filasPorEspolio.get(id) === cauda) this.filasPorEspolio.delete(id);
    });
    return resultado;
  }

  async sincronizar(uid: string): Promise<void> {
    // Operações locais já solicitadas precisam chegar ao Firestore antes de ler o estado remoto.
    await this.aguardarOperacoesPendentes();

    const espoliosLocais = this.sanitizarRascunhosLocais(uid);
    const idsPromovidos = new Set(
      espoliosLocais.filter(espolio => !espolio.userId).map(espolio => espolio.id)
    );
    const promoveuRascunhos = await this.persistirRascunhosSemUsuario(uid, espoliosLocais);
    if (promoveuRascunhos) {
      this.salvarLocal(espoliosLocais, uid);
    }

    const espoliosRemotos = await this.buscarEspoliosRemotos(uid);

    // Uma coleção remota vazia pode significar primeira sincronização, troca de projeto
    // Firebase ou uma gravação anterior que não chegou ao servidor. Nunca descarte a única
    // cópia local nesse cenário: publique-a antes de tornar o remoto autoritativo.
    if (espoliosRemotos.length === 0 && espoliosLocais.length > 0) {
      for (const espolio of espoliosLocais) {
        if (idsPromovidos.has(espolio.id)) continue;
        espolio.userId = uid;
        await this.persistirEspolioFirestore(espolio);
      }
      this.salvarLocal(espoliosLocais, uid);
      return;
    }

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

  /** Captura o snapshot agora e grava pela fila do ID; o resultado é aguardável. */
  private persistirEspolioFirestore(espolio: Espolio): Promise<void> {
    const snapshot = stripUndefined(espolio);
    return this.enfileirarOperacao(snapshot.id, 'setDoc', () => this.gravarSnapshot(snapshot));
  }

  private async gravarSnapshot(snapshot: Espolio): Promise<void> {
    const ref = doc(this.firestore, 'espolios', snapshot.id);
    await setDoc(ref, snapshot);
  }

  private storageKey(uid: string | null): string {
    return uid ? `${STORAGE_KEY_PREFIX}:${uid}` : `${STORAGE_KEY_PREFIX}:anon`;
  }
}
