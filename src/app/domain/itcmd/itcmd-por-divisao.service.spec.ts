import { describe, it, expect, beforeEach } from 'vitest';
import { runInInjectionContext, EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { ItcmdPorDivisaoService } from './itcmd-por-divisao.service';
import { CalculoService } from '../calculo/calculo.service';
import type { Atribuicao, Bem, Espolio } from '../entities/espolio.types';
import { criarEspolio, filho, conjuge as _conjuge, bemComum, r2 } from '../../test-helpers';
import { ITCMD_PARAMETROS } from './itcmd-parametros.port';
import type { ItcmdParametrosPort } from './itcmd-parametros.port';
import type { RegraITCMD } from './itcmd-regras';
import type { RegraItcmdResumo } from './itcmd-regras-resumo';

// Valor real de UPF-RS para cálculos numéricos
const UPF_RS = 28.3264;

const REGRAS_FAKE: Record<string, RegraITCMD> = {
  RS: {
    tipo: 'progressivo gradual',
    indexador: 'UPF-RS',
    valorIndexador: UPF_RS,
    faixas: [
      { limite:  2_000, aliquota: 0 },
      { limite: 10_000, aliquota: 3 },
      { limite: 30_000, aliquota: 4 },
      { limite: 50_000, aliquota: 5 },
      { limite: null,   aliquota: 6 }
    ]
  },
  SP: { tipo: 'flat', aliquota: 4 }
};

const fakeItcmdParametros: ItcmdParametrosPort = {
  estaCarregado: () => true,
  obterRegra: (uf) => (uf ? (REGRAS_FAKE[uf] ?? null) : null),
  listarResumo: () => [] as RegraItcmdResumo[]
};

function conjCnj(nome: string, overrides: Record<string, unknown> = {}): ReturnType<typeof _conjuge> {
  return { ..._conjuge(nome), ...overrides } as ReturnType<typeof _conjuge>;
}

function conjBem(id: string, tipo: string, valor: number, ufItcmd?: string | null): Bem {
  return { id, descricao: tipo, tipo, valor, natureza: 'particular', ufItcmd: ufItcmd ?? null };
}

function conjAtrib(bemId: string, herdeiroId: string, percentual: number, naturezaConjuge?: 'MEACAO' | 'HERANCA'): Atribuicao {
  return { bemId, herdeiroId, percentual, naturezaConjuge };
}

const DIVIDAS_ID = '__dividas__';

let svc: ItcmdPorDivisaoService;
let calculo: CalculoService;
let injector: EnvironmentInjector;

beforeEach(() => {
  injector = createEnvironmentInjector([
    { provide: ITCMD_PARAMETROS, useValue: fakeItcmdParametros }
  ]);
  runInInjectionContext(injector, () => {
    svc = new ItcmdPorDivisaoService();
    calculo = new CalculoService();
  });
});

// ── Cenário base: filho único com espólio RS ─────────────────────────────────
function espolioBase(): Espolio {
  const h1 = filho('Ana', { id: 'h1' });
  const b1 = conjBem('b1', 'Dinheiro', 200_000);
  return criarEspolio({ estadoItcmd: 'RS', herdeiros: [h1], bens: [b1] });
}

describe('ItcmdPorDivisaoService', () => {

  it('divisão incompleta: retorna herdeiros sem blocos calculados', () => {
    const e = espolioBase();
    const resultado = calculo.calcular(e);
    const r = svc.calcular(e, resultado, []);
    expect(r.divisaoCompleta).toBe(false);
    expect(r.herdeiros).toHaveLength(1);
    expect(r.herdeiros[0].blocos).toHaveLength(0);
    expect(r.herdeiros[0].totalImposto).toBe(0);
  });

  it('divisão incompleta com atribuição parcial: calcula ITCMD sobre atribuições disponíveis', () => {
    const e = espolioBase();
    const resultado = calculo.calcular(e);
    const atribs: Atribuicao[] = [conjAtrib('b1', 'h1', 50)];
    const r = svc.calcular(e, resultado, atribs);
    expect(r.divisaoCompleta).toBe(false);
    expect(r.herdeiros[0].blocos).toHaveLength(1);
    expect(r.herdeiros[0].blocos[0].uf).toBe('RS');
    expect(r2(r.herdeiros[0].blocos[0].base)).toBe(100_000);
  });

  it('divisão incompleta com cônjuge HERANCA parcial: calcula ITCMD sobre a parte HERANCA', () => {
    const c1 = conjCnj('Maria', { id: 'c1' });
    const h1 = filho('Ana', { id: 'h1' });
    const b1 = conjBem('b1', 'Dinheiro', 300_000);
    const e = criarEspolio({
      estadoItcmd: 'RS',
      temConjuge: true,
      regimeBens: 'comunhao_parcial',
      herdeiros: [c1, h1],
      bens: [b1]
    });
    const resultado = calculo.calcular(e);
    const atribs: Atribuicao[] = [
      conjAtrib('b1', 'c1', 30, 'MEACAO'),
      conjAtrib('b1', 'c1', 20, 'HERANCA')
    ];
    const r = svc.calcular(e, resultado, atribs);
    expect(r.divisaoCompleta).toBe(false);
    const conj = r.herdeiros.find(x => x.herdeiroId === 'c1')!;
    expect(conj.blocos).toHaveLength(1);
    expect(r2(conj.blocos[0].base)).toBe(60_000);
  });

  it('sobre-atribuição (> 100%): tratada como divisão incompleta, sem inflar base', () => {
    const e = espolioBase();
    const resultado = calculo.calcular(e);
    const atribs: Atribuicao[] = [conjAtrib('b1', 'h1', 120)];
    const r = svc.calcular(e, resultado, atribs);
    expect(r.divisaoCompleta).toBe(false);
    expect(r.herdeiros[0].blocos).toHaveLength(0);
    expect(r.herdeiros[0].totalImposto).toBe(0);
  });

  it('RS progressivo com indexador: isenção até 2.000 UPF-RS, depois 3% marginal', () => {
    const e = espolioBase();
    const resultado = calculo.calcular(e);
    const atribs: Atribuicao[] = [conjAtrib('b1', 'h1', 100)];
    const r = svc.calcular(e, resultado, atribs);
    expect(r.divisaoCompleta).toBe(true);
    const h = r.herdeiros[0];
    expect(h.blocos).toHaveLength(1);
    expect(h.blocos[0].uf).toBe('RS');
    const isento = 2_000 * UPF_RS;
    const esperado = (200_000 - isento) * 0.03;
    expect(r2(h.blocos[0].imposto)).toBe(r2(esperado));
    expect(r2(h.totalImposto)).toBe(r2(esperado));
  });

  it('SP flat 4%: bloco com faixa única', () => {
    const h1 = filho('Ana', { id: 'h1' });
    const b1 = conjBem('b1', 'Dinheiro', 100_000);
    const e = criarEspolio({ estadoItcmd: 'SP', herdeiros: [h1], bens: [b1] });
    const resultado = calculo.calcular(e);
    const atribs: Atribuicao[] = [conjAtrib('b1', 'h1', 100)];
    const r = svc.calcular(e, resultado, atribs);
    const bloco = r.herdeiros[0].blocos[0];
    expect(bloco.uf).toBe('SP');
    expect(bloco.faixas).toHaveLength(1);
    expect(r2(bloco.faixas[0].aliquota)).toBe(4);
    expect(r2(bloco.faixas[0].parcela)).toBe(100_000);
    expect(r2(bloco.imposto)).toBe(4_000);
  });

  it('UF sem regra cadastrada: bloco não é gerado (bloco vazio)', () => {
    const h1 = filho('Ana', { id: 'h1' });
    const b1: Bem = { id: 'b1', descricao: 'Imóvel', tipo: 'Imóvel', valor: 100_000, natureza: 'particular', ufItcmd: 'XX' };
    const e = criarEspolio({ estadoItcmd: 'XX', herdeiros: [h1], bens: [b1] });
    const resultado = calculo.calcular(e);
    const atribs: Atribuicao[] = [conjAtrib('b1', 'h1', 100)];
    const r = svc.calcular(e, resultado, atribs);
    expect(r.herdeiros[0].blocos).toHaveLength(0);
    expect(r.herdeiros[0].totalImposto).toBe(0);
  });

  it('imóvel com UF diferente da abertura: usa a UF específica', () => {
    const h1 = filho('Ana', { id: 'h1' });
    const bImovel = conjBem('b1', 'Imóvel', 500_000, 'SP');
    const e = criarEspolio({ estadoItcmd: 'RS', herdeiros: [h1], bens: [bImovel] });
    const resultado = calculo.calcular(e);
    const atribs: Atribuicao[] = [conjAtrib('b1', 'h1', 100)];
    const r = svc.calcular(e, resultado, atribs);
    expect(r.divisaoCompleta).toBe(true);
    const h = r.herdeiros[0];
    expect(h.blocos.some(b => b.uf === 'SP')).toBe(true);
    expect(h.blocos.some(b => b.uf === 'RS')).toBe(false);
  });

  it('bem legado sem ufItcmd específica usa estadoItcmd do espólio', () => {
    const h1 = filho('Ana', { id: 'h1' });
    const bLegado: Bem = { id: 'b1', descricao: 'Imóvel antigo', tipo: 'Imóvel', valor: 100_000, natureza: 'particular' };
    const e = criarEspolio({ estadoItcmd: 'SP', herdeiros: [h1], bens: [bLegado] });
    const resultado = calculo.calcular(e);
    const atribs: Atribuicao[] = [conjAtrib('b1', 'h1', 100)];
    const r = svc.calcular(e, resultado, atribs);
    expect(r.divisaoCompleta).toBe(true);
    expect(r.herdeiros[0].blocos.some(b => b.uf === 'SP')).toBe(true);
  });

  it('zona de dívidas não entra no cálculo do herdeiro', () => {
    const h1 = filho('Ana', { id: 'h1' });
    const b1 = conjBem('b1', 'Dinheiro', 100_000);
    const e = criarEspolio({ estadoItcmd: 'RS', herdeiros: [h1], bens: [b1] });
    const resultado = calculo.calcular(e);
    const atribs: Atribuicao[] = [
      conjAtrib('b1', 'h1', 60),
      conjAtrib('b1', DIVIDAS_ID, 40)
    ];
    const r = svc.calcular(e, resultado, atribs);
    expect(r.divisaoCompleta).toBe(true);
    expect(r2(r.herdeiros[0].blocos[0].base)).toBe(60_000);
  });

  it('sem bens no espólio: divisão é considerada completa e sem blocos', () => {
    const h1 = filho('Ana', { id: 'h1' });
    const e = criarEspolio({ estadoItcmd: 'RS', herdeiros: [h1], bens: [] });
    const resultado = calculo.calcular(e);
    const r = svc.calcular(e, resultado, []);
    expect(r.divisaoCompleta).toBe(false);
  });

  it('cônjuge com MEACAO + HERANCA no mesmo bem: ITCMD calcula apenas HERANCA', () => {
    const c1 = conjCnj('Maria', { id: 'c1' });
    const h1 = filho('Ana', { id: 'h1' });
    const b1 = conjBem('b1', 'Dinheiro', 300_000);
    const e = criarEspolio({
      estadoItcmd: 'RS',
      temConjuge: true,
      regimeBens: 'comunhao_parcial',
      herdeiros: [c1, h1],
      bens: [b1]
    });
    const resultado = calculo.calcular(e);
    const atribs: Atribuicao[] = [
      conjAtrib('b1', 'c1', 50, 'MEACAO'),
      conjAtrib('b1', 'c1', 50, 'HERANCA')
    ];
    const r = svc.calcular(e, resultado, atribs);
    expect(r.divisaoCompleta).toBe(true);
    const conj = r.herdeiros.find(x => x.herdeiroId === 'c1')!;
    expect(conj.blocos).toHaveLength(1);
    expect(r2(conj.blocos[0].base)).toBe(150_000);
  });

  it('cônjuge com atribuição sem naturezaConjuge (legado): tratada como HERANCA', () => {
    const c1 = conjCnj('Maria', { id: 'c1' });
    const h1 = filho('Ana', { id: 'h1' });
    const b1 = conjBem('b1', 'Dinheiro', 300_000);
    const e = criarEspolio({
      estadoItcmd: 'RS',
      temConjuge: true,
      regimeBens: 'comunhao_parcial',
      herdeiros: [c1, h1],
      bens: [b1]
    });
    const resultado = calculo.calcular(e);
    const atribs: Atribuicao[] = [conjAtrib('b1', 'c1', 100)];
    const r = svc.calcular(e, resultado, atribs);
    expect(r.divisaoCompleta).toBe(true);
    const conj = r.herdeiros.find(x => x.herdeiroId === 'c1')!;
    expect(conj.blocos).toHaveLength(1);
    expect(r2(conj.blocos[0].base)).toBe(300_000);
  });

  it('cônjuge com 100% MEACAO: base ITCMD = 0', () => {
    const c1 = conjCnj('Maria', { id: 'c1' });
    const h1 = filho('Ana', { id: 'h1' });
    const b1 = conjBem('b1', 'Dinheiro', 300_000);
    const e = criarEspolio({
      estadoItcmd: 'RS',
      temConjuge: true,
      regimeBens: 'comunhao_parcial',
      herdeiros: [c1, h1],
      bens: [b1]
    });
    const resultado = calculo.calcular(e);
    const atribs: Atribuicao[] = [conjAtrib('b1', 'c1', 100, 'MEACAO')];
    const r = svc.calcular(e, resultado, atribs);
    expect(r.divisaoCompleta).toBe(true);
    const conj = r.herdeiros.find(x => x.herdeiroId === 'c1')!;
    expect(conj.blocos).toHaveLength(0);
    expect(conj.totalImposto).toBe(0);
  });

  it('cônjuge + filho: MEACAO do cônjuge não influi no ITCMD do filho', () => {
    const c1 = conjCnj('Maria', { id: 'c1' });
    const h1 = filho('Ana', { id: 'h1' });
    const b1 = conjBem('b1', 'Dinheiro', 300_000);
    const e = criarEspolio({
      estadoItcmd: 'RS',
      temConjuge: true,
      regimeBens: 'comunhao_parcial',
      herdeiros: [c1, h1],
      bens: [b1]
    });
    const resultado = calculo.calcular(e);
    const atribs: Atribuicao[] = [
      conjAtrib('b1', 'c1', 50, 'MEACAO'),
      conjAtrib('b1', 'h1', 50)
    ];
    const r = svc.calcular(e, resultado, atribs);
    expect(r.divisaoCompleta).toBe(true);
    const conj = r.herdeiros.find(x => x.herdeiroId === 'c1')!;
    expect(conj.blocos).toHaveLength(0);
    const filhoR = r.herdeiros.find(x => x.herdeiroId === 'h1')!;
    expect(filhoR.blocos).toHaveLength(1);
    expect(r2(filhoR.blocos[0].base)).toBe(150_000);
  });

  it('recebimento misto: MANUAL + TESTAMENTO do mesmo bem não duplicam base ITCMD', () => {
    const h1 = filho('Ana', { id: 'h1' });
    const b1 = conjBem('b1', 'Dinheiro', 100_000);
    const e = criarEspolio({ estadoItcmd: 'RS', herdeiros: [h1], bens: [b1] });
    const resultado = calculo.calcular(e);
    const atribs: Atribuicao[] = [
      { bemId: 'b1', herdeiroId: 'h1', percentual: 30, origem: 'MANUAL' },
      { bemId: 'b1', herdeiroId: 'h1', percentual: 20, origem: 'TESTAMENTO', itemTestamentoId: 'it1' }
    ];
    const r = svc.calcular(e, resultado, atribs);
    expect(r.divisaoCompleta).toBe(false);
    expect(r2(r.herdeiros[0].blocos[0].base)).toBe(50_000);
  });

  it('recebimento misto completo: MANUAL + TESTAMENTO em bens distintos, ITCMD consolida por UF', () => {
    const h1 = filho('Ana', { id: 'h1' });
    const b1 = conjBem('b1', 'Dinheiro', 80_000);
    const b2 = conjBem('b2', 'Investimento', 20_000);
    const e = criarEspolio({ estadoItcmd: 'RS', herdeiros: [h1], bens: [b1, b2] });
    const resultado = calculo.calcular(e);
    const atribs: Atribuicao[] = [
      { bemId: 'b1', herdeiroId: 'h1', percentual: 100, origem: 'MANUAL' },
      { bemId: 'b2', herdeiroId: 'h1', percentual: 100, origem: 'TESTAMENTO', itemTestamentoId: 'it1' }
    ];
    const r = svc.calcular(e, resultado, atribs);
    expect(r.divisaoCompleta).toBe(true);
    const h = r.herdeiros.find(x => x.herdeiroId === 'h1')!;
    expect(h.blocos).toHaveLength(1);
    expect(r2(h.blocos[0].base)).toBe(100_000);
  });

  it('testamento para cônjuge como HERANCA: entra na base ITCMD, não como MEACAO', () => {
    const c1 = conjCnj('Maria', { id: 'c1' });
    const h1 = filho('Ana', { id: 'h1' });
    const b1 = conjBem('b1', 'Dinheiro', 200_000);
    const e = criarEspolio({
      estadoItcmd: 'RS',
      temConjuge: true,
      regimeBens: 'comunhao_parcial',
      herdeiros: [c1, h1],
      bens: [b1]
    });
    const resultado = calculo.calcular(e);
    const atribs: Atribuicao[] = [
      { bemId: 'b1', herdeiroId: 'c1', percentual: 50, naturezaConjuge: 'MEACAO' },
      { bemId: 'b1', herdeiroId: 'c1', percentual: 30, naturezaConjuge: 'HERANCA', origem: 'TESTAMENTO', itemTestamentoId: 'it1' },
      { bemId: 'b1', herdeiroId: 'h1', percentual: 20, origem: 'MANUAL' }
    ];
    const r = svc.calcular(e, resultado, atribs);
    expect(r.divisaoCompleta).toBe(true);
    const conj = r.herdeiros.find(x => x.herdeiroId === 'c1')!;
    expect(conj.blocos).toHaveLength(1);
    expect(r2(conj.blocos[0].base)).toBe(60_000);
  });

  it('blocos carregam faixas calculadas pela regra progressiva (RS com múltiplas faixas)', () => {
    const isento = 2_000 * UPF_RS;
    const baseEsperada = 200_000;
    const parcela3 = baseEsperada - isento;

    const bloco = svc.calcular(espolioBase(), calculo.calcular(espolioBase()), [
      conjAtrib('b1', 'h1', 100)
    ]).herdeiros[0].blocos[0];

    expect(bloco.faixas).toBeDefined();
    expect(bloco.faixas.length).toBeGreaterThanOrEqual(2);
    expect(r2(bloco.faixas[0].aliquota)).toBe(0);
    expect(r2(bloco.faixas[0].parcela)).toBe(r2(isento));
    expect(r2(bloco.faixas[1].aliquota)).toBe(3);
    expect(r2(bloco.faixas[1].parcela)).toBe(r2(parcela3));
  });
});
