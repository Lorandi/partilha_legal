import { describe, it, expect } from 'vitest';
import {
  calcularValorItemTestamento,
  calcularPercentualItemTestamento,
  listarAtribuicoesTestamentarias,
  getPercentualOcupadoPorBem,
  getSaldoDisponivelBem,
  consolidarItensTestamentoPorBemPessoa,
} from './testamento-bens';
import { bemComum, criarEspolio, filho, conjuge } from '../../test-helpers';
import type { Atribuicao, ItemTestamento } from '../entities/espolio.types';

describe('calcularValorItemTestamento', () => {
  it('item por percentual recalcula valor pelo bem', () => {
    const bem = bemComum(200_000, 'bem-1');
    const item: ItemTestamento = {
      id: 'it-1',
      herdeiroId: 'h-1',
      bemId: 'bem-1',
      modo: 'percentual',
      percentualBem: 25,
      valor: 0,
    };
    expect(calcularValorItemTestamento(item, [bem])).toBe(50_000);
  });

  it('item por valor retorna o valor informado', () => {
    const bem = bemComum(200_000, 'bem-1');
    const item: ItemTestamento = {
      id: 'it-1',
      herdeiroId: 'h-1',
      bemId: 'bem-1',
      modo: 'valor',
      valor: 30_000,
    };
    expect(calcularValorItemTestamento(item, [bem])).toBe(30_000);
  });

  it('item legado sem bemId retorna valor direto', () => {
    const item: ItemTestamento = { herdeiroId: 'h-1', valor: 10_000 };
    expect(calcularValorItemTestamento(item, [])).toBe(10_000);
  });
});

describe('calcularPercentualItemTestamento', () => {
  it('item por percentual retorna percentualBem', () => {
    const bem = bemComum(100_000, 'bem-1');
    const item: ItemTestamento = {
      id: 'it-1',
      herdeiroId: 'h-1',
      bemId: 'bem-1',
      modo: 'percentual',
      percentualBem: 40,
      valor: 0,
    };
    expect(calcularPercentualItemTestamento(item, [bem])).toBe(40);
  });

  it('item por valor deriva percentual do bem', () => {
    const bem = bemComum(200_000, 'bem-1');
    const item: ItemTestamento = {
      id: 'it-1',
      herdeiroId: 'h-1',
      bemId: 'bem-1',
      modo: 'valor',
      valor: 50_000,
    };
    expect(calcularPercentualItemTestamento(item, [bem])).toBe(25);
  });

  it('item legado sem bemId retorna 0', () => {
    const item: ItemTestamento = { herdeiroId: 'h-1', valor: 5_000 };
    expect(calcularPercentualItemTestamento(item, [])).toBe(0);
  });
});

