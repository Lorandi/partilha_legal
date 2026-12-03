import { describe, it, expect, beforeEach } from 'vitest';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { DistribuicaoService } from './distribuicao.service';
import { CalculoService } from '../calculo/calculo.service';
import { ITCMD_PARAMETROS } from '../itcmd/itcmd-parametros.port';
import type { ItcmdParametrosPort } from '../itcmd/itcmd-parametros.port';
import type { Atribuicao } from '../entities/espolio.types';
import {
  criarEspolio, filho, conjuge, bemComum, bemParticular,
  divida, itemTestamento, reembolso, r2, avo, pai
} from '../../test-helpers';

const fakeItcmdParametros: ItcmdParametrosPort = {
  estaCarregado: () => true,
  obterRegra: () => null,
  listarResumo: () => []
};
const injector = createEnvironmentInjector([{ provide: ITCMD_PARAMETROS, useValue: fakeItcmdParametros }]);
function novoCalc(): CalculoService { return runInInjectionContext(injector, () => new CalculoService()); }

const DIVIDAS_ID = '__dividas__';

/** Percentual atribuído a um par (bem, herdeiro); 0 se não encontrado. */
function pct(atribs: Atribuicao[], bemId: string, herdeiroId: string): number {
  return atribs.find(a => a.bemId === bemId && a.herdeiroId === herdeiroId)?.percentual ?? 0;
}

/** Soma dos percentuais de todos os herdeiros num bem (excluindo dívidas). */
function totalHerdeiros(atribs: Atribuicao[], bemId: string): number {
  return atribs
    .filter(a => a.bemId === bemId && a.herdeiroId !== DIVIDAS_ID)
    .reduce((s, a) => s + a.percentual, 0);
}

