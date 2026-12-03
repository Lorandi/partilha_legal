/**
 * Fábricas de dados de teste — evitam repetição nos specs.
 */
import type { Bem, Colacao, Divida, Espolio, Herdeiro, ItemTestamento, Observacao, Reembolso } from './domain/entities/espolio.types';

let seq = 0;
function uid() { return `id-${++seq}`; }

export function criarEspolio(overrides: Partial<Espolio> = {}): Espolio {
  return {
    id: uid(),
    nomeCalculo: 'Teste',
    nomeFalecido: 'João Silva',
    dataFalecimento: '2024-01-01',
    temConjuge: false,
    regimeBens: null,
    estadoItcmd: null,
    herdeiros: [],
    bens: [],
    dividas: [],
    itensTestamento: [],
    colacoes: [],
    reembolsos: [],
    atribuicoes: [],
    observacoes: [],
    ...overrides
  };
}

export function filho(nome: string, overrides: Partial<Herdeiro> = {}): Herdeiro {
  return { id: uid(), nome, parentesco: 'Filho(a)', falecido: false, ascendenteId: null, representaId: null, comum: true, ...overrides };
}

export function neto(nome: string, overrides: Partial<Herdeiro> = {}): Herdeiro {
  return { id: uid(), nome, parentesco: 'Neto(a)', falecido: false, ascendenteId: null, representaId: null, comum: true, ...overrides };
}

export function sobrinho(nome: string, overrides: Partial<Herdeiro> = {}): Herdeiro {
  return { id: uid(), nome, parentesco: 'Sobrinho(a)', falecido: false, ascendenteId: null, representaId: null, comum: true, ...overrides };
}

export function outro(nome: string, overrides: Partial<Herdeiro> = {}): Herdeiro {
  return { id: uid(), nome, parentesco: 'Outro', falecido: false, ascendenteId: null, representaId: null, ...overrides };
}

export function irmao(nome: string, overrides: Partial<Herdeiro> = {}): Herdeiro {
  return {
    id: uid(),
    nome,
    parentesco: 'Irmão/Irmã',
    falecido: false,
    ascendenteId: null,
    representaId: null,
    natureza: 'BILATERAL',
    ...overrides
  };
}

export function tio(nome: string, overrides: Partial<Herdeiro> = {}): Herdeiro {
  return { id: uid(), nome, parentesco: 'Tio(a)', falecido: false, ascendenteId: null, representaId: null, ...overrides };
}

export function primo(nome: string, overrides: Partial<Herdeiro> = {}): Herdeiro {
  return { id: uid(), nome, parentesco: 'Primo(a)', falecido: false, ascendenteId: null, representaId: null, ...overrides };
}

export function conjuge(nome = 'Cônjuge'): Herdeiro {
  return { id: uid(), nome, parentesco: 'Cônjuge/Companheiro(a)', falecido: false, ascendenteId: null, representaId: null, comum: true };
}

export function pai(nome = 'Pai'): Herdeiro {
  return { id: uid(), nome, parentesco: 'Pai', falecido: false, ascendenteId: null, representaId: null };
}

export function mae(nome = 'Mãe'): Herdeiro {
  return { id: uid(), nome, parentesco: 'Mãe', falecido: false, ascendenteId: null, representaId: null };
}

export function avo(nome = 'Avô/Avó', overrides: Partial<Herdeiro> = {}): Herdeiro {
  return { id: uid(), nome, parentesco: 'Avô/Avó', falecido: false, ascendenteId: null, representaId: null, ...overrides };
}

export function bemComum(valor: number, id?: string): Bem {
  return { id: id ?? uid(), descricao: 'Bem', tipo: 'Imóvel', valor, natureza: 'comum' };
}

export function bemParticular(valor: number): Bem {
  return { id: uid(), descricao: 'Bem', tipo: 'Imóvel', valor, natureza: 'particular' };
}

export function divida(valor: number): Divida {
  return { id: uid(), descricao: 'Dívida', valor };
}

export function colacao(herdeiroId: string, valor: number): Colacao {
  return { id: uid(), herdeiroId, descricao: 'Doação', valor };
}

export function itemTestamento(herdeiroId: string, valor: number): ItemTestamento {
  return { herdeiroId, valor };
}

export function reembolso(herdeiroId: string, valor: number): Reembolso {
  return { id: uid(), herdeiroId, descricao: 'Despesa', valor };
}

export function observacao(texto: string, overrides: Partial<Observacao> = {}): Observacao {
  return { id: uid(), texto, resolvida: false, ...overrides };
}

/** Arredonda para 2 casas decimais — evita diff de ponto flutuante nos expects. */
export function r2(n: number) { return Math.round(n * 100) / 100; }
