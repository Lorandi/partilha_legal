import { InjectionToken } from '@angular/core';
import type { RegraITCMD } from './itcmd-regras';
import type { RegraItcmdResumo } from './itcmd-regras-resumo';

export type StatusIndexadorItcmd = 'oficial' | 'ultimo-conhecido';

export interface ItcmdParametrosPort {
  estaCarregado(): boolean;
  obterRegra(uf: string | null | undefined): RegraITCMD | null;
  listarResumo(): RegraItcmdResumo[];
}

export const ITCMD_PARAMETROS = new InjectionToken<ItcmdParametrosPort>('ItcmdParametrosPort');

/**
 * Shape de um parâmetro de ITCMD por UF. O nome histórico foi preservado: o mesmo shape
 * agora representa o parâmetro versionado em itcmd-parametros.data.ts.
 */
export interface ItcmdParametroFirestore {
  uf: string;
  tipo: 'flat' | 'progressivo gradual' | 'progressivo simples';
  aliquotaFlat: number | null;
  faixas: Array<{ limite: number | null; aliquota: number }>;
  indexador: null | {
    nome: string;
    valor: number;
    vigencia: string;
    status: 'oficial' | 'ultimo-conhecido';
    fonte: string;
    observacao?: string;
  };
  updatedAt?: unknown;
  updatedBy?: string;
}

export const TIPOS_CANONICOS_ITCMD = new Set<string>(['flat', 'progressivo gradual', 'progressivo simples']);

export const STATUS_CANONICOS_INDEXADOR_ITCMD = new Set<string>(['oficial', 'ultimo-conhecido']);

/** Valida as invariantes canônicas de um documento ItcmdParametroFirestore.
 *  Lança Error com prefixo se alguma regra for violada. */
export function validarDocumentoItcmd(uf: string, doc: ItcmdParametroFirestore, prefixo: string): void {
  if (!TIPOS_CANONICOS_ITCMD.has(doc.tipo)) {
    throw new Error(`${prefixo} UF ${uf}: tipo '${doc.tipo}' não pertence ao contrato canônico`);
  }
  if (doc.tipo === 'flat') {
    if (doc.aliquotaFlat == null || doc.aliquotaFlat < 0 || !Number.isFinite(doc.aliquotaFlat)) {
      throw new Error(`${prefixo} UF ${uf}: tipo 'flat' exige aliquotaFlat válida (>= 0)`);
    }
    if (doc.faixas && doc.faixas.length > 0) {
      throw new Error(`${prefixo} UF ${uf}: tipo 'flat' não deve ter faixas`);
    }
  }
  if (doc.tipo === 'progressivo gradual' || doc.tipo === 'progressivo simples') {
    if (!doc.faixas || doc.faixas.length === 0) {
      throw new Error(`${prefixo} UF ${uf}: tipo '${doc.tipo}' exige ao menos 1 faixa`);
    }
    for (const faixa of doc.faixas) {
      if (faixa.aliquota < 0 || !Number.isFinite(faixa.aliquota)) {
        throw new Error(`${prefixo} UF ${uf}: aliquota de faixa deve ser >= 0`);
      }
      if (faixa.limite !== null && (faixa.limite <= 0 || !Number.isFinite(faixa.limite))) {
        throw new Error(`${prefixo} UF ${uf}: limite de faixa deve ser > 0 ou null`);
      }
    }
    for (let i = 0; i < doc.faixas.length - 1; i++) {
      if (doc.faixas[i].limite === null) {
        throw new Error(`${prefixo} UF ${uf}: somente a última faixa pode ter limite = null`);
      }
    }
    for (let i = 0; i < doc.faixas.length - 1; i++) {
      const limiteAtual = doc.faixas[i].limite as number;
      const limiteProximo = doc.faixas[i + 1].limite;
      if (limiteProximo !== null && limiteProximo <= limiteAtual) {
        throw new Error(`${prefixo} UF ${uf}: faixas devem ter limites em ordem estritamente crescente`);
      }
    }
  }
  if (doc.indexador) {
    const { nome, valor, vigencia, status, fonte, observacao } = doc.indexador;
    if (!nome?.trim() || valor == null || !vigencia?.trim() || !status || !fonte?.trim()) {
      throw new Error(`${prefixo} UF ${uf}: indexador exige nome, valor, vigencia, status e fonte`);
    }
    // 30 = TEXTO_CURTO, 500 = TEXTO_LONGO — espelha os limites aplicados pela UI
    if (nome.length > 30) {
      throw new Error(`${prefixo} UF ${uf}: indexador.nome excede 30 caracteres`);
    }
    if (vigencia.length > 30) {
      throw new Error(`${prefixo} UF ${uf}: indexador.vigencia excede 30 caracteres`);
    }
    if (fonte.length > 500) {
      throw new Error(`${prefixo} UF ${uf}: indexador.fonte excede 500 caracteres`);
    }
    if (observacao !== undefined && observacao.length > 500) {
      throw new Error(`${prefixo} UF ${uf}: indexador.observacao excede 500 caracteres`);
    }
    if (!STATUS_CANONICOS_INDEXADOR_ITCMD.has(status)) {
      throw new Error(`${prefixo} UF ${uf}: indexador.status '${status}' não pertence ao contrato canônico`);
    }
    if (valor < 0 || !Number.isFinite(valor)) {
      throw new Error(`${prefixo} UF ${uf}: indexador.valor deve ser >= 0`);
    }
  }
}