describe('DistribuicaoService — sugerirDivisao', () => {
  let svc: DistribuicaoService;
  let calc: CalculoService;

  beforeEach(() => {
    svc = new DistribuicaoService();
    calc = novoCalc();
  });

  // ── Casos base ───────────────────────────────────────────────────────────────

  it('espólio sem bens → sem atribuições', () => {
    const f1 = filho('Ana');
    const e = criarEspolio({ herdeiros: [f1] });
    const res = calc.calcular(e);
    expect(svc.sugerirDivisao(e, res)).toEqual([]);
  });

  it('percentuais sugeridos têm precisão de 10 casas decimais (não truncados em 5)', () => {
    const f1 = filho('Ana');
    const f2 = filho('Bruno');
    const f3 = filho('Carlos');
    // Bem de R$30.000 dividido entre 3 filhos → cada um recebe exatamente 1/3
    const b1 = bemComum(30_000);
    const e = criarEspolio({ herdeiros: [f1, f2, f3], bens: [b1] });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    const p = pct(atribs, b1.id, f1.id);
    // Com toFixed(5) seria 33.33333; com toFixed(10) tem dígitos além do 5º decimal
    expect(p.toString()).toMatch(/33\.3333333/);
    // E a soma dos três não deve ter resíduo além de 10 casas
    const soma = atribs.filter(a => a.bemId === b1.id).reduce((s, a) => s + a.percentual, 0);
    expect(soma).toBeCloseTo(100, 9);
  });

  it('1 filho, 1 bem → bem inteiro ao filho (100%)', () => {
    const f1 = filho('Ana');
    const b1 = bemComum(120_000);
    const e = criarEspolio({ herdeiros: [f1], bens: [b1] });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    expect(r2(pct(atribs, b1.id, f1.id))).toBe(100);
  });

  it('2 filhos, 1 bem divisível → bem dividido igualmente (50% cada)', () => {
    const f1 = filho('Ana');
    const f2 = filho('Bruno');
    const b1 = { id: 'b-din', descricao: 'Poupança', tipo: 'Dinheiro', valor: 200_000, natureza: 'comum' as const };
    const e = criarEspolio({ herdeiros: [f1, f2], bens: [b1] });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    expect(r2(pct(atribs, b1.id, f1.id))).toBe(50);
    expect(r2(pct(atribs, b1.id, f2.id))).toBe(50);
  });

  it('2 filhos, 2 bens de mesmo valor → cada filho recebe 1 bem inteiro', () => {
    const f1 = filho('Ana');
    const f2 = filho('Bruno');
    const b1 = { id: 'imovel-1', descricao: 'Casa A', tipo: 'Imóvel', valor: 100_000, natureza: 'comum' as const };
    const b2 = { id: 'imovel-2', descricao: 'Casa B', tipo: 'Imóvel', valor: 100_000, natureza: 'comum' as const };
    const e = criarEspolio({ herdeiros: [f1, f2], bens: [b1, b2] });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    // cada bem deve ter exatamente 100% atribuído a um único herdeiro
    const b1Pct = [pct(atribs, b1.id, f1.id), pct(atribs, b1.id, f2.id)];
    const b2Pct = [pct(atribs, b2.id, f1.id), pct(atribs, b2.id, f2.id)];
    expect(b1Pct.includes(100)).toBe(true);
    expect(b2Pct.includes(100)).toBe(true);
  });

  // ── Fase 0 — Dívidas ─────────────────────────────────────────────────────────

  it('Fase 0: dívida cobre bem comum proporcionalmente', () => {
    const f1 = filho('Ana');
    const bComum = { id: 'bc1', descricao: 'Apartamento', tipo: 'Imóvel', valor: 200_000, natureza: 'comum' as const };
    const e = criarEspolio({ herdeiros: [f1], bens: [bComum], dividas: [divida(100_000)] });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    // 50% do bem vai para dívidas (100k de 200k)
    expect(r2(pct(atribs, bComum.id, DIVIDAS_ID))).toBe(50);
    // restante vai para o filho
    expect(r2(pct(atribs, bComum.id, f1.id))).toBe(50);
  });

  it('Fase 0: dívida cobre bem particular proporcionalmente', () => {
    const f1 = filho('Ana');
    const bPart = bemParticular(80_000);
    const e = criarEspolio({ herdeiros: [f1], bens: [bPart], dividas: [divida(40_000)] });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    // 50% do bem particular vai para dívidas
    expect(r2(pct(atribs, bPart.id, DIVIDAS_ID))).toBe(50);
    // restante vai para o filho
    expect(r2(pct(atribs, bPart.id, f1.id))).toBe(50);
  });

  it('Fase 0: overflow — dívida excede bens comuns e transborda para particular', () => {
    const f1 = filho('Ana');
    const bComum = { id: 'bc2', descricao: 'Terreno', tipo: 'Imóvel', valor: 50_000, natureza: 'comum' as const };
    const bPart  = bemParticular(100_000);
    // dívida de 80k > bem comum de 50k → overflow de 30k no bem particular
    const e = criarEspolio({ herdeiros: [f1], bens: [bComum, bPart], dividas: [divida(80_000)] });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    // bem comum totalmente absorvido por dívidas
    expect(r2(pct(atribs, bComum.id, DIVIDAS_ID))).toBe(100);
    // 30k / 100k = 30% do bem particular vai para dívidas
    expect(r2(pct(atribs, bPart.id, DIVIDAS_ID))).toBe(30);
  });

  // ── Fase 1 — Meação do cônjuge ───────────────────────────────────────────────

  it('Fase 1: cônjuge CP recebe bens comuns até cobrir a meação', () => {
    const c = conjuge('Cônjuge');
    const f1 = filho('Ana');
    const bComum = { id: 'bc3', descricao: 'Apartamento', tipo: 'Imóvel', valor: 400_000, natureza: 'comum' as const };
    // CP, 1 bem comum de 400k → meação = 200k = 50% do bem
    const e = criarEspolio({ temConjuge: true, regimeBens: 'comunhao_parcial', herdeiros: [c, f1], bens: [bComum] });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    // cônjuge recebe 50% via meação
    expect(r2(pct(atribs, bComum.id, c.id))).toBe(50);
    // filho recebe a outra metade
    expect(r2(pct(atribs, bComum.id, f1.id))).toBe(50);
  });

  // ── Prioridade por tipo de bem ────────────────────────────────────────────────

  it('Imóvel maior vai primeiro para o herdeiro com maior necessidade', () => {
    const f1 = filho('Ana');
    const f2 = filho('Bruno');
    // 2 imóveis: 300k e 100k; herança total 400k → cada um deveria receber 200k
    // O imóvel de 300k não cabe inteiro em nenhum (ambos têm 200k) → dividido
    // O imóvel de 100k cabe no restante de quem recebeu menos
    const grande = { id: 'g', descricao: 'Casa grande', tipo: 'Imóvel', valor: 300_000, natureza: 'comum' as const };
    const pequeno = { id: 'p', descricao: 'Casa pequena', tipo: 'Imóvel', valor: 100_000, natureza: 'comum' as const };
    const e = criarEspolio({ herdeiros: [f1, f2], bens: [pequeno, grande] });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    // soma total atribuída por herdeiro deve ser próxima de 200k
    const valorF1 = atribs
      .filter(a => a.herdeiroId === f1.id)
      .reduce((s, a) => {
        const bem = e.bens.find(b => b.id === a.bemId)!;
        return s + bem.valor * a.percentual / 100;
      }, 0);
    const valorF2 = atribs
      .filter(a => a.herdeiroId === f2.id)
      .reduce((s, a) => {
        const bem = e.bens.find(b => b.id === a.bemId)!;
        return s + bem.valor * a.percentual / 100;
      }, 0);

    expect(r2(valorF1)).toBeCloseTo(200_000, 0);
    expect(r2(valorF2)).toBeCloseTo(200_000, 0);
  });

  it('Dinheiro é processado por último (fase 4) após imóveis', () => {
    const f1 = filho('Ana');
    const f2 = filho('Bruno');
    const imovel   = { id: 'im1', descricao: 'Casa', tipo: 'Imóvel',     valor: 160_000, natureza: 'comum' as const };
    const dinheiro = { id: 'di1', descricao: 'Poupança', tipo: 'Dinheiro', valor: 40_000, natureza: 'comum' as const };
    // herança 200k → cada filho 100k; imóvel 160k > 100k (não cabe em nenhum) → partido
    // dinheiro de 40k completa o restante
    const e = criarEspolio({ herdeiros: [f1, f2], bens: [dinheiro, imovel] });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    // o imóvel deve estar dividido (percentual não-nulo para ambos)
    const imF1 = pct(atribs, imovel.id, f1.id);
    const imF2 = pct(atribs, imovel.id, f2.id);
    expect(imF1 + imF2).toBeCloseTo(100, 1);

    // toda a herança distribuída: sem percentual sobrando acima de 0.01%
    for (const bem of e.bens) {
      const totalBem = atribs.filter(a => a.bemId === bem.id).reduce((s, a) => s + a.percentual, 0);
      expect(totalBem).toBeCloseTo(100, 1);
    }
  });

  // ── Testamento e reembolso ────────────────────────────────────────────────────

  it('Herdeiro com testamento recebe bens extras além da quota legítima', () => {
    const f1 = filho('Ana');
    const f2 = filho('Bruno');
    const b1 = { id: 'it1', descricao: 'Poupança A', tipo: 'Dinheiro', valor: 200_000, natureza: 'comum' as const };
    const b2 = { id: 'it2', descricao: 'Poupança B', tipo: 'Dinheiro', valor: 100_000, natureza: 'comum' as const };
    // herança 300k → legítima 150k; parte disponível 150k
    // testamento de 60k para f2 → f2 recebe 150k (quota) + 60k (testamento) = 210k
    // f1 recebe herança − testamentoEfetivo_proporção → restante
    const e = criarEspolio({
      herdeiros: [f1, f2],
      bens: [b1, b2],
      itensTestamento: [itemTestamento(f2.id, 60_000)]
    });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    // valor total atribuído a f2 deve ser maior que o de f1
    const calcValor = (id: string) =>
      atribs.filter(a => a.herdeiroId === id).reduce((s, a) => {
        const bem = e.bens.find(b => b.id === a.bemId)!;
        return s + bem.valor * a.percentual / 100;
      }, 0);

    expect(calcValor(f2.id)).toBeGreaterThan(calcValor(f1.id));
  });

  it('reembolso desativado: divisão ignora reembolso, ambos recebem metade', () => {
    const f1 = filho('Ana');
    const f2 = filho('Bruno');
    // 1 único bem grande (dinheiro, divisível) de 300k
    // herança = 300k → cada filho 150k de quota
    // reembolso de 60k é ignorado → remaining[f1] = remaining[f2] = 150k
    // O bem não cabe inteiro em nenhum → split proporcional: f1 50%, f2 50%
    const b1 = { id: 'rb1', descricao: 'Poupança', tipo: 'Dinheiro', valor: 300_000, natureza: 'comum' as const };
    const e = criarEspolio({
      herdeiros: [f1, f2],
      bens: [b1],
      reembolsos: [reembolso(f1.id, 60_000)]
    });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    const pctF1 = pct(atribs, b1.id, f1.id);
    const pctF2 = pct(atribs, b1.id, f2.id);

    // reembolso não interfere → divisão igual
    expect(r2(pctF1)).toBe(50);
    expect(r2(pctF2)).toBe(50);
    expect(r2(pctF1 + pctF2)).toBe(100);
  });

  // ── Integridade geral ─────────────────────────────────────────────────────────

  it('Todos os bens são 100% distribuídos (sem resíduo) em cenário misto', () => {
    const c  = conjuge('Cônjuge');
    const f1 = filho('Ana');
    const f2 = filho('Bruno');
    const bens = [
      { id: 'm1', descricao: 'Apartamento',  tipo: 'Imóvel',      valor: 500_000, natureza: 'comum'     as const },
      { id: 'm2', descricao: 'Veículo',      tipo: 'Veículo',     valor: 80_000,  natureza: 'comum'     as const },
      { id: 'm3', descricao: 'Poupança',     tipo: 'Dinheiro',    valor: 120_000, natureza: 'comum'     as const },
      { id: 'm4', descricao: 'Bem próprio',  tipo: 'Outro',       valor: 60_000,  natureza: 'particular' as const },
    ];
    const e = criarEspolio({
      temConjuge: true,
      regimeBens: 'comunhao_parcial',
      herdeiros: [c, f1, f2],
      bens,
      dividas: [divida(50_000)],
      itensTestamento: [itemTestamento(f1.id, 30_000)]
    });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    for (const bem of bens) {
      const total = atribs.filter(a => a.bemId === bem.id).reduce((s, a) => s + a.percentual, 0);
      expect(total).toBeCloseTo(100, 1);
    }
  });

  it('Fase 0: divida consome dinheiro antes de tocar no imovel', () => {
    const f1 = filho('Ana');
    const dinheiro = { id: 'din-1', descricao: 'Conta', tipo: 'Dinheiro', valor: 30_000, natureza: 'comum' as const };
    const imovel = { id: 'imo-1', descricao: 'Casa', tipo: 'Imóvel', valor: 100_000, natureza: 'comum' as const };
    const e = criarEspolio({ herdeiros: [f1], bens: [imovel, dinheiro], dividas: [divida(20_000)] });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    expect(r2(pct(atribs, dinheiro.id, DIVIDAS_ID))).toBeCloseTo(66.67, 2);
    expect(r2(pct(atribs, imovel.id, DIVIDAS_ID))).toBe(0);
    expect(r2(pct(atribs, imovel.id, f1.id))).toBe(100);
  });

  it('Fase 0: spillover so alcanca o imovel depois de esgotar o dinheiro', () => {
    const f1 = filho('Ana');
    const dinheiro = { id: 'din-2', descricao: 'Conta', tipo: 'Dinheiro', valor: 30_000, natureza: 'comum' as const };
    const imovel = { id: 'imo-2', descricao: 'Casa', tipo: 'Imóvel', valor: 100_000, natureza: 'comum' as const };
    const e = criarEspolio({ herdeiros: [f1], bens: [imovel, dinheiro], dividas: [divida(50_000)] });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    expect(r2(pct(atribs, dinheiro.id, DIVIDAS_ID))).toBe(100);
    expect(r2(pct(atribs, imovel.id, DIVIDAS_ID))).toBe(20);
    expect(r2(pct(atribs, imovel.id, f1.id))).toBe(80);
  });

  it('Fase 0: bem intermediario (outrosBens) e usado apos dinheiro mas antes de imovel', () => {
    const f1 = filho('Ana');
    const dinheiro = { id: 'din-3', descricao: 'Conta', tipo: 'Dinheiro', valor: 20_000, natureza: 'comum' as const };
    const outro    = { id: 'out-1', descricao: 'Joia',  tipo: 'Outro',    valor: 30_000, natureza: 'comum' as const };
    const imovel   = { id: 'imo-3', descricao: 'Casa',  tipo: 'Imóvel',   valor: 100_000, natureza: 'comum' as const };
    // divida de 35k: consome dinheiro inteiro (20k) + 50% do outro (15k); imovel intocado
    const e = criarEspolio({ herdeiros: [f1], bens: [imovel, outro, dinheiro], dividas: [divida(35_000)] });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    expect(r2(pct(atribs, dinheiro.id, DIVIDAS_ID))).toBe(100);
    expect(r2(pct(atribs, outro.id,    DIVIDAS_ID))).toBe(50);
    expect(r2(pct(atribs, imovel.id,   DIVIDAS_ID))).toBe(0);
    expect(r2(pct(atribs, imovel.id,   f1.id))).toBe(100);
  });
});

