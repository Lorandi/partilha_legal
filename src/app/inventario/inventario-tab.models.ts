import type { Atribuicao, Bem, Colacao, Divida, Herdeiro, ItemTestamento, NaturezaConjuge, OrigemAtribuicao, Reembolso } from '../domain/entities/espolio.types';

export interface ItemHerdeiro {
  bem: Bem;
  percentual: number;
  valorParcela: number;
  origem?: OrigemAtribuicao;
  itemTestamentoId?: string;
}

export type OrigemDragDivisao = 'disponivel' | 'atribuicao';

export interface DragDivisaoPayload {
  origem: OrigemDragDivisao;
  bemId: string;
  entidadeIdOriginal?: string | null;
  percentualOriginal?: number;
}

export interface PendingAtribuicao {
  bemId: string;
  origem: 'clique' | 'drop';
  entidadeId: string | null;
  herdeiroId: string | null;
  maxPercentual: number;
  naturezaConjuge?: NaturezaConjuge;
  isEditing?: boolean;
  entidadeIdOriginal?: string | null;
}

export type TipoEntidade = 'HERDEIRO' | 'CONJUGE_MEACAO' | 'CONJUGE_HERANCA';

export interface EntidadeDivisao {
  entidadeId: string;
  herdeiroId: string;
  rotuloExibicao: string;
  tipoEntidade: TipoEntidade;
  parentesco: string;
  naturezaConjuge?: NaturezaConjuge;
}

export interface DivisaoTabHelpers {
  getBensDisponiveis(): Bem[];
  getBemPorId(bemId: string): Bem | undefined;
  getItensDaEntidade(entidadeId: string): ItemHerdeiro[];
  getTotalRecebidoEntidade(entidadeId: string): number;
  getTornaDividas(): number;
  getValorDevidoEntidade(entidadeId: string): number;
  getValorTestamentoEntidade(entidadeId: string): number;
  getMeacaoEntidade(entidadeId: string): number;
  getValorLegitimaEntidade(entidadeId: string): number;
  getTornaEntidade(entidadeId: string): number;
  getPercentualDisponivel(bemId: string): number;
  getPercentualTotal(bemId: string): number;
}

export interface EditarBemPayload {
  id: string;
  descricao: string;
  tipo: string;
  valor: number;
  natureza: 'comum' | 'particular';
  ufItcmd?: string | null;
}

export interface EditarTestamentoPayload {
  item: ItemTestamento;
}

export type RemoverItemPayload = { bemId: string; herdeiroId: string; naturezaConjuge?: NaturezaConjuge };
export type EditarDividaPayload = Divida;
export type EditarColacaoPayload = Colacao;
export type EditarReembolsoPayload = Reembolso;
export type EditarHerdeiroPayload = Herdeiro;
export type ItemTestamentoPayload = ItemTestamento;
