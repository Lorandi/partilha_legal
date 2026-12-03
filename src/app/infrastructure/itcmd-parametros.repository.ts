import { Injectable } from '@angular/core';
import { normalizarTipoRegraItcmd } from '../domain/itcmd/itcmd-tipo';
import type { RegraITCMD } from '../domain/itcmd/itcmd-regras';
import type { RegraItcmdResumo } from '../domain/itcmd/itcmd-regras-resumo';
import type { ItcmdParametroFirestore, ItcmdParametrosPort } from '../domain/itcmd/itcmd-parametros.port';
import { validarDocumentoItcmd } from '../domain/itcmd/itcmd-parametros.port';
import { ITCMD_PARAMETROS_VERSIONADOS } from '../domain/itcmd/itcmd-parametros.data';

export const UFS_OBRIGATORIAS = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA',
  'MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN',
  'RS','RO','RR','SC','SP','SE','TO'
] as const;

const UFS_SET = new Set<string>(UFS_OBRIGATORIAS);
const PREFIXO = '[ItcmdParametros]';
const CACHE_KEY = 'itcmd_parametros_cache_v1';

/** Valida o conjunto completo de parâmetros; lança Error claro em qualquer violação. */
export function validarConjuntoItcmd(documentos: Readonly<Record<string, ItcmdParametroFirestore>>): void {
  const ufs = Object.keys(documentos);
  for (const uf of UFS_OBRIGATORIAS) {
    if (!(uf in documentos)) {
      throw new Error(`${PREFIXO} UF obrigatória ausente: ${uf}`);
    }
  }
  for (const uf of ufs) {
    if (!UFS_SET.has(uf)) {
      throw new Error(`${PREFIXO} UF '${uf}' fora do conjunto canônico de 27 UFs`);
    }
  }
  if (ufs.length !== UFS_OBRIGATORIAS.length) {
    throw new Error(`${PREFIXO} Conjunto com cardinalidade inválida: ${ufs.length} documentos, esperado ${UFS_OBRIGATORIAS.length}`);
  }
  for (const uf of ufs) {
    const doc = documentos[uf];
    if (doc.uf !== uf) {
      throw new Error(`${PREFIXO} chave '${uf}' diverge do campo uf interno '${doc.uf}'`);
    }
    validarDocumentoItcmd(uf, doc, PREFIXO);
  }
}

/** Parâmetros de ITCMD com base versionada e atualização remota pelo painel administrativo. */
@Injectable({ providedIn: 'root' })
export class ItcmdParametrosRepository implements ItcmdParametrosPort {

  private cache = new Map<string, RegraITCMD>();
  private cacheResumo: RegraItcmdResumo[] | null = null;
  private documentos = new Map<string, ItcmdParametroFirestore>();

  constructor() {
    this.aplicarRegistro(ITCMD_PARAMETROS_VERSIONADOS);
    const cacheLocal = this.lerCacheLocal();
    if (cacheLocal) this.aplicarDocumentos(cacheLocal);
  }

  sincronizarCache(documentos: Map<string, ItcmdParametroFirestore>): void {
    this.validarMapa(documentos);
    this.aplicarDocumentos(documentos);
    this.salvarCacheLocal(documentos);
  }

  listarDocumentos(): ItcmdParametroFirestore[] {
    return [...this.documentos.values()].map(documento => structuredClone(documento));
  }

  estaCarregado(): boolean {
    return this.cache.size === UFS_OBRIGATORIAS.length;
  }

  obterRegra(uf: string | null | undefined): RegraITCMD | null {
    if (!uf) return null;
    return this.cache.get(uf) ?? null;
  }

  listarResumo(): RegraItcmdResumo[] {
    if (this.cacheResumo) return this.cacheResumo;
    this.cacheResumo = [...this.documentos.keys()]
      .sort()
      .map((uf) => {
        const doc = this.documentos.get(uf)!;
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

  private aplicarRegistro(documentos: Readonly<Record<string, ItcmdParametroFirestore>>): void {
    validarConjuntoItcmd(documentos);
    this.aplicarDocumentos(new Map(Object.entries(documentos)));
  }

  private aplicarDocumentos(documentos: Map<string, ItcmdParametroFirestore>): void {
    this.cache.clear();
    this.cacheResumo = null;
    this.documentos.clear();
    for (const [uf, documento] of documentos) {
      this.documentos.set(uf, documento);
      this.cache.set(uf, this.mapearRegra(documento));
    }
  }

  private validarMapa(documentos: Map<string, ItcmdParametroFirestore>): void {
    validarConjuntoItcmd(Object.fromEntries(documentos));
  }

  private lerCacheLocal(): Map<string, ItcmdParametroFirestore> | null {
    try {
      const bruto = localStorage.getItem(CACHE_KEY);
      if (!bruto) return null;
      const mapa = new Map(Object.entries(JSON.parse(bruto) as Record<string, ItcmdParametroFirestore>));
      this.validarMapa(mapa);
      return mapa;
    } catch {
      return null;
    }
  }

  private salvarCacheLocal(documentos: Map<string, ItcmdParametroFirestore>): void {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(documentos)));
    } catch {
      // Falha de armazenamento local não impede o uso da configuração em memória.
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
}