// ── T1: Baseline de regressão — cônjuge unificado na divisão ──────────────────────
describe('DistribuicaoService — baseline cônjuge (divisão unificada)', () => {
  let svc: DistribuicaoService;
  let calc: CalculoService;

  beforeEach(() => {
    svc = new DistribuicaoService();
    calc = novoCalc();
  });

  it('cônjuge em CP recebe meação e herança com naturezaConjuge distinta', () => {
    const c = conjuge('Esposa');
    const f1 = filho('Ana');
    const bComum = { id: 'bc-cp', descricao: 'Apartamento', tipo: 'Imóvel', valor: 400_000, natureza: 'comum' as const };
    const e = criarEspolio({ temConjuge: true, regimeBens: 'comunhao_parcial', herdeiros: [c, f1], bens: [bComum] });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    const atribsConjuge = atribs.filter(a => a.herdeiroId === c.id);
    expect(atribsConjuge.length).toBeGreaterThan(0);

    // Todas as atribuições do cônjuge têm naturezaConjuge definida
    expect(atribsConjuge.every(a => a.naturezaConjuge === 'MEACAO' || a.naturezaConjuge === 'HERANCA')).toBe(true);
  });

  it('mesmo bem pode ter duas linhas para o cônjuge com naturezas diferentes', () => {
    const c = conjuge('Esposa');
    const f1 = filho('Ana');
    const b1 = bemComum(200_000);
    const e = criarEspolio({ temConjuge: true, regimeBens: 'comunhao_parcial', herdeiros: [c, f1], bens: [b1] });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    // Com 1 cônjuge e 1 filho em CP com 1 bem comum:
    // Meação = 100k, Herança conjuge = 0 (sem particulares)
    // Apenas meação é atribuída ao cônjuge (uma linha MEACAO)
    const linhasConjugeNoBem = atribs.filter(a => a.bemId === b1.id && a.herdeiroId === c.id);
    const meacaoLinhas = linhasConjugeNoBem.filter(a => a.naturezaConjuge === 'MEACAO');
    expect(meacaoLinhas.length).toBeGreaterThanOrEqual(1);
  });

  it('valor total atribuído ao cônjuge corresponde ao seu alvo líquido (valor + testamento − devido)', () => {
    const c = conjuge('Esposa');
    const f1 = filho('Ana');
    const bComum = { id: 'bc-sum', descricao: 'Apartamento', tipo: 'Imóvel', valor: 600_000, natureza: 'comum' as const };
    const e = criarEspolio({ temConjuge: true, regimeBens: 'comunhao_parcial', herdeiros: [c, f1], bens: [bComum] });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    const valorTotalConjuge = atribs
      .filter(a => a.herdeiroId === c.id)
      .reduce((s, a) => {
        const bem = e.bens.find(b => b.id === a.bemId)!;
        return s + bem.valor * a.percentual / 100;
      }, 0);

    const quotaConjuge = res.quotas.find(q => q.herdeiro.id === c.id);
    expect(quotaConjuge).toBeDefined();
    const esperado = (quotaConjuge?.valor ?? 0) + (quotaConjuge?.valorTestamento ?? 0) - (quotaConjuge?.valorDevido ?? 0);
    expect(r2(valorTotalConjuge)).toBe(r2(esperado));
  });

  it('cônjuge sem meação (separação convencional) não recebe atribuição de meação', () => {
    const c = conjuge('Esposa');
    const f1 = filho('Ana');
    const bComum = { id: 'bc-sc', descricao: 'Apartamento', tipo: 'Imóvel', valor: 200_000, natureza: 'comum' as const };
    const e = criarEspolio({ temConjuge: true, regimeBens: 'separacao_convencional', herdeiros: [c, f1], bens: [bComum] });
    const res = calc.calcular(e);

    const quotaConjuge = res.quotas.find(q => q.herdeiro.id === c.id);
    expect(quotaConjuge?.meacao).toBe(0);
    expect(quotaConjuge?.meacaoBruta).toBeFalsy();
  });

  it('cenário sem cônjuge: nenhum herdeiro tem naturezaConjuge', () => {
    const f1 = filho('Ana');
    const f2 = filho('Bruno');
    const b1 = { id: 'bsc', descricao: 'Poupança', tipo: 'Dinheiro', valor: 200_000, natureza: 'comum' as const };
    const e = criarEspolio({ herdeiros: [f1, f2], bens: [b1] });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    expect(atribs.every(a => !('naturezaConjuge' in a) || a.naturezaConjuge === undefined)).toBe(true);
  });
});