describe('listarAtribuicoesTestamentarias', () => {
  it('item legado sem bem nao gera atribuicao travada', () => {
    const h = filho('Ana', { id: 'h-1' });
    const espolio = criarEspolio({
      herdeiros: [h],
      bens: [],
      itensTestamento: [{ herdeiroId: 'h-1', valor: 5_000 }],
    });
    expect(listarAtribuicoesTestamentarias(espolio)).toHaveLength(0);
  });

  it('item sem id nao gera atribuicao travada', () => {
    const h = filho('Ana', { id: 'h-1' });
    const bem = bemComum(100_000, 'bem-1');
    const espolio = criarEspolio({
      herdeiros: [h],
      bens: [bem],
      itensTestamento: [
        { herdeiroId: 'h-1', bemId: 'bem-1', modo: 'valor', valor: 10_000 },
      ],
    });
    expect(listarAtribuicoesTestamentarias(espolio)).toHaveLength(0);
  });

  it('item com bemId valido gera Atribuicao TESTAMENTO', () => {
    const h = filho('Ana', { id: 'h-1' });
    const bem = bemComum(100_000, 'bem-1');
    const espolio = criarEspolio({
      herdeiros: [h],
      bens: [bem],
      itensTestamento: [
        {
          id: 'it-1',
          herdeiroId: 'h-1',
          bemId: 'bem-1',
          modo: 'valor',
          valor: 20_000,
        },
      ],
    });
    const atribuicoes = listarAtribuicoesTestamentarias(espolio);
    expect(atribuicoes).toHaveLength(1);
    expect(atribuicoes[0].origem).toBe('TESTAMENTO');
    expect(atribuicoes[0].percentual).toBe(20);
    expect(atribuicoes[0].itemTestamentoId).toBe('it-1');
  });

  it('testamento do conjuge vira HERANCA', () => {
    const c = conjuge('Cônjuge');
    c.id = 'conj-1';
    const bem = bemComum(100_000, 'bem-1');
    const espolio = criarEspolio({
      herdeiros: [c],
      bens: [bem],
      itensTestamento: [
        {
          id: 'it-conj',
          herdeiroId: 'conj-1',
          bemId: 'bem-1',
          modo: 'percentual',
          percentualBem: 30,
          valor: 0,
        },
      ],
    });
    const atribuicoes = listarAtribuicoesTestamentarias(espolio);
    expect(atribuicoes[0].naturezaConjuge).toBe('HERANCA');
  });

  it('herdeiro falecido nao gera atribuicao', () => {
    const h = filho('Morto', { id: 'h-mort', falecido: true });
    const bem = bemComum(100_000, 'bem-1');
    const espolio = criarEspolio({
      herdeiros: [h],
      bens: [bem],
      itensTestamento: [
        {
          id: 'it-1',
          herdeiroId: 'h-mort',
          bemId: 'bem-1',
          modo: 'valor',
          valor: 10_000,
        },
      ],
    });
    expect(listarAtribuicoesTestamentarias(espolio)).toHaveLength(0);
  });

  it('bem inexistente nao gera atribuicao', () => {
    const h = filho('Ana', { id: 'h-1' });
    const espolio = criarEspolio({
      herdeiros: [h],
      bens: [],
      itensTestamento: [
        {
          id: 'it-1',
          herdeiroId: 'h-1',
          bemId: 'bem-inexistente',
          modo: 'valor',
          valor: 5_000,
        },
      ],
    });
    expect(listarAtribuicoesTestamentarias(espolio)).toHaveLength(0);
  });
});

describe('getPercentualOcupadoPorBem', () => {
  it('soma percentuais de todas as atribuicoes do bem', () => {
    const atribuicoes: Atribuicao[] = [
      { bemId: 'bem-1', herdeiroId: 'h-1', percentual: 30, origem: 'MANUAL' },
      { bemId: 'bem-1', herdeiroId: 'h-2', percentual: 40, origem: 'TESTAMENTO', itemTestamentoId: 'it-1' },
      { bemId: 'bem-2', herdeiroId: 'h-1', percentual: 20, origem: 'MANUAL' },
    ];
    expect(getPercentualOcupadoPorBem(atribuicoes, 'bem-1')).toBe(70);
  });

  it('ignora item com itemTestamentoId especificado', () => {
    const atribuicoes: Atribuicao[] = [
      { bemId: 'bem-1', herdeiroId: 'h-1', percentual: 30, origem: 'MANUAL' },
      { bemId: 'bem-1', herdeiroId: 'h-2', percentual: 40, origem: 'TESTAMENTO', itemTestamentoId: 'it-1' },
    ];
    expect(getPercentualOcupadoPorBem(atribuicoes, 'bem-1', 'it-1')).toBe(30);
  });
});

describe('getSaldoDisponivelBem', () => {
  it('saldo remanescente por bem considera manual + testamento', () => {
    const espolio = criarEspolio({ bens: [bemComum(100_000, 'bem-1')] });
    const atribuicoes: Atribuicao[] = [
      { bemId: 'bem-1', herdeiroId: 'h-1', percentual: 30, origem: 'MANUAL' },
      { bemId: 'bem-1', herdeiroId: 'h-2', percentual: 40, origem: 'TESTAMENTO', itemTestamentoId: 'it-1' },
    ];
    expect(getSaldoDisponivelBem(atribuicoes, 'bem-1')).toBe(30);
  });

  it('saldo nao fica negativo', () => {
    const espolio = criarEspolio({ bens: [bemComum(100_000, 'bem-1')] });
    const atribuicoes: Atribuicao[] = [
      { bemId: 'bem-1', herdeiroId: 'h-1', percentual: 110, origem: 'MANUAL' },
    ];
    expect(getSaldoDisponivelBem(atribuicoes, 'bem-1')).toBe(0);
  });
});

