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

/** Parâmetros de ITCMD servidos exclusivamente a partir do conjunto versionado no bundle. */
@Injectable({ providedIn: 'root' })
export class ItcmdParametrosRepository implements ItcmdParametrosPort {

  private cache = new Map<string, RegraITCMD>();
  private cacheResumo: RegraItcmdResumo[] | null = null;
  private documentos = new Map<string, ItcmdParametroFirestore>();

  constructor() {
    validarConjuntoItcmd(ITCMD_PARAMETROS_VERSIONADOS);
    for (const [uf, doc] of Object.entries<ItcmdParametroFirestore>(ITCMD_PARAMETROS_VERSIONADOS)) {
      this.documentos.set(uf, doc);
      this.cache.set(uf, this.mapearRegra(doc));
    }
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
