import { Injectable, inject } from '@angular/core';
import { Firestore } from '@angular/fire/firestore';
import { normalizarTipoRegraItcmd } from '../domain/itcmd/itcmd-tipo';
import type { RegraITCMD } from '../domain/itcmd/itcmd-regras';
import type { RegraItcmdResumo } from '../domain/itcmd/itcmd-regras-resumo';
import type { ItcmdParametroFirestore, ItcmdParametrosPort } from '../domain/itcmd/itcmd-parametros.port';
import { validarDocumentoItcmd } from '../domain/itcmd/itcmd-parametros.port';
import { FirebaseFirestoreAdapter } from './firebase-firestore.adapter';

const CACHE_KEY = 'itcmd_parametros_cache_v1';
const COLLECTION = 'itcmd_parametros';
const UFS_OBRIGATORIAS = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA',
  'MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN',
  'RS','RO','RR','SC','SP','SE','TO'
] as const;

const UFS_SET = new Set<string>(UFS_OBRIGATORIAS);

@Injectable({ providedIn: 'root' })
export class ItcmdParametrosRepository implements ItcmdParametrosPort {

  private firestore = inject(Firestore);
  private adapter = inject(FirebaseFirestoreAdapter);

  private cache = new Map<string, RegraITCMD>();
  private cacheResumo: RegraItcmdResumo[] | null = null;
  private documentosFirestore = new Map<string, ItcmdParametroFirestore>();

  estaCarregado(): boolean {
    return this.cache.size === UFS_OBRIGATORIAS.length;
  }

  obterRegra(uf: string | null | undefined): RegraITCMD | null {
    if (!uf) return null;
    return this.cache.get(uf) ?? null;
  }

  listarResumo(): RegraItcmdResumo[] {
    if (this.cacheResumo) return this.cacheResumo;
    this.cacheResumo = [...this.documentosFirestore.keys()]
      .sort()
      .map((uf) => {
        const doc = this.documentosFirestore.get(uf)!;
        return {
          uf,
          tipo: normalizarTipoRegraItcmd(doc.tipo),
          indexador: doc.indexador?.nome ?? null,
          valorIndexador: doc.indexador?.valor ?? null,
          statusIndexador: doc.indexador?.status ?? null,
          vigenciaIndexador: doc.indexador?.vigencia ?? null,
          observacaoIndexador: doc.indexador?.observacao ?? null,
          aliquotaFlat: doc.tipo === 'flat' ? (doc.aliquotaFlat ?? null) : null,
          faixas: doc.faixas ? doc.faixas.map(f => ({ limite: f.limite, aliquota: f.aliquota })) : []
        };
      });
    return this.cacheResumo;
  }

  async carregar(): Promise<void> {
    const cacheLocal = this.lerCacheLocal();
    if (cacheLocal) {
      this.aplicarDocumentos(cacheLocal);
    }

    try {
      const col = this.adapter.collection(this.firestore, COLLECTION);
      const snapshot = await this.adapter.getDocs(col);
      const documentos = new Map<string, ItcmdParametroFirestore>();
      snapshot.forEach(d => {
        documentos.set(d.id, d.data() as ItcmdParametroFirestore);
      });
      this.validarDocumentos(documentos);
      this.aplicarDocumentos(documentos);
      this.salvarCacheLocal(documentos);
    } catch (err) {
      if (this.estaCarregado()) {
        console.warn('[ItcmdParametros] Firestore indisponível — usando cache local.', err);
        return;
      }
      throw new Error(
        `[ItcmdParametros] Parâmetros de ITCMD não disponíveis: Firestore falhou e não há cache local válido. Detalhe: ${err}`
      );
    }
  }

  private aplicarDocumentos(documentos: Map<string, ItcmdParametroFirestore>): void {
    this.cache.clear();
    this.cacheResumo = null;
    this.documentosFirestore.clear();
    for (const [uf, doc] of documentos) {
      this.documentosFirestore.set(uf, doc);
      this.cache.set(uf, this.mapearRegra(doc));
    }
  }

  private mapearRegra(doc: ItcmdParametroFirestore): RegraITCMD {
    const regra: RegraITCMD = { tipo: normalizarTipoRegraItcmd(doc.tipo) };
    if (doc.tipo === 'flat') {
      regra.aliquota = doc.aliquotaFlat ?? undefined;
    } else {
      regra.faixas = doc.faixas;
    }
    if (doc.indexador) {
      regra.indexador = doc.indexador.nome;
      regra.valorIndexador = doc.indexador.valor;
    }
    return regra;
  }

  private validarDocumentos(documentos: Map<string, ItcmdParametroFirestore>): void {
    for (const uf of UFS_OBRIGATORIAS) {
      if (!documentos.has(uf)) {
        throw new Error(`[ItcmdParametros] UF obrigatória ausente no snapshot: ${uf}`);
      }
    }
    for (const uf of documentos.keys()) {
      if (!UFS_SET.has(uf)) {
        throw new Error(`[ItcmdParametros] UF '${uf}' fora do conjunto canônico de 27 UFs`);
      }
    }
    if (documentos.size !== UFS_OBRIGATORIAS.length) {
      throw new Error(`[ItcmdParametros] Snapshot com cardinalidade inválida: ${documentos.size} documentos, esperado ${UFS_OBRIGATORIAS.length}`);
    }
    for (const [uf, doc] of documentos) {
      if (doc.uf !== uf) {
        throw new Error(`[ItcmdParametros] id do documento '${uf}' diverge do campo uf interno '${doc.uf}'`);
      }
      validarDocumentoItcmd(uf, doc, '[ItcmdParametros]');
    }
  }

  private lerCacheLocal(): Map<string, ItcmdParametroFirestore> | null {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw) as Record<string, ItcmdParametroFirestore>;
      const mapa = new Map<string, ItcmdParametroFirestore>(Object.entries(obj));
      this.validarDocumentos(mapa);
      return mapa;
    } catch {
      return null;
    }
  }

  private salvarCacheLocal(documentos: Map<string, ItcmdParametroFirestore>): void {
    try {
      const obj: Record<string, ItcmdParametroFirestore> = {};
      for (const [uf, doc] of documentos) obj[uf] = doc;
      localStorage.setItem(CACHE_KEY, JSON.stringify(obj));
    } catch {
      // localStorage pode estar cheio; não é crítico
    }
  }
}
