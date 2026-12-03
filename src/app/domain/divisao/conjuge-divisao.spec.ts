import { describe, expect, it } from 'vitest';
import type { Atribuicao } from '../entities/espolio.types';
import {
  normalizarNatureza,
  chaveAtribuicao,
  ehConjuge,
  filtrarPorNatureza,
  consolidarPorBem
} from './conjuge-divisao';

describe('conjuge-divisao', () => {
  describe('normalizarNatureza', () => {
    it('retorna HERANCA quando natureza é undefined (fallback legado)', () => {
      expect(normalizarNatureza()).toBe('HERANCA');
    });

    it('retorna a natureza quando definida', () => {
      expect(normalizarNatureza('MEACAO')).toBe('MEACAO');
      expect(normalizarNatureza('HERANCA')).toBe('HERANCA');
    });
  });

  describe('chaveAtribuicao', () => {
    it('gera chave com natureza normalizada', () => {
      const a: Atribuicao = { bemId: 'b1', herdeiroId: 'h1', percentual: 50 };
      expect(chaveAtribuicao(a)).toBe('b1|h1|HERANCA');
    });

    it('distingue MEACAO de HERANCA na mesma chave base', () => {
      const meacao: Atribuicao = { bemId: 'b1', herdeiroId: 'h1', percentual: 50, naturezaConjuge: 'MEACAO' };
      const heranca: Atribuicao = { bemId: 'b1', herdeiroId: 'h1', percentual: 50, naturezaConjuge: 'HERANCA' };
      expect(chaveAtribuicao(meacao)).toBe('b1|h1|MEACAO');
      expect(chaveAtribuicao(heranca)).toBe('b1|h1|HERANCA');
      expect(chaveAtribuicao(meacao)).not.toBe(chaveAtribuicao(heranca));
    });

    it('legado sem naturezaConjuge gera mesma chave que HERANCA explícito', () => {
      const legado: Atribuicao = { bemId: 'b1', herdeiroId: 'h1', percentual: 50 };
      const explicita: Atribuicao = { bemId: 'b1', herdeiroId: 'h1', percentual: 50, naturezaConjuge: 'HERANCA' };
      expect(chaveAtribuicao(legado)).toBe(chaveAtribuicao(explicita));
    });
  });

  describe('ehConjuge', () => {
    it('retorna true para Cônjuge', () => {
      expect(ehConjuge('Cônjuge/Companheiro(a)')).toBe(true);
    });

    it('retorna false para outros parentescos', () => {
      expect(ehConjuge('Filho(a)')).toBe(false);
      expect(ehConjuge('Irmão/Irmã')).toBe(false);
      expect(ehConjuge('Pai')).toBe(false);
    });
  });

  describe('filtrarPorNatureza', () => {
    const atribuicoes: Atribuicao[] = [
      { bemId: 'b1', herdeiroId: 'c1', percentual: 50, naturezaConjuge: 'MEACAO' },
      { bemId: 'b1', herdeiroId: 'c1', percentual: 30, naturezaConjuge: 'HERANCA' },
      { bemId: 'b2', herdeiroId: 'c1', percentual: 100, naturezaConjuge: 'MEACAO' },
      { bemId: 'b1', herdeiroId: 'f1', percentual: 20 },
    ];

    it('filtra apenas MEACAO do cônjuge', () => {
      const r = filtrarPorNatureza(atribuicoes, 'c1', 'MEACAO');
      expect(r).toHaveLength(2);
      expect(r.every(a => a.naturezaConjuge === 'MEACAO')).toBe(true);
    });

    it('filtra apenas HERANCA do cônjuge', () => {
      const r = filtrarPorNatureza(atribuicoes, 'c1', 'HERANCA');
      expect(r).toHaveLength(1);
      expect(r[0].percentual).toBe(30);
    });

    it('inclui legado (sem naturezaConjuge) como HERANCA', () => {
      const comLegado = [...atribuicoes, { bemId: 'b3', herdeiroId: 'c1', percentual: 100 }];
      const r = filtrarPorNatureza(comLegado, 'c1', 'HERANCA');
      expect(r).toHaveLength(2);
      expect(r.some(a => a.bemId === 'b3')).toBe(true);
    });

    it('ignora herdeiros diferentes', () => {
      const r = filtrarPorNatureza(atribuicoes, 'f1', 'MEACAO');
      expect(r).toHaveLength(0);
    });
  });

  describe('consolidarPorBem', () => {
    it('soma MEACAO e HERANCA do mesmo bem', () => {
      const atribuicoes: Atribuicao[] = [
        { bemId: 'b1', herdeiroId: 'c1', percentual: 50, naturezaConjuge: 'MEACAO' },
        { bemId: 'b1', herdeiroId: 'c1', percentual: 30, naturezaConjuge: 'HERANCA' },
      ];
      const r = consolidarPorBem(atribuicoes, 'c1');
      expect(r).toHaveLength(1);
      expect(r[0].bemId).toBe('b1');
      expect(r[0].percentual).toBe(80);
    });

    it('preserva bens distintos como linhas separadas', () => {
      const atribuicoes: Atribuicao[] = [
        { bemId: 'b1', herdeiroId: 'c1', percentual: 100, naturezaConjuge: 'MEACAO' },
        { bemId: 'b2', herdeiroId: 'c1', percentual: 50, naturezaConjuge: 'HERANCA' },
      ];
      const r = consolidarPorBem(atribuicoes, 'c1');
      expect(r).toHaveLength(2);
    });

    it('remove naturezaConjuge da consolidação (linha unificada)', () => {
      const atribuicoes: Atribuicao[] = [
        { bemId: 'b1', herdeiroId: 'c1', percentual: 50, naturezaConjuge: 'MEACAO' },
        { bemId: 'b1', herdeiroId: 'c1', percentual: 30, naturezaConjuge: 'HERANCA' },
      ];
      const r = consolidarPorBem(atribuicoes, 'c1');
      expect(r[0].naturezaConjuge).toBeUndefined();
    });

    it('ignora herdeiros diferentes', () => {
      const atribuicoes: Atribuicao[] = [
        { bemId: 'b1', herdeiroId: 'c1', percentual: 50, naturezaConjuge: 'MEACAO' },
        { bemId: 'b1', herdeiroId: 'f1', percentual: 30 },
      ];
      const r = consolidarPorBem(atribuicoes, 'c1');
      expect(r).toHaveLength(1);
      expect(r[0].percentual).toBe(50);
    });
  });
});
