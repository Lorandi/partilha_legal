export interface Herdeiro {
  id: string;
  nome: string;
  parentesco: string;
  falecido?: boolean;
  ascendenteId?: string | null;
  representaId?: string | null;
  comum?: boolean; // filho comum ao casal (relevante para Art. 1.832 CC)
  natureza?: 'BILATERAL' | 'UNILATERAL'; // apenas Irmão/Irmã
}

export interface Bem {
  id: string;
  descricao: string;
  tipo: string;
  valor: number;
  natureza: 'comum' | 'particular';
  ufItcmd?: string | null; // UF tributária específica — apenas Imóvel; outros tipos usam estadoItcmd do espólio
}

export interface Divida {
  id: string;
  descricao: string;
  valor: number;
}

export type RegimeBens =
  | 'comunhao_parcial'
  | 'comunhao_universal'
  | 'separacao_convencional'
  | 'separacao_obrigatoria';

export type NaturezaConjuge = 'MEACAO' | 'HERANCA';

export type OrigemAtribuicao = 'MANUAL' | 'TESTAMENTO';

export interface Atribuicao {
  bemId: string;
  herdeiroId: string;
  percentual: number;
  naturezaConjuge?: NaturezaConjuge;
  origem?: OrigemAtribuicao;
  itemTestamentoId?: string;
}

export type ModoItemTestamento = 'valor' | 'percentual';

export interface ItemTestamento {
  id?: string;
  herdeiroId: string;
  bemId?: string | null;
  modo?: ModoItemTestamento;
  valor: number;
  percentualBem?: number | null;
}

export interface Colacao {
  id: string;
  herdeiroId: string;
  descricao: string;
  valor: number;
}

export interface Reembolso {
  id: string;
  herdeiroId: string; // herdeiro credor (quem pagou e deve receber de volta)
  descricao: string;
  valor: number;
}

export interface Observacao {
  id: string;
  texto: string;
  resolvida: boolean;
}

export interface Espolio {
  id: string;
  userId?: string;
  nomeCalculo: string;
  nomeFalecido: string;
  dataFalecimento: string;
  temConjuge: boolean;
  regimeBens: RegimeBens | null;
  estadoItcmd: string | null;
  herdeiros: Herdeiro[];
  bens: Bem[];
  dividas: Divida[];
  itensTestamento: ItemTestamento[];
  colacoes: Colacao[];
  reembolsos: Reembolso[];
  atribuicoes: Atribuicao[];
  observacoes: Observacao[];
  disclaimerAceitoEm?: string; // ISO 8601 — ausência indica aceite pendente
  createdAt?: string;
  modifiedAt?: string;
}