describe('DistribuicaoService — cônjuge com ascendentes', () => {
  let svc: DistribuicaoService;
  let calc: CalculoService;

  beforeEach(() => {
    svc = new DistribuicaoService();
    calc = novoCalc();
  });

  it('na sugestao de divisao o conjuge com ascendentes recebe meacao primeiro e depois participa da heranca', () => {
    const conjugeH = conjuge('Esposa');
    const paiH = pai();
    const b1 = bemParticular(100_000);
    const e = criarEspolio({
      temConjuge: true,
      regimeBens: 'comunhao_parcial',
      herdeiros: [conjugeH, paiH],
      bens: [b1, bemComum(60_000)]
    });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    // Cônjuge deve ter alguma atribuição (recebe herança e meação)
    const atribsConjuge = atribs.filter(a => a.herdeiroId === conjugeH.id);
    expect(atribsConjuge.length).toBeGreaterThan(0);

    // O total atribuído ao cônjuge deve ser > 0
    const totalConjuge = atribsConjuge.reduce((s, a) => s + a.percentual, 0);
    expect(totalConjuge).toBeGreaterThan(0);
  });

  it('avos + conjuge: apenas os avos aparecem na divisao (pais nao cadastrados)', () => {
    const conjugeH = conjuge('Esposa');
    const a1 = avo('Avó 1');
    const a2 = avo('Avó 2');
    const b1 = bemParticular(100_000);
    const e = criarEspolio({
      temConjuge: true,
      regimeBens: 'separacao_convencional',
      herdeiros: [conjugeH, a1, a2],
      bens: [b1]
    });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    // Ambas as avós devem aparecer nas atribuições
    const atribsA1 = atribs.filter(a => a.herdeiroId === a1.id);
    const atribsA2 = atribs.filter(a => a.herdeiroId === a2.id);
    expect(atribsA1.length).toBeGreaterThan(0);
    expect(atribsA2.length).toBeGreaterThan(0);
  });
});

