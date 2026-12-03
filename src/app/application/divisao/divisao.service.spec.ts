import { describe, it, expect, beforeEach } from 'vitest';
import { DivisaoService } from './divisao.service';

describe('DivisaoService', () => {
  let service: DivisaoService;

  beforeEach(() => { service = new DivisaoService(); });

  it('começa sem atribuições', () => {
    expect(service.temAtribuicoes()).toBe(false);
    expect(service.getAtribuicoes()).toEqual([]);
  });

  it('atribuir registra percentual', () => {
    service.atribuir('bem1', 'h1', 60);
    expect(service.getPercentualTotal('bem1')).toBe(60);
    expect(service.getPercentualDisponivel('bem1')).toBe(40);
  });

  it('atribuir o mesmo par bem+herdeiro faz merge (soma percentuais)', () => {
    service.atribuir('bem1', 'h1', 60);
    service.atribuir('bem1', 'h1', 40);
    expect(service.getPercentualTotal('bem1')).toBe(100);
    expect(service.getAtribuicoes()).toHaveLength(1);
  });

  it('atribuir em herdeiro sem atribuição prévia cria entrada com o percentual passado', () => {
    service.atribuir('bem1', 'h1', 60);
    expect(service.getPercentualTotal('bem1')).toBe(60);
    expect(service.getAtribuicoes()).toHaveLength(1);
  });

  it('merge: herdeiro com 30% + nova atribuição de 70% resulta em 100%', () => {
    service.atribuir('bem1', 'h1', 30);
    service.atribuir('bem1', 'h1', 70);
    expect(service.getPercentualTotal('bem1')).toBe(100);
    expect(service.isAtribuido('bem1')).toBe(true);
    expect(service.getAtribuicoes()).toHaveLength(1);
  });

  it('merge não afeta atribuição de outro herdeiro no mesmo bem', () => {
    service.atribuir('bem1', 'h1', 30);
    service.atribuir('bem1', 'h2', 50);
    service.atribuir('bem1', 'h1', 20);
    expect(service.getPercentualTotal('bem1')).toBe(100);
    const h1 = service.getAtribuicoes().find(a => a.herdeiroId === 'h1')!;
    expect(h1.percentual).toBe(50);
  });

  it('múltiplos herdeiros no mesmo bem acumulam corretamente', () => {
    service.atribuir('bem1', 'h1', 50);
    service.atribuir('bem1', 'h2', 30);
    expect(service.getPercentualTotal('bem1')).toBe(80);
    expect(service.getPercentualDisponivel('bem1')).toBe(20);
  });

  it('bem não atribuído tem 100% disponível', () => {
    expect(service.getPercentualDisponivel('bem-desconhecido')).toBe(100);
  });

  it('atribuir 0% sem existente não gera entrada', () => {
    service.atribuir('bem1', 'h1', 0);
    expect(service.getPercentualTotal('bem1')).toBe(0);
    expect(service.getAtribuicoes()).toHaveLength(0);
  });

  it('isAtribuido false enquanto total < 100', () => {
    service.atribuir('bem1', 'h1', 99);
    expect(service.isAtribuido('bem1')).toBe(false);
  });

  it('isAtribuido true quando total >= 100', () => {
    service.atribuir('bem1', 'h1', 60);
    service.atribuir('bem1', 'h2', 40);
    expect(service.isAtribuido('bem1')).toBe(true);
  });

  it('removerAtribuicao retira apenas o par especificado', () => {
    service.atribuir('bem1', 'h1', 50);
    service.atribuir('bem1', 'h2', 30);
    service.removerAtribuicao('bem1', 'h1');
    expect(service.getPercentualTotal('bem1')).toBe(30);
  });

  it('getAtribuicoesDoHerdeiro retorna apenas entradas daquele herdeiro', () => {
    service.atribuir('bem1', 'h1', 100);
    service.atribuir('bem2', 'h2', 50);
    service.atribuir('bem3', 'h1', 40);
    const atrH1 = service.getAtribuicoesDoHerdeiro('h1');
    expect(atrH1).toHaveLength(2);
    expect(atrH1.every(a => a.herdeiroId === 'h1')).toBe(true);
  });

  it('carregar inicializa a partir de dados salvos', () => {
    service.carregar([
      { bemId: 'b1', herdeiroId: 'h1', percentual: 60 },
      { bemId: 'b1', herdeiroId: 'h2', percentual: 40 },
    ]);
    expect(service.getPercentualTotal('b1')).toBe(100);
    expect(service.isAtribuido('b1')).toBe(true);
  });

  it('getAtribuicoes retorna cópia (não referência interna)', () => {
    service.atribuir('b1', 'h1', 50);
    const copia = service.getAtribuicoes();
    copia.push({ bemId: 'b2', herdeiroId: 'h2', percentual: 100 });
    expect(service.getAtribuicoes()).toHaveLength(1);
  });

  it('resetar limpa todas as atribuições', () => {
    service.atribuir('bem1', 'h1', 100);
    service.resetar();
    expect(service.temAtribuicoes()).toBe(false);
    expect(service.getAtribuicoes()).toEqual([]);
  });

  it('temAtribuicoes true após atribuição', () => {
    service.atribuir('b1', 'h1', 10);
    expect(service.temAtribuicoes()).toBe(true);
  });

  it('isAtribuido true quando frações somam 100 com resíduo float (1/3 + 2/3)', () => {
    const terco = 100 / 3;
    const doisTercos = (100 / 3) * 2;
    service.atribuir('b1', 'h1', terco);
    service.atribuir('b1', 'h2', doisTercos);
    expect(service.isAtribuido('b1')).toBe(true);
    expect(service.getPercentualDisponivel('b1')).toBe(0);
  });

  it('getPercentualTotal absorve resíduo binário de soma de terços', () => {
    service.atribuir('b1', 'h1', 100 / 3);
    service.atribuir('b1', 'h2', 100 / 3);
    service.atribuir('b1', 'h3', 100 / 3);
    expect(service.getPercentualTotal('b1')).toBeCloseTo(100, 9);
    expect(service.isAtribuido('b1')).toBe(true);
  });

  // ── T3: Chave tripla (bemId, herdeiroId, naturezaConjuge) ────────────────────────

  describe('chave tripla com naturezaConjuge', () => {
    it('atribuir sem naturezaConjuge define HERANCA como padrão', () => {
      service.atribuir('b1', 'h1', 60);
      const atr = service.getAtribuicoes()[0];
      expect(atr.naturezaConjuge).toBe('HERANCA');
    });

    it('mesmo (bem, herdeiro) com naturezas diferentes gera duas linhas', () => {
      service.atribuir('b1', 'conj1', 50, 'MEACAO');
      service.atribuir('b1', 'conj1', 30, 'HERANCA');
      const doConjuge = service.getAtribuicoesDoHerdeiro('conj1');
      expect(doConjuge).toHaveLength(2);
      expect(service.getPercentualTotal('b1')).toBe(80);
    });

    it('mescla linha existente quando mesma naturezaConjuge (soma percentuais)', () => {
      service.atribuir('b1', 'conj1', 30, 'MEACAO');
      service.atribuir('b1', 'conj1', 70, 'MEACAO');
      const meacao = service.getAtribuicoesDoHerdeiro('conj1', 'MEACAO');
      expect(meacao).toHaveLength(1);
      expect(meacao[0].percentual).toBe(100);
    });

    it('removerAtribuicao sem natureza remove todas as linhas do par', () => {
      service.atribuir('b1', 'conj1', 50, 'MEACAO');
      service.atribuir('b1', 'conj1', 30, 'HERANCA');
      service.removerAtribuicao('b1', 'conj1');
      expect(service.getAtribuicoesDoHerdeiro('conj1')).toHaveLength(0);
      expect(service.getPercentualTotal('b1')).toBe(0);
    });

    it('removerAtribuicao com natureza remove apenas a linha especificada', () => {
      service.atribuir('b1', 'conj1', 50, 'MEACAO');
      service.atribuir('b1', 'conj1', 30, 'HERANCA');
      service.removerAtribuicao('b1', 'conj1', 'MEACAO');
      expect(service.getAtribuicoesDoHerdeiro('conj1', 'MEACAO')).toHaveLength(0);
      expect(service.getAtribuicoesDoHerdeiro('conj1', 'HERANCA')).toHaveLength(1);
      expect(service.getPercentualTotal('b1')).toBe(30);
    });

    it('getAtribuicoesDoHerdeiro com natureza filtra corretamente', () => {
      service.atribuir('b1', 'conj1', 50, 'MEACAO');
      service.atribuir('b1', 'conj1', 30, 'HERANCA');
      service.atribuir('b2', 'conj1', 100, 'MEACAO');
      expect(service.getAtribuicoesDoHerdeiro('conj1', 'MEACAO')).toHaveLength(2);
      expect(service.getAtribuicoesDoHerdeiro('conj1', 'HERANCA')).toHaveLength(1);
    });

    it('getAtribuicoesDoHerdeiro sem natureza retorna todas (comportamento retroativo)', () => {
      service.atribuir('b1', 'conj1', 50, 'MEACAO');
      service.atribuir('b1', 'conj1', 30, 'HERANCA');
      expect(service.getAtribuicoesDoHerdeiro('conj1')).toHaveLength(2);
    });

    it('percentual total do bem soma todas as naturezas', () => {
      service.atribuir('b1', 'conj1', 50, 'MEACAO');
      service.atribuir('b1', 'conj1', 30, 'HERANCA');
      service.atribuir('b1', 'f1', 20);
      expect(service.getPercentualTotal('b1')).toBe(100);
      expect(service.isAtribuido('b1')).toBe(true);
    });

    it('legado (sem natureza) carregado via carregar() é tratado como HERANCA e mescla com nova atribuição', () => {
      service.carregar([
        { bemId: 'b1', herdeiroId: 'conj1', percentual: 40 },
      ]);
      service.atribuir('b1', 'conj1', 10, 'HERANCA');
      const heranca = service.getAtribuicoesDoHerdeiro('conj1', 'HERANCA');
      expect(heranca).toHaveLength(1);
      expect(heranca[0].percentual).toBe(50);
    });

    it('legado e nova atribuição com MEACAO coexistem no mesmo bem', () => {
      service.carregar([
        { bemId: 'b1', herdeiroId: 'conj1', percentual: 40 },
      ]);
      service.atribuir('b1', 'conj1', 60, 'MEACAO');
      expect(service.getAtribuicoesDoHerdeiro('conj1')).toHaveLength(2);
      expect(service.getPercentualTotal('b1')).toBe(100);
    });
  });

  // ── Origem TESTAMENTO ─────────────────────────────────────────────────────────

  describe('origem TESTAMENTO', () => {
    it('removerAtribuicao por padrao nao remove TESTAMENTO', () => {
      service.carregar([
        { bemId: 'b1', herdeiroId: 'h1', percentual: 40, origem: 'TESTAMENTO', itemTestamentoId: 'it-1' },
      ]);
      service.removerAtribuicao('b1', 'h1');
      expect(service.getAtribuicoes()).toHaveLength(1);
      expect(service.getAtribuicoes()[0].origem).toBe('TESTAMENTO');
    });

    it('resetar preserva atribuicoes TESTAMENTO e limpa manuais', () => {
      service.carregar([
        { bemId: 'b1', herdeiroId: 'h1', percentual: 40, origem: 'TESTAMENTO' },
      ]);
      service.atribuir('b1', 'h2', 30);
      service.resetar();
      const atr = service.getAtribuicoes();
      expect(atr).toHaveLength(1);
      expect(atr[0].origem).toBe('TESTAMENTO');
    });

    it('resetarTudo remove tudo incluindo TESTAMENTO', () => {
      service.carregar([
        { bemId: 'b1', herdeiroId: 'h1', percentual: 40, origem: 'TESTAMENTO' },
      ]);
      service.atribuir('b1', 'h2', 30);
      service.resetarTudo();
      expect(service.getAtribuicoes()).toHaveLength(0);
    });

    it('substituirAtribuicoesTestamentarias substitui apenas TESTAMENTO preservando MANUAL', () => {
      service.carregar([
        { bemId: 'b1', herdeiroId: 'h1', percentual: 40, origem: 'TESTAMENTO', itemTestamentoId: 'it-1' },
        { bemId: 'b1', herdeiroId: 'h2', percentual: 30, origem: 'MANUAL' },
      ]);
      service.substituirAtribuicoesTestamentarias([
        { bemId: 'b1', herdeiroId: 'h1', percentual: 20, origem: 'TESTAMENTO', itemTestamentoId: 'it-1' },
      ]);
      const atr = service.getAtribuicoes();
      expect(atr).toHaveLength(2);
      const manual = atr.find(a => a.herdeiroId === 'h2');
      const testa = atr.find(a => a.origem === 'TESTAMENTO');
      expect(manual?.percentual).toBe(30);
      expect(testa?.percentual).toBe(20);
    });

    it('getPercentualTotal soma MANUAL + TESTAMENTO', () => {
      service.carregar([
        { bemId: 'b1', herdeiroId: 'h1', percentual: 40, origem: 'TESTAMENTO' },
      ]);
      service.atribuir('b1', 'h2', 30);
      expect(service.getPercentualTotal('b1')).toBe(70);
      expect(service.getPercentualDisponivel('b1')).toBe(30);
    });

    it('atribuir nao mescla com TESTAMENTO de mesma chave', () => {
      service.carregar([
        { bemId: 'b1', herdeiroId: 'h1', percentual: 40, origem: 'TESTAMENTO' },
      ]);
      service.atribuir('b1', 'h1', 20);
      const atr = service.getAtribuicoes();
      // deve haver 2 linhas: uma TESTAMENTO e outra MANUAL
      expect(atr).toHaveLength(2);
      expect(service.getPercentualTotal('b1')).toBe(60);
    });

    it('removerAtribuicoesManuaisDoBem remove apenas MANUAL do bem indicado e preserva TESTAMENTO e outros bens', () => {
      service.carregar([
        { bemId: 'b1', herdeiroId: 'h1', percentual: 40, origem: 'MANUAL' as const },
        { bemId: 'b1', herdeiroId: 'h2', percentual: 60, origem: 'TESTAMENTO' as const, itemTestamentoId: 't1' },
        { bemId: 'b2', herdeiroId: 'h1', percentual: 100, origem: 'MANUAL' as const },
      ]);

      service.removerAtribuicoesManuaisDoBem('b1');

      const result = service.getAtribuicoes();
      expect(result).toHaveLength(2);
      expect(result.find(a => a.bemId === 'b1' && (a.origem ?? 'MANUAL') === 'TESTAMENTO')).toBeTruthy();
      expect(result.find(a => a.bemId === 'b2')).toBeTruthy();
      expect(result.find(a => a.bemId === 'b1' && (a.origem ?? 'MANUAL') === 'MANUAL')).toBeUndefined();
    });
  });
});