describe('consolidarItensTestamentoPorBemPessoa', () => {
  it('duplicidade mesmo bem + mesma pessoa por valor: ultimo vence', () => {
    const itens: ItemTestamento[] = [
      { id: 'it-1', herdeiroId: 'h-1', bemId: 'bem-1', modo: 'valor', valor: 30_000 },
      { id: 'it-2', herdeiroId: 'h-1', bemId: 'bem-1', modo: 'valor', valor: 50_000 },
    ];
    const resultado = consolidarItensTestamentoPorBemPessoa(itens);
    expect(resultado).toHaveLength(1);
    expect(resultado[0].valor).toBe(50_000);
    expect(resultado[0].id).toBe('it-2');
  });

  it('duplicidade mesmo bem + mesma pessoa alternando valor/percentual: ultimo vence', () => {
    const itens: ItemTestamento[] = [
      { id: 'it-1', herdeiroId: 'h-1', bemId: 'bem-1', modo: 'valor', valor: 20_000 },
      { id: 'it-2', herdeiroId: 'h-1', bemId: 'bem-1', modo: 'percentual', percentualBem: 30, valor: 30_000 },
    ];
    const resultado = consolidarItensTestamentoPorBemPessoa(itens);
    expect(resultado).toHaveLength(1);
    expect(resultado[0].modo).toBe('percentual');
    expect(resultado[0].percentualBem).toBe(30);
  });

  it('mesmo bem + pessoas diferentes coexistem', () => {
    const itens: ItemTestamento[] = [
      { id: 'it-1', herdeiroId: 'h-1', bemId: 'bem-1', modo: 'valor', valor: 30_000 },
      { id: 'it-2', herdeiroId: 'h-2', bemId: 'bem-1', modo: 'valor', valor: 20_000 },
    ];
    const resultado = consolidarItensTestamentoPorBemPessoa(itens);
    expect(resultado).toHaveLength(2);
  });

  it('mesma pessoa + bens diferentes coexistem', () => {
    const itens: ItemTestamento[] = [
      { id: 'it-1', herdeiroId: 'h-1', bemId: 'bem-1', modo: 'valor', valor: 30_000 },
      { id: 'it-2', herdeiroId: 'h-1', bemId: 'bem-2', modo: 'valor', valor: 20_000 },
    ];
    const resultado = consolidarItensTestamentoPorBemPessoa(itens);
    expect(resultado).toHaveLength(2);
  });

  it('item sem bemId e preservado e nao participa da chave', () => {
    const itens: ItemTestamento[] = [
      { id: 'it-1', herdeiroId: 'h-1', valor: 10_000 },
      { id: 'it-2', herdeiroId: 'h-1', bemId: 'bem-1', modo: 'valor', valor: 30_000 },
    ];
    const resultado = consolidarItensTestamentoPorBemPessoa(itens);
    expect(resultado).toHaveLength(2);
    expect(resultado[0].bemId).toBeUndefined();
    expect(resultado[1].bemId).toBe('bem-1');
  });

  it('duplicidade com item intermediario preserva ordem da ultima ocorrencia', () => {
    const itens: ItemTestamento[] = [
      { id: 'it-1', herdeiroId: 'h-1', bemId: 'bem-1', modo: 'percentual', percentualBem: 30, valor: 30_000 },
      { id: 'it-2', herdeiroId: 'h-2', bemId: 'bem-1', modo: 'percentual', percentualBem: 60, valor: 60_000 },
      { id: 'it-3', herdeiroId: 'h-1', bemId: 'bem-1', modo: 'percentual', percentualBem: 50, valor: 50_000 },
    ];
    const resultado = consolidarItensTestamentoPorBemPessoa(itens);
    expect(resultado).toHaveLength(2);
    expect(resultado[0].id).toBe('it-2');
    expect(resultado[1].id).toBe('it-3');
  });
});