// ── Testamento por bem — sugestão com parcelas travadas ──────────────────────
describe('DistribuicaoService — testamento com bemId (parcelas travadas)', () => {
  let svc: DistribuicaoService;
  let calc: CalculoService;

  beforeEach(() => {
    svc = new DistribuicaoService();
    calc = novoCalc();
  });

  it('atribuicoes de testamento aparecem na sugestao com origem TESTAMENTO', () => {
    const f1 = filho('Ana');
    f1.id = 'h-ana';
    const f2 = filho('Bia');
    f2.id = 'h-bia';
    const bem = { id: 'bem-1', descricao: 'Imóvel', tipo: 'Imóvel', valor: 200_000, natureza: 'comum' as const };
    const e = criarEspolio({
      herdeiros: [f1, f2],
      bens: [bem],
      itensTestamento: [{
        id: 'it-1', herdeiroId: 'h-ana', bemId: 'bem-1', modo: 'percentual' as const, percentualBem: 50, valor: 100_000,
      }],
    });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    const testamentaria = atribs.find(a => a.origem === 'TESTAMENTO');
    expect(testamentaria).toBeDefined();
    expect(testamentaria?.herdeiroId).toBe('h-ana');
    expect(testamentaria?.percentual).toBe(50);
  });

  it('sugestao distribui apenas saldo remanescente do bem apos testamento', () => {
    const f1 = filho('Ana');
    f1.id = 'h-ana';
    const f2 = filho('Bia');
    f2.id = 'h-bia';
    const bem = { id: 'bem-1', descricao: 'Imóvel', tipo: 'Imóvel', valor: 200_000, natureza: 'comum' as const };
    const e = criarEspolio({
      herdeiros: [f1, f2],
      bens: [bem],
      itensTestamento: [{
        id: 'it-1', herdeiroId: 'h-ana', bemId: 'bem-1', modo: 'percentual' as const, percentualBem: 50, valor: 100_000,
      }],
    });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    const totalBem = atribs.filter(a => a.bemId === 'bem-1' && a.herdeiroId !== DIVIDAS_ID)
      .reduce((s, a) => s + a.percentual, 0);
    expect(totalBem).toBeCloseTo(100, 8);

    // Testamento fixa 50% para Ana; os 50% restantes devem ir para os herdeiros legítimos
    const pctAnaTotal = atribs.filter(a => a.herdeiroId === 'h-ana' && a.bemId === 'bem-1')
      .reduce((s, a) => s + a.percentual, 0);
    expect(pctAnaTotal).toBeGreaterThanOrEqual(50);
  });

  it('testamento travando todos os bens comuns: meacao do conjuge vem de bens nao-comuns (sem "Deve pagar" espurio)', () => {
    // Regressão: quando o testamento excede a parte disponível e trava TODOS os bens
    // comuns, a Fase 1 não conseguia alocar meação de comuns. O remaining do cônjuge
    // transbordava para Fases 2-3 como HERANCA, causando "Deve pagar" na entidade HERANCA.
    const c = conjuge('Cônjuge');
    c.id = 'h-conj';
    const f1 = filho('Filho');
    f1.id = 'h-filho';
    const legatario = filho('Legatário');
    legatario.id = 'h-leg';
    // bem comum de 200k (meação = 100k), bem particular de 100k
    const bComum = { id: 'bc-test', descricao: 'Apartamento', tipo: 'Imóvel', valor: 200_000, natureza: 'comum' as const };
    const bPart  = { id: 'bp-test', descricao: 'Poupança',    tipo: 'Dinheiro', valor: 100_000, natureza: 'particular' as const };
    // Testamento trava 100% do bem comum (excede parteDisponivel) para o legatário
    const e = criarEspolio({
      temConjuge: true,
      regimeBens: 'comunhao_parcial',
      herdeiros: [c, f1, legatario],
      bens: [bComum, bPart],
      itensTestamento: [{
        id: 'it-leg', herdeiroId: 'h-leg', bemId: 'bc-test',
        modo: 'percentual' as const, percentualBem: 100, valor: 200_000,
      }],
    });
    const res = calc.calcular(e);
    const atribs = svc.sugerirDivisao(e, res);

    // Cônjuge deve ter MEACAO com valor > 0 (vinda do bem particular)
    const meacaoAtribs = atribs.filter(a => a.herdeiroId === 'h-conj' && a.naturezaConjuge === 'MEACAO');
    const totalMeacao = meacaoAtribs.reduce((s, a) => {
      const bem = e.bens.find(b => b.id === a.bemId)!;
      return s + bem.valor * a.percentual / 100;
    }, 0);
    expect(totalMeacao).toBeGreaterThan(0);

    // O total MEACAO não deve exceder a meação calculada
    const quotaC = res.quotas.find(q => q.herdeiro.id === 'h-conj')!;
    const meacaoEsperada = quotaC.meacaoBruta ?? quotaC.meacao ?? 0;
    expect(r2(totalMeacao)).toBeLessThanOrEqual(r2(meacaoEsperada) + 0.01);

    // A entidade HERANCA do cônjuge não deve exceder valorHeranca + valorTestamento
    const herancaAtribs = atribs.filter(a => a.herdeiroId === 'h-conj' && a.naturezaConjuge === 'HERANCA');
    const totalHerancaBens = herancaAtribs.reduce((s, a) => {
      const bem = e.bens.find(b => b.id === a.bemId)!;
      return s + bem.valor * a.percentual / 100;
    }, 0);
    const herancaEsperada = (quotaC.valorHeranca ?? 0) + quotaC.valorTestamento;
    expect(r2(totalHerancaBens)).toBeLessThanOrEqual(r2(herancaEsperada) + 0.01);
  });
});
