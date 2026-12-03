import { describe, expect, it } from 'vitest';
import { calcularItcmd } from './itcmd-regras';
import type { RegraITCMD, RegraITCMDEntrada } from './itcmd-regras';

describe('calcularItcmd', () => {
  describe('base <= 0', () => {
    it('retorna zero para base negativa', () => {
      const regra: RegraITCMD = { tipo: 'flat', aliquota: 4 };
      expect(calcularItcmd(-1, regra)).toEqual({ total: 0, faixas: [], efetivo: 0 });
    });

    it('retorna zero para base zero', () => {
      const regra: RegraITCMD = { tipo: 'flat', aliquota: 4 };
      expect(calcularItcmd(0, regra)).toEqual({ total: 0, faixas: [], efetivo: 0 });
    });
  });

  describe('tipo flat', () => {
    it('aplica alíquota única sobre o total', () => {
      const regra: RegraITCMD = { tipo: 'flat', aliquota: 4 };
      const resultado = calcularItcmd(100_000, regra);

      expect(resultado.total).toBeCloseTo(4_000);
      expect(resultado.efetivo).toBe(4);
      expect(resultado.faixas).toHaveLength(1);
      expect(resultado.faixas[0]).toEqual({ aliquota: 4, parcela: 100_000, valor: 4_000 });
    });

    it('usa alíquota 0 quando ausente', () => {
      const regra: RegraITCMD = { tipo: 'flat' };
      const resultado = calcularItcmd(50_000, regra);

      expect(resultado.total).toBe(0);
      expect(resultado.efetivo).toBe(0);
    });
  });

  describe('tipo progressivo simples', () => {
    it('usa multiplicador 1 quando valorIndexador está ausente (limites já em R$)', () => {
      const regra: RegraITCMD = {
        tipo: 'progressivo simples',
        faixas: [{ limite: 1_000, aliquota: 3 }, { limite: null, aliquota: 6 }]
      };
      const resultado = calcularItcmd(500, regra);
      expect(resultado.efetivo).toBe(3);
      expect(resultado.total).toBeCloseTo(15);
    });

    const regra: RegraITCMD = {
      tipo: 'progressivo simples',
      valorIndexador: 1,
      faixas: [
        { limite: 1_000, aliquota: 0 },
        { limite: 5_000, aliquota: 3 },
        { limite: null,  aliquota: 6 }
      ]
    };

    it('aplica alíquota da faixa sobre o valor total — faixa isenta', () => {
      const resultado = calcularItcmd(800, regra);
      expect(resultado.total).toBe(0);
      expect(resultado.efetivo).toBe(0);
    });

    it('aplica alíquota da faixa sobre o valor total — faixa intermediária', () => {
      const resultado = calcularItcmd(3_000, regra);
      expect(resultado.total).toBeCloseTo(90);
      expect(resultado.efetivo).toBe(3);
    });

    it('aplica alíquota da última faixa (sem limite) sobre o valor total', () => {
      const resultado = calcularItcmd(10_000, regra);
      expect(resultado.total).toBeCloseTo(600);
      expect(resultado.efetivo).toBe(6);
    });
  });

  describe('tipo progressivo gradual', () => {
    it('usa multiplicador 1 quando valorIndexador está ausente (limites já em R$)', () => {
      const regra: RegraITCMD = {
        tipo: 'progressivo gradual',
        faixas: [{ limite: 1_000, aliquota: 3 }, { limite: null, aliquota: 5 }]
      };
      const resultado = calcularItcmd(600, regra);
      expect(resultado.total).toBeCloseTo(18);
      expect(resultado.faixas).toHaveLength(1);
    });

    const regra: RegraITCMD = {
      tipo: 'progressivo gradual',
      valorIndexador: 1,
      faixas: [
        { limite: 1_000, aliquota: 3 },
        { limite: null,  aliquota: 5 }
      ]
    };

    it('tributa apenas a parcela da primeira faixa quando base cabe nela', () => {
      const resultado = calcularItcmd(600, regra);

      expect(resultado.total).toBeCloseTo(18);
      expect(resultado.faixas).toHaveLength(1);
      expect(resultado.faixas[0]).toEqual({ aliquota: 3, parcela: 600, valor: 18 });
      expect(resultado.efetivo).toBeCloseTo(3);
    });

    it('tributa marginalmente quando base ultrapassa a primeira faixa', () => {
      const resultado = calcularItcmd(1_500, regra);

      expect(resultado.faixas).toHaveLength(2);
      expect(resultado.faixas[0]).toEqual({ aliquota: 3, parcela: 1_000, valor: 30 });
      expect(resultado.faixas[1]).toEqual({ aliquota: 5, parcela: 500,   valor: 25 });
      expect(resultado.total).toBeCloseTo(55);
      expect(resultado.efetivo).toBeCloseTo((55 / 1_500) * 100);
    });

    it('não tributa faixas superiores quando base é exatamente o limite da primeira', () => {
      const resultado = calcularItcmd(1_000, regra);

      expect(resultado.faixas).toHaveLength(1);
      expect(resultado.total).toBeCloseTo(30);
    });

    it('progressivo gradual com indexador: limites escalam pelo valorIndexador', () => {
      const regraComIdx: RegraITCMD = {
        tipo: 'progressivo gradual',
        valorIndexador: 10,
        faixas: [
          { limite: 100, aliquota: 0 },  // isenção até 1.000 R$
          { limite: null, aliquota: 4 }
        ]
      };
      const resultado = calcularItcmd(1_500, regraComIdx);
      // faixa 0: 0 a 1.000 → 0
      // faixa 4%: 1.000 a 1.500 = 500 → 20
      expect(resultado.total).toBeCloseTo(20);
      expect(resultado.faixas).toHaveLength(2);
    });
  });

  describe('compatibilidade legada', () => {
    it('tipo escalonado é calculado como progressivo simples', () => {
      const regra: RegraITCMDEntrada = {
        tipo: 'escalonado',
        valorIndexador: 1,
        faixas: [
          { limite: 5_000, aliquota: 3 },
          { limite: null,  aliquota: 6 }
        ]
      };
      const resultado = calcularItcmd(3_000, regra);
      expect(resultado.total).toBeCloseTo(90);
      expect(resultado.efetivo).toBe(3);
      expect(resultado.faixas).toHaveLength(1);
    });

    it('tipo progressivo é calculado como progressivo gradual', () => {
      const regra: RegraITCMDEntrada = {
        tipo: 'progressivo',
        valorIndexador: 1,
        faixas: [
          { limite: 1_000, aliquota: 3 },
          { limite: null,  aliquota: 5 }
        ]
      };
      const resultado = calcularItcmd(1_500, regra);
      expect(resultado.faixas).toHaveLength(2);
      expect(resultado.total).toBeCloseTo(55);
      expect(resultado.efetivo).toBeCloseTo((55 / 1_500) * 100);
    });
  });
});
