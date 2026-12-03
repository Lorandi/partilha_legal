import { describe, it, expect, beforeEach } from 'vitest';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { CalculoService } from './calculo.service';
import type { Herdeiro } from '../entities/espolio.types';
import {
  criarEspolio, filho, irmao, neto, sobrinho, outro, conjuge, pai, mae, avo,
  tio, primo,
  bemComum, bemParticular, divida,
  colacao, itemTestamento, reembolso, r2
} from '../../test-helpers';
import { ITCMD_PARAMETROS } from '../itcmd/itcmd-parametros.port';
import type { ItcmdParametrosPort } from '../itcmd/itcmd-parametros.port';
import type { RegraItcmdResumo } from '../itcmd/itcmd-regras-resumo';

const UPF_RS = 28.3264;

const fakeItcmdParametros: ItcmdParametrosPort = {
  estaCarregado: () => true,
  obterRegra: (uf) => {
    if (uf === 'RS') return {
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
    };
    return null;
  },
  listarResumo: () => [] as RegraItcmdResumo[]
};

const injector = createEnvironmentInjector([
  { provide: ITCMD_PARAMETROS, useValue: fakeItcmdParametros }
]);

// ─── helpers de conveniência ────────────────────────────────────────────────

function svc() { return runInInjectionContext(injector, () => new CalculoService()); }

function quotaDe(nome: string, quotas: ReturnType<CalculoService['calcular']>['quotas']) {
  return quotas.find(q => q.herdeiro.nome === nome)!;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Casos base — sem cônjuge
// ─────────────────────────────────────────────────────────────────────────────

describe('CalculoService — sem cônjuge', () => {
  it('espólio vazio → herança 0, quotas vazias', () => {
    const r = svc().calcular(criarEspolio({ bens: [] }));
    expect(r.heranca).toBe(0);
    expect(r.quotas).toHaveLength(0);
  });

  it('1 filho recebe toda a herança', () => {
    const bens = [bemComum(100_000)];
    const herdeiros = [filho('Ana')];
    const r = svc().calcular(criarEspolio({ bens, herdeiros }));
    expect(r.heranca).toBe(100_000);
    expect(r.meacao).toBe(0);
    expect(r.quotas).toHaveLength(1);
    expect(quotaDe('Ana', r.quotas).valor).toBe(100_000);
  });

  it('2 filhos dividem igualmente', () => {
    const bens = [bemComum(200_000)];
    const herdeiros = [filho('Ana'), filho('Bia')];
    const r = svc().calcular(criarEspolio({ bens, herdeiros }));
    expect(quotaDe('Ana', r.quotas).valor).toBe(100_000);
    expect(quotaDe('Bia', r.quotas).valor).toBe(100_000);
  });

  it('3 filhos dividem em terços', () => {
    const bens = [bemComum(300_000)];
    const herdeiros = [filho('A'), filho('B'), filho('C')];
    const r = svc().calcular(criarEspolio({ bens, herdeiros }));
    r.quotas.forEach(q => expect(r2(q.valor)).toBe(100_000));
  });

  it('bens particulares entram na herança quando não há cônjuge', () => {
    const bens = [bemComum(60_000), bemParticular(40_000)];
    const herdeiros = [filho('Ana')];
    const r = svc().calcular(criarEspolio({ bens, herdeiros }));
    expect(r.totalComum).toBe(60_000);
    expect(r.totalParticular).toBe(40_000);
    expect(r.heranca).toBe(100_000);
    expect(quotaDe('Ana', r.quotas).valor).toBe(100_000);
  });

  it('pais (ascendentes) herdam quando não há descendentes', () => {
    const bens = [bemComum(100_000)];
    const herdeiros = [pai(), mae()];
    const r = svc().calcular(criarEspolio({ bens, herdeiros }));
    expect(r.quotas).toHaveLength(2);
    expect(r2(quotaDe('Pai', r.quotas).valor)).toBe(50_000);
    expect(r2(quotaDe('Mãe', r.quotas).valor)).toBe(50_000);
  });

  it('descendentes excluem ascendentes', () => {
    const bens = [bemComum(100_000)];
    const herdeiros = [filho('Ana'), pai()];
    const r = svc().calcular(criarEspolio({ bens, herdeiros }));
    expect(r.quotas).toHaveLength(1);
    expect(r.herdeiroDesconsiderados.map(h => h.nome)).toContain('Pai');
    expect(quotaDe('Ana', r.quotas).valor).toBe(100_000);
  });

  it('cônjuge fantasma (temConjuge=false) é desconsiderado', () => {
    const bens = [bemComum(100_000)];
    const herdeiros = [filho('Ana'), conjuge()];
    // temConjuge = false (padrão no helper)
    const r = svc().calcular(criarEspolio({ bens, herdeiros, temConjuge: false }));
    expect(r.herdeiroDesconsiderados.some(h => h.parentesco === 'Cônjuge/Companheiro(a)')).toBe(true);
    expect(quotaDe('Ana', r.quotas).valor).toBe(100_000);
  });

  it('nao inclui Outro na quota quando o filho do neto esta vivo', () => {
    const mariana = filho('Mariana', { falecido: false, id: 'mariana' });
    const jose = neto('Jose', { falecido: true, id: 'jose', ascendenteId: mariana.id });
    const rodrigo = outro('Rodrigo', { representaId: jose.id });
    const bens = [bemComum(120_000)];
    const herdeiros = [mariana, jose, rodrigo];
    const r = svc().calcular(criarEspolio({ bens, herdeiros }));

    expect(r.quotas).toHaveLength(1);
    expect(quotaDe('Mariana', r.quotas).valor).toBe(120_000);
    expect(r.quotas.find(q => q.herdeiro.nome === 'Rodrigo')).toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Comunhão parcial com cônjuge
// ─────────────────────────────────────────────────────────────────────────────

describe('CalculoService — comunhão parcial + cônjuge', () => {
  it('sem filhos: cônjuge recebe herança (bens comuns ÷ 2) + meação', () => {
    const bens = [bemComum(200_000)];
    const herdeiros = [conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'comunhao_parcial'
    }));
    expect(r.meacao).toBe(100_000);   // metade dos bens comuns
    expect(r.heranca).toBe(100_000);  // outra metade dos bens comuns
    const q = quotaDe('Cônjuge', r.quotas);
    expect(q.valor).toBe(200_000);    // meação + herança
    expect(q.meacao).toBe(100_000);
    expect(q.valorHeranca).toBe(100_000);
  });

  it('sem filhos, bens particulares: cônjuge herda particulares + meação dos comuns', () => {
    const bens = [bemComum(200_000), bemParticular(100_000)];
    const herdeiros = [conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'comunhao_parcial'
    }));
    expect(r.meacao).toBe(100_000);
    expect(r.heranca).toBe(200_000); // 100k comum + 100k particular
  });

  it('com 1 filho: cônjuge não concorre nos bens comuns (só particulares)', () => {
    // CP + descendente: cônjuge concorre apenas nos bens particulares
    const bens = [bemComum(200_000), bemParticular(100_000)];
    const herdeiros = [filho('Ana'), conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'comunhao_parcial'
    }));
    expect(r.meacao).toBe(100_000);
    // Herança comum = 100k; herança particular = 100k; herança total = 200k
    expect(r.heranca).toBe(200_000);
    // Ana recebe herança comum (100k) + metade da particular (50k) = 150k
    expect(r2(quotaDe('Ana', r.quotas).valor)).toBe(150_000);
    // Cônjuge recebe meação (100k) + metade da particular como herança (50k) = 150k
    const qConj = quotaDe('Cônjuge', r.quotas);
    expect(r2(qConj.meacao!)).toBe(100_000);
    expect(r2(qConj.valorHeranca!)).toBe(50_000);
    expect(r2(qConj.valor)).toBe(150_000);
  });

  it('Art. 1.832 — todos comuns, igualitário já ≥ 25%: divide igual', () => {
    // 1 filho comum + cônjuge; herança = 100k; igualitário = 50k cada (≥ 25k)
    const bens = [bemParticular(100_000)]; // apenas particular para isolar o caso
    const h1 = filho('Ana', { comum: true });
    const herdeiros = [h1, conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'comunhao_parcial'
    }));
    // herancaParticularLiq = 100k; 2 participantes → 50k cada
    const qConj = quotaDe('Cônjuge', r.quotas);
    expect(r2(qConj.valorHeranca!)).toBe(50_000);
    expect(r2(quotaDe('Ana', r.quotas).valor)).toBe(50_000);
  });

  it('Art. 1.832 — todos comuns, 4 filhos: cônjuge garante 25%', () => {
    // 4 filhos comuns + cônjuge; igualitário = 100k/5 = 20k (< 25k)
    const bens = [bemParticular(100_000)];
    const herdeiros = [
      filho('F1', { comum: true }), filho('F2', { comum: true }),
      filho('F3', { comum: true }), filho('F4', { comum: true }),
      conjuge()
    ];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'comunhao_parcial'
    }));
    const qConj = quotaDe('Cônjuge', r.quotas);
    expect(r2(qConj.valorHeranca!)).toBe(25_000); // mínimo 25%
    // cada filho = (100k - 25k) / 4 = 18750
    expect(r2(quotaDe('F1', r.quotas).valor)).toBe(18_750);
  });

  it('Art. 1.832 — filho exclusivo presente: divide igualmente sem mínimo', () => {
    // 1 filho exclusivo + cônjuge
    const bens = [bemParticular(100_000)];
    const herdeiros = [filho('Ana', { comum: false }), conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'comunhao_parcial'
    }));
    // divisão igualitária: 50k cada
    const qConj = quotaDe('Cônjuge', r.quotas);
    expect(r2(qConj.valorHeranca!)).toBe(50_000); // sem mínimo garantido
    expect(r2(quotaDe('Ana', r.quotas).valor)).toBe(50_000);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Comunhão universal com cônjuge
// ─────────────────────────────────────────────────────────────────────────────

describe('CalculoService — comunhão universal + cônjuge', () => {
  it('sem filhos: cônjuge herda tudo + meação', () => {
    const bens = [bemComum(200_000)];
    const herdeiros = [conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'comunhao_universal'
    }));
    expect(r.meacao).toBe(100_000);
    expect(r.heranca).toBe(100_000);
  });

  it('com filhos: cônjuge recebe só meação (herança=0 no cálculo interno)', () => {
    const bens = [bemComum(200_000)];
    const herdeiros = [filho('Ana'), conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'comunhao_universal'
    }));
    expect(r.meacao).toBe(100_000);
    expect(r.heranca).toBe(100_000);
    const qConj = quotaDe('Cônjuge', r.quotas);
    expect(r2(qConj.valorHeranca!)).toBe(0);     // cônjuge: sem herança
    expect(r2(qConj.valor)).toBe(100_000);        // só meação
    expect(r2(quotaDe('Ana', r.quotas).valor)).toBe(100_000);
  });

  it('com 2 filhos: herança dividida entre filhos, cônjuge só meação', () => {
    const bens = [bemComum(300_000)];
    const herdeiros = [filho('A'), filho('B'), conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'comunhao_universal'
    }));
    expect(r2(quotaDe('A', r.quotas).valor)).toBe(75_000);
    expect(r2(quotaDe('B', r.quotas).valor)).toBe(75_000);
    expect(r2(quotaDe('Cônjuge', r.quotas).valor)).toBe(150_000); // meação apenas
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Separação convencional e obrigatória
// ─────────────────────────────────────────────────────────────────────────────

describe('CalculoService — separação de bens', () => {
  it('separação convencional sem filhos: cônjuge herda igualmente com outros', () => {
    const bens = [bemComum(100_000)];
    const herdeiros = [pai(), conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'separacao_convencional'
    }));
    expect(r.meacao).toBe(0);
    expect(r.heranca).toBe(100_000);
    expect(r2(quotaDe('Cônjuge', r.quotas).valor)).toBe(50_000);
  });

  it('separação convencional + filho: cônjuge concorre igualmente', () => {
    const bens = [bemComum(200_000)];
    const herdeiros = [filho('Ana'), conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'separacao_convencional'
    }));
    expect(r.meacao).toBe(0);
    expect(r2(quotaDe('Ana', r.quotas).valor)).toBe(100_000);
    expect(r2(quotaDe('Cônjuge', r.quotas).valor)).toBe(100_000);
  });

  it('separação obrigatória + filho: cônjuge excluído da herança', () => {
    const bens = [bemComum(200_000)];
    const herdeiros = [filho('Ana'), conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'separacao_obrigatoria'
    }));
    expect(r.meacao).toBe(0);
    expect(r.quotas.some(q => q.herdeiro.parentesco === 'Cônjuge')).toBe(false);
    expect(r.herdeiroDesconsiderados.some(h => h.parentesco === 'Cônjuge/Companheiro(a)')).toBe(true);
    expect(r2(quotaDe('Ana', r.quotas).valor)).toBe(200_000);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Dívidas
// ─────────────────────────────────────────────────────────────────────────────

describe('CalculoService — dívidas', () => {
  it('dívida sem cônjuge reduz herança integralmente', () => {
    const bens = [bemComum(100_000)];
    const dividas = [divida(20_000)];
    const herdeiros = [filho('Ana')];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, dividas }));
    expect(r.heranca).toBe(80_000);
    expect(r.totalDividas).toBe(20_000);
    expect(quotaDe('Ana', r.quotas).valor).toBe(80_000);
  });

  it('dívida maior que herança → herança = 0', () => {
    const bens = [bemComum(50_000)];
    const dividas = [divida(100_000)];
    const herdeiros = [filho('Ana')];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, dividas }));
    expect(r.heranca).toBe(0);
    expect(quotaDe('Ana', r.quotas).valor).toBe(0);
  });

  it('dívida CP: meação é bruta (não afetada), herança reduzida proporcionalmente', () => {
    // bens comuns = 200k → meação = 100k (bruto), PI = 100k
    // dívida = 40k → herança = max(0, 100k - 40k) = 60k
    const bens = [bemComum(200_000)];
    const dividas = [divida(40_000)];
    const herdeiros = [conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, dividas, temConjuge: true, regimeBens: 'comunhao_parcial'
    }));
    expect(r.meacao).toBe(100_000); // meação bruta, inalterada
    expect(r.heranca).toBe(60_000);
  });

  it('dívida CP com bens comuns e particulares: proporções aplicadas ao PL', () => {
    // comuns = 200k → meação = 100k (bruto), PI = 100k + 100k = 200k
    // propComum = 50%, propParticular = 50%
    // dívida = 50k → herança = max(0, 200k - 50k) = 150k
    // herancaComumLiq = 75k, herancaParticularLiq = 75k
    const bens = [bemComum(200_000), bemParticular(100_000)];
    const dividas = [divida(50_000)];
    const herdeiros = [conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, dividas, temConjuge: true, regimeBens: 'comunhao_parcial'
    }));
    expect(r.meacao).toBe(100_000); // meação bruta de comuns
    expect(r.heranca).toBe(150_000);
    expect(r2(r.herancaComumLiq + r.herancaParticularLiq)).toBe(r.heranca);
  });

  it('patrimonioInventariavel = totalBruto - meacao', () => {
    const bens = [bemComum(400_000), bemParticular(200_000)];
    const herdeiros = [conjuge(), filho('Ana')];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'comunhao_parcial'
    }));
    // meação = 400k/2 = 200k; PI = 200k + 200k = 400k
    expect(r.meacao).toBe(200_000);
    expect(r.patrimonioInventariavel).toBe(400_000);
  });

  it('cotaDivida calculada corretamente', () => {
    const bens = [bemComum(100_000)];
    const dividas = [divida(20_000)];
    const herdeiros = [filho('A'), filho('B')];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, dividas }));
    // Bruto = 100k; líquido = 80k; por herdeiro: bruto=50k, líquido=40k → cotaDivida=10k
    expect(quotaDe('A', r.quotas).cotaDivida).toBe(10_000);
    expect(quotaDe('B', r.quotas).cotaDivida).toBe(10_000);
    expect(quotaDe('A', r.quotas).valorBruto).toBe(50_000);
  });

  it('totalDividas = soma de todas as dívidas (sem reembolsos)', () => {
    const bens = [bemComum(300_000)];
    const dividas = [divida(15_000), divida(5_000)];
    const herdeiros = [filho('Ana')];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, dividas }));
    expect(r.totalDividas).toBe(20_000);
  });

  it('reembolsos não contam em totalDividas nem reduzem herança', () => {
    const bens = [bemComum(300_000)];
    const f1 = filho('Ana');
    const f2 = filho('Bia');
    const herdeiros = [f1, f2];
    const reembolsos = [reembolso(f1.id, 30_000)];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, reembolsos }));
    expect(r.totalDividas).toBe(0);
    expect(r.totalReembolsos).toBe(0);    // reembolso desativado
    expect(r.heranca).toBe(300_000);      // herança não é afetada por reembolso
  });

  it('dívidas reduzem herança; reembolso é ignorado', () => {
    const bens = [bemComum(300_000)];
    const f1 = filho('Ana');
    const f2 = filho('Bia');
    const herdeiros = [f1, f2];
    const dividas = [divida(10_000)];
    const reembolsos = [reembolso(f1.id, 20_000)];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, dividas, reembolsos }));
    expect(r.totalDividas).toBe(10_000);
    expect(r.totalReembolsos).toBe(0);    // reembolso desativado
    expect(r.heranca).toBe(290_000);      // 300k - 10k (apenas dívidas)
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Colação
// ─────────────────────────────────────────────────────────────────────────────

describe('CalculoService — colação', () => {
  it('colação reduz quota do herdeiro', () => {
    const bens = [bemComum(300_000)];
    const f1 = filho('Ana');
    const f2 = filho('Bia');
    const herdeiros = [f1, f2];
    const colacoes = [colacao(f1.id, 50_000)];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, colacoes }));
    // Patrimônio ajustado = 300k + 50k = 350k; quotaTeorica cada = 175k
    // Ana: 175k - 50k (colação) = 125k; Bia: 175k
    expect(r2(quotaDe('Ana', r.quotas).valor)).toBe(125_000);
    expect(r2(quotaDe('Bia', r.quotas).valor)).toBe(175_000);
    expect(r.totalColacoes).toBe(50_000);
    expect(r.patrimonioAjustado).toBe(350_000);
  });

  it('colação maior que quota → herdeiro recebe 0, valorDevido > 0', () => {
    // Com 2 herdeiros: patrimonioAjustado = heranca + colacao = 300k
    // quotaTeorica Ana = 150k; colacao Ana = 200k → saldo = -50k → valor = 0
    const bens = [bemComum(100_000)];
    const f1 = filho('Ana');
    const f2 = filho('Bia');
    const herdeiros = [f1, f2];
    const colacoes = [colacao(f1.id, 200_000)];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, colacoes }));
    const q = quotaDe('Ana', r.quotas);
    expect(q.valor).toBe(0);
    expect(q.valorDevido).toBeGreaterThan(0);
  });

  it('ascendente não entra em colação', () => {
    const bens = [bemComum(100_000)];
    const p = pai();
    const herdeiros = [p];
    const colacoes = [colacao(p.id, 20_000)]; // pai não é herdeiro necessário
    const r = svc().calcular(criarEspolio({ bens, herdeiros, colacoes }));
    expect(r.totalColacoes).toBe(0); // colação não se aplica
    expect(quotaDe('Pai', r.quotas).valorColacao).toBe(0);
  });

  it('colação de filho falecido redistribuída para netos representantes', () => {
    const f1 = filho('Pai Falecido', { falecido: true });
    const n1 = neto('Neto1', { representaId: f1.id });
    const n2 = neto('Neto2', { representaId: f1.id });
    const bens = [bemComum(300_000)];
    const herdeiros = [f1, n1, n2];
    const colacoes = [colacao(f1.id, 60_000)]; // 60k dividido entre 2 netos
    const r = svc().calcular(criarEspolio({ bens, herdeiros, colacoes }));
    expect(quotaDe('Neto1', r.quotas).valorColacao).toBe(30_000);
    expect(quotaDe('Neto2', r.quotas).valorColacao).toBe(30_000);
  });

  it('colação de neto pré-morto desce para o representante final', () => {
    const mariana = filho('Mariana', { falecido: true, id: 'mariana' });
    const jose = neto('Jose', { falecido: true, id: 'jose', representaId: mariana.id });
    const rodrigo = outro('Rodrigo', { representaId: jose.id });
    const bens = [bemComum(300_000)];
    const herdeiros = [mariana, jose, rodrigo];
    const colacoes = [colacao(jose.id, 40_000)];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, colacoes }));
    expect(quotaDe('Rodrigo', r.quotas).valorColacao).toBe(40_000);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Testamento
// ─────────────────────────────────────────────────────────────────────────────

describe('CalculoService — testamento', () => {
  it('testamento reduz herança distribuível entre legítimos', () => {
    const bens = [bemComum(200_000)];
    const f1 = filho('Ana');
    const f2 = filho('Bia');
    const herdeiros = [f1, f2];
    const itensTestamento = [itemTestamento(f1.id, 50_000)]; // dentro da parte disponível (100k)
    const r = svc().calcular(criarEspolio({ bens, herdeiros, itensTestamento }));
    // herança = 200k; testamento = 50k; herancaBase = 200k - 50k = 150k → 75k cada
    // Ana: 75k (quota) + 50k (testamento) = 125k total; Bia: 75k
    expect(r2(quotaDe('Ana', r.quotas).valorTestamento)).toBe(50_000);
    expect(r2(quotaDe('Ana', r.quotas).valorTotal)).toBe(125_000);
    expect(r2(quotaDe('Bia', r.quotas).valorTotal)).toBe(75_000);
  });

  it('testamento acima da parte disponível → alerta sem reducao proporcional', () => {
    const bens = [bemComum(100_000)];
    const f1 = filho('Ana');
    const f2 = filho('Bia');
    const herdeiros = [f1, f2];
    // parteDisponivel = 50k; testamento = 100k (excede)
    const itensTestamento = [
      itemTestamento(f1.id, 60_000),
      itemTestamento(f2.id, 40_000)
    ];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, itensTestamento }));
    // testamentoExcedente = true mas valores NÃO são reduzidos
    expect(r.testamentoExcedente).toBe(true);
    expect(r.testamentoDistribuido).toBe(100_000);
    expect(r2(quotaDe('Ana', r.quotas).valorTestamento)).toBe(60_000);
    expect(r2(quotaDe('Bia', r.quotas).valorTestamento)).toBe(40_000);
    // herancaBase = max(0, 100k - 100k) = 0 → quota de herança = 0
    expect(r2(quotaDe('Ana', r.quotas).valor)).toBe(0);
    expect(r2(quotaDe('Bia', r.quotas).valor)).toBe(0);
  });

  it('testamento para herdeiro fora da vocação hereditária', () => {
    const bens = [bemComum(200_000)];
    const f1 = filho('Ana');
    const sobr = { id: 'sobrinho-1', nome: 'Sobrinho', parentesco: 'Outro', falecido: false, representaId: null };
    const herdeiros = [f1, sobr];
    const itensTestamento = [itemTestamento(sobr.id, 50_000)];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, itensTestamento }));
    const qSobr = quotaDe('Sobrinho', r.quotas);
    expect(qSobr).toBeDefined();
    expect(qSobr.valorTestamento).toBe(50_000);
    expect(qSobr.valor).toBe(0); // sem quota hereditária
  });

  it('ignora testamento vinculado a herdeiro pré-morto', () => {
    const f1 = filho('Pai Falecido', { falecido: true });
    const n1 = neto('Neto1', { representaId: f1.id });
    const n2 = neto('Neto2', { representaId: f1.id });
    const bens = [bemComum(200_000)];
    const herdeiros = [f1, n1, n2];
    const itensTestamento = [itemTestamento(f1.id, 60_000)];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, itensTestamento }));
    expect(r.quotas.find(q => q.herdeiro.nome === 'Neto1')?.valorTestamento ?? 0).toBe(0);
    expect(r.quotas.find(q => q.herdeiro.nome === 'Neto2')?.valorTestamento ?? 0).toBe(0);
    expect(r.testamentoDistribuido).toBe(0);
  });

  it('ignora testamento de neto pré-morto mesmo com representante final', () => {
    const mariana = filho('Mariana', { falecido: true, id: 'mariana' });
    const jose = neto('Jose', { falecido: true, id: 'jose', representaId: mariana.id });
    const rodrigo = outro('Rodrigo', { representaId: jose.id });
    const bens = [bemComum(200_000)];
    const herdeiros = [mariana, jose, rodrigo];
    const itensTestamento = [itemTestamento(jose.id, 60_000)];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, itensTestamento }));
    expect(r.quotas.find(q => q.herdeiro.nome === 'Rodrigo')?.valorTestamento ?? 0).toBe(0);
    expect(r.testamentoDistribuido).toBe(0);
  });

  it('recalcula item percentual pelo valor atual do bem ao calcular quotas', () => {
    const bem = { ...bemComum(200_000), id: 'bem-1' };
    const f1 = filho('Ana');
    const f2 = filho('Bia');
    const itensTestamento = [
      {
        id: 'testamento-1',
        herdeiroId: f1.id,
        bemId: bem.id,
        modo: 'percentual' as const,
        percentualBem: 25,
        valor: 10_000,
      },
    ];

    const r = svc().calcular(criarEspolio({ bens: [bem], herdeiros: [f1, f2], itensTestamento }));

    expect(r.testamentoDistribuido).toBe(50_000);
    expect(r2(quotaDe('Ana', r.quotas).valorTestamento)).toBe(50_000);
    expect(r2(quotaDe('Ana', r.quotas).valorTotal)).toBe(125_000);
    expect(r2(quotaDe('Bia', r.quotas).valorTotal)).toBe(75_000);
  });

  it('parteDisponivel = heranca / 2', () => {
    const bens = [bemComum(200_000)];
    const herdeiros = [filho('Ana')];
    const r = svc().calcular(criarEspolio({ bens, herdeiros }));
    expect(r.parteDisponivel).toBe(100_000);
    expect(r.legitima).toBe(100_000);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. Reembolso
// ─────────────────────────────────────────────────────────────────────────────

describe('CalculoService — reembolso (desativado)', () => {
  it('reembolso não reduz herança nem gera valorReembolso', () => {
    const bens = [bemComum(300_000)];
    const f1 = filho('Ana');
    const f2 = filho('Bia');
    const herdeiros = [f1, f2];
    const reembolsos = [reembolso(f1.id, 30_000)];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, reembolsos }));
    expect(r.totalReembolsos).toBe(0);
    expect(r.heranca).toBe(300_000);
    const qAna = quotaDe('Ana', r.quotas);
    expect(qAna.valorReembolso).toBe(0);
    expect(r2(qAna.valor)).toBe(150_000); // divisão igual sem interferência de reembolso
  });

  it('totalReembolsos é sempre 0 independentemente dos dados persistidos', () => {
    const bens = [bemComum(200_000)];
    const f1 = filho('Ana');
    const reembolsos = [reembolso(f1.id, 20_000)];
    const r = svc().calcular(criarEspolio({ bens, herdeiros: [f1], reembolsos, estadoItcmd: 'RS' }));
    expect(r.totalReembolsos).toBe(0);
    const qAna = quotaDe('Ana', r.quotas);
    expect(qAna.valorReembolso).toBe(0);
    expect(qAna.valorTotal).toBe(qAna.valor + qAna.valorTestamento);
  });

  it('reembolso não afeta meação do cônjuge (meação calculada sobre bruto)', () => {
    const bens = [bemComum(200_000)];
    const f1 = filho('Ana');
    const conj = conjuge();
    const herdeiros = [f1, conj];
    const reembolsos = [reembolso(f1.id, 20_000)];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, reembolsos, temConjuge: true, regimeBens: 'comunhao_parcial'
    }));
    expect(r.meacao).toBe(100_000);
    expect(r.totalReembolsos).toBe(0);
  });

  it('reembolso de herdeiro pré-morto também é ignorado', () => {
    const bens = [bemComum(300_000)];
    const ana = filho('Ana', { falecido: true });
    const bia = filho('Bia');
    const r = svc().calcular(criarEspolio({
      bens,
      herdeiros: [ana, bia],
      reembolsos: [reembolso(ana.id, 30_000)]
    }));
    expect(r.totalReembolsos).toBe(0);
    expect(r.heranca).toBe(300_000);
    expect(r.quotas.find(q => q.herdeiro.nome === 'Bia')?.valorReembolso ?? 0).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 9. Representação por estirpe (netos)
// ─────────────────────────────────────────────────────────────────────────────

describe('CalculoService — representação por estirpe', () => {
  it('neto representante herda a quota do pai falecido', () => {
    const f1 = filho('Filho Vivo');
    const f2 = filho('Filho Falecido', { falecido: true });
    const n1 = neto('Neto1', { representaId: f2.id });
    const bens = [bemComum(200_000)];
    const herdeiros = [f1, f2, n1];
    const r = svc().calcular(criarEspolio({ bens, herdeiros }));
    // 2 estirpes: filho vivo e estirpe do falecido (neto1)
    // Cada estirpe = 100k; Neto1 sozinho na estirpe → 100k
    expect(r2(quotaDe('Filho Vivo', r.quotas).valor)).toBe(100_000);
    expect(r2(quotaDe('Neto1', r.quotas).valor)).toBe(100_000);
    expect(r.herdeiroDesconsiderados.some(h => h.nome === 'Filho Falecido')).toBe(true);
  });

  it('neto com apenas ascendenteId pre-morto herda a quota da estirpe', () => {
    const f1 = filho('Filho Falecido', { falecido: true, id: 'filho-falecido' });
    const n1 = neto('Neto1', { ascendenteId: f1.id, representaId: null });
    const bens = [bemComum(200_000)];
    const r = svc().calcular(criarEspolio({ bens, herdeiros: [f1, n1] }));

    expect(r2(quotaDe('Neto1', r.quotas).valor)).toBe(200_000);
  });

  it('2 netos dividem a quota da estirpe', () => {
    const f1 = filho('Filho Falecido', { falecido: true });
    const n1 = neto('Neto1', { representaId: f1.id });
    const n2 = neto('Neto2', { representaId: f1.id });
    const bens = [bemComum(300_000)];
    const herdeiros = [f1, n1, n2];
    const r = svc().calcular(criarEspolio({ bens, herdeiros }));
    // 1 estirpe → 300k dividido entre 2 netos = 150k cada
    expect(r2(quotaDe('Neto1', r.quotas).valor)).toBe(150_000);
    expect(r2(quotaDe('Neto2', r.quotas).valor)).toBe(150_000);
  });

  it('neto direto sem filho vivo herda diretamente', () => {
    const n1 = neto('Neto1');
    const n2 = neto('Neto2');
    const bens = [bemComum(200_000)];
    const herdeiros = [n1, n2];
    const r = svc().calcular(criarEspolio({ bens, herdeiros }));
    expect(r2(quotaDe('Neto1', r.quotas).valor)).toBe(100_000);
    expect(r2(quotaDe('Neto2', r.quotas).valor)).toBe(100_000);
  });

  it('neto direto com filho vivo presente é desconsiderado', () => {
    const f1 = filho('Filho Vivo');
    const n1 = neto('Neto Direto'); // sem representaId
    const bens = [bemComum(200_000)];
    const herdeiros = [f1, n1];
    const r = svc().calcular(criarEspolio({ bens, herdeiros }));
    expect(r.quotas.some(q => q.herdeiro.nome === 'Neto Direto')).toBe(false);
    expect(r.herdeiroDesconsiderados.some(h => h.nome === 'Neto Direto')).toBe(true);
    expect(quotaDe('Filho Vivo', r.quotas).valor).toBe(200_000);
  });

  it('filho falecido sem netos é desconsiderado', () => {
    const f1 = filho('Filho Vivo');
    const f2 = filho('Filho Falecido', { falecido: true }); // sem netos
    const bens = [bemComum(200_000)];
    const herdeiros = [f1, f2];
    const r = svc().calcular(criarEspolio({ bens, herdeiros }));
    expect(r.quotas.some(q => q.herdeiro.nome === 'Filho Falecido')).toBe(false);
    expect(r.herdeiroDesconsiderados.some(h => h.nome === 'Filho Falecido')).toBe(true);
    expect(quotaDe('Filho Vivo', r.quotas).valor).toBe(200_000);
  });

  it('Art. 1.832: neto representante herda `comum` do pai', () => {
    // Pai falecido era exclusivo → divisão igualitária cônjuge + estirpe
    const f1 = filho('Pai Exclusivo', { falecido: true, comum: false });
    const n1 = neto('Neto', { representaId: f1.id });
    const bens = [bemParticular(100_000)];
    const herdeiros = [f1, n1, conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'comunhao_parcial'
    }));
    // Descendente exclusivo → divisão igualitária; 2 participantes → 50k cada
    expect(r2(quotaDe('Cônjuge', r.quotas).valorHeranca!)).toBe(50_000);
    expect(r2(quotaDe('Neto', r.quotas).valor)).toBe(50_000);
  });

  it('representante final recebe a quota inteira da cadeia quando é o único ramo vivo', () => {
    const mariana = filho('Mariana', { falecido: true, id: 'mariana' });
    const jose = neto('Jose', { falecido: true, id: 'jose', representaId: mariana.id });
    const rodrigo = outro('Rodrigo', { representaId: jose.id });
    const bens = [bemComum(120_000)];
    const herdeiros = [mariana, jose, rodrigo];
    const r = svc().calcular(criarEspolio({ bens, herdeiros }));
    expect(r2(quotaDe('Rodrigo', r.quotas).valor)).toBe(120_000);
  });

  it('cadeia de representação preserva o peso por ramo da estirpe', () => {
    const mariana = filho('Mariana', { falecido: true, id: 'mariana' });
    const jose = neto('Jose', { falecido: true, id: 'jose', representaId: mariana.id });
    const clara = neto('Clara', { representaId: mariana.id });
    const rodrigo = outro('Rodrigo', { representaId: jose.id });
    const bens = [bemComum(100_000)];
    const herdeiros = [mariana, jose, clara, rodrigo];
    const r = svc().calcular(criarEspolio({ bens, herdeiros }));
    expect(r2(quotaDe('Clara', r.quotas).valor)).toBe(50_000);
    expect(r2(quotaDe('Rodrigo', r.quotas).valor)).toBe(50_000);
  });

  it('Art. 1.832: representante final herda comum do ascendente na cadeia', () => {
    const paiExclusivo = filho('Pai Exclusivo', { falecido: true, comum: false, id: 'pai-exclusivo' });
    const netoFalecido = neto('Neto Falecido', { falecido: true, id: 'neto-falecido', representaId: paiExclusivo.id });
    const rodrigo = outro('Rodrigo', { representaId: netoFalecido.id });
    const bens = [bemParticular(100_000)];
    const herdeiros = [paiExclusivo, netoFalecido, rodrigo, conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'comunhao_parcial'
    }));
    expect(r2(quotaDe('Cônjuge', r.quotas).valorHeranca!)).toBe(50_000);
    expect(r2(quotaDe('Rodrigo', r.quotas).valor)).toBe(50_000);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 10. ITCMD
// ─────────────────────────────────────────────────────────────────────────────

describe('CalculoService — ITCMD', () => {
  it('sem estado selecionado: ITCMD = 0', () => {
    const bens = [bemComum(200_000)];
    const herdeiros = [filho('Ana')];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, estadoItcmd: null }));
    expect(quotaDe('Ana', r.quotas).imposto).toBe(0);
  });

  it('RS progressivo: valor na faixa isenta (até 2000 UPF-RS = 56.652,80) → 0%', () => {
    const bens = [bemComum(50_000)]; // 50k < 2.000 × 28,3264 = 56.652,80
    const herdeiros = [filho('Ana')];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, estadoItcmd: 'RS' }));
    expect(quotaDe('Ana', r.quotas).imposto).toBe(0);
    expect(quotaDe('Ana', r.quotas).impostoEfetivo).toBe(0);
  });

  it('RS progressivo: R$ 708.000 → faixas marginais 0%/3%/4%', () => {
    // UPF-RS 28,3264: isento até 56.652,80; 3% até 283.264; 4% até 849.792
    // base 708k: faixa 0% + faixa 3% + faixa 4% marginal
    const upfRs = UPF_RS;
    const isento = 2_000 * upfRs;      // 56.652,80
    const lim3pct = 10_000 * upfRs;    // 283.264,00
    const esperado = (lim3pct - isento) * 0.03 + (708_000 - lim3pct) * 0.04;
    const bens = [bemComum(708_000)];
    const herdeiros = [filho('Ana')];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, estadoItcmd: 'RS' }));
    expect(r2(quotaDe('Ana', r.quotas).imposto)).toBe(r2(esperado));
    expect(quotaDe('Ana', r.quotas).impostoEfetivo).toBeCloseTo(esperado / 708_000 * 100, 4);
  });

  it('ITCMD cônjuge: meação isenta; base = apenas valorHeranca', () => {
    // CP sem filhos; bens comuns = 100k → meação = 50k, herança = 50k
    // 50k < 56.640 (2000 UFPS) → faixa 0%
    const bens = [bemComum(100_000)];
    const herdeiros = [conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'comunhao_parcial', estadoItcmd: 'RS'
    }));
    const qConj = quotaDe('Cônjuge', r.quotas);
    expect(r2(qConj.meacao!)).toBe(50_000);
    expect(r2(qConj.valorHeranca!)).toBe(50_000);
    // base ITCMD = 50k < 56.640 → 0%
    expect(qConj.imposto).toBe(0);
    expect(qConj.impostoEfetivo).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 11. Campos derivados — legitima, parteDisponivel, totalPatrimonio
// ─────────────────────────────────────────────────────────────────────────────

describe('CalculoService — campos derivados', () => {
  it('totalPatrimonio = meacao + heranca', () => {
    const bens = [bemComum(200_000)];
    const herdeiros = [filho('Ana'), conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'comunhao_parcial'
    }));
    expect(r.totalPatrimonio).toBe(r.meacao + r.heranca);
  });

  it('legitima = heranca/2 + totalColacoes', () => {
    const bens = [bemComum(200_000)];
    const f1 = filho('Ana');
    const herdeiros = [f1];
    const colacoes = [colacao(f1.id, 40_000)];
    const r = svc().calcular(criarEspolio({ bens, herdeiros, colacoes }));
    expect(r.legitima).toBe(r.heranca / 2 + r.totalColacoes);
  });

  it('avisoDivergencia = true quando há desconsiderados', () => {
    const bens = [bemComum(100_000)];
    const herdeiros = [filho('Ana'), pai()];
    const r = svc().calcular(criarEspolio({ bens, herdeiros }));
    expect(r.avisoDivergencia).toBe(true);
  });

  it('percentual dos herdeiros soma ≈ 100% (sem dívidas)', () => {
    const bens = [bemComum(300_000)];
    const herdeiros = [filho('A'), filho('B'), filho('C')];
    const r = svc().calcular(criarEspolio({ bens, herdeiros }));
    const totalPct = r.quotas.reduce((s, q) => s + q.percentual, 0);
    expect(r2(totalPct)).toBe(100);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 12. Gaps de cobertura — casos de fronteira
// ─────────────────────────────────────────────────────────────────────────────

describe('CalculoService — Art. 1.832 em separação convencional', () => {
  it('SC + 4 filhos comuns: cônjuge garante mínimo 25%', () => {
    // Divisão igualitária daria 20% each (100k / 5 = 20k) — abaixo do mínimo
    // Cônjuge deve ficar com 25k; filhos dividem 75k / 4 = 18.750 each
    const bens = [bemComum(100_000)];
    const herdeiros = [
      filho('A'), filho('B'), filho('C'), filho('D'),
      conjuge()
    ];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'separacao_convencional'
    }));
    const qConjuge = quotaDe('Cônjuge', r.quotas);
    const qFilho = quotaDe('A', r.quotas);
    expect(r2(qConjuge.valor)).toBe(25_000);
    expect(r2(qFilho.valor)).toBe(18_750);
  });

  it('SC + 2 filhos comuns: divisão igualitária já ≥ 25% — usa igualitária', () => {
    // 100k / 3 ≈ 33.3k > 25k → não aplica o mínimo forçado
    const bens = [bemComum(100_000)];
    const herdeiros = [filho('A'), filho('B'), conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'separacao_convencional'
    }));
    const qConjuge = quotaDe('Cônjuge', r.quotas);
    const qFilho = quotaDe('A', r.quotas);
    expect(r2(qConjuge.valor)).toBe(r2(qFilho.valor));
  });
});

describe('CalculoService — comunhão universal + dívidas', () => {
  it('CU: meação é bruta, dívida reduz apenas herança', () => {
    // Pool = 200k; meação bruta = 100k; PI = 100k; dívida = 40k → herança = 60k
    const bens = [bemComum(200_000)];
    const dividas = [divida(40_000)];
    const herdeiros = [filho('Ana'), conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, dividas, herdeiros, temConjuge: true, regimeBens: 'comunhao_universal'
    }));
    expect(r.meacao).toBe(100_000); // meação bruta, inalterada
    expect(r.heranca).toBe(60_000);
  });

  it('CU: dívida que excede o PI → herança = 0', () => {
    // meação = 50k (bruta); PI = 50k; dívida = 120k → herança = max(0, 50k - 120k) = 0
    const bens = [bemComum(100_000)];
    const dividas = [divida(120_000)];
    const herdeiros = [filho('Ana'), conjuge()];
    const r = svc().calcular(criarEspolio({
      bens, dividas, herdeiros, temConjuge: true, regimeBens: 'comunhao_universal'
    }));
    expect(r.heranca).toBe(0);
    expect(r.meacao).toBeGreaterThanOrEqual(0);
  });
});

describe('CalculoService — colação do cônjuge', () => {
  it('CP: colação do cônjuge não reduz a meação (só reduz a herança recebida)', () => {
    // Bens comuns = 200k; CP sem bens particulares
    // Meação = 100k (calculada sobre brutos — colação não toca)
    // Herança particular do cônjuge = 0 → quotaTeorica = 100k + 0 = 100k
    // Colação = 30k → saldoFinal = 70k; valorHeranca = max(0, 70k - 100k) = 0
    // meação na quota final permanece 100k
    const bens = [bemComum(200_000)];
    const c = conjuge();
    const f = filho('Ana');
    const colacoes = [colacao(c.id, 30_000)];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros: [f, c], colacoes, temConjuge: true, regimeBens: 'comunhao_parcial'
    }));
    // Meação do resultado (campo global) deve ser 100k
    expect(r.meacao).toBe(100_000);
    // Valor total recebido pelo cônjuge = meação (100k) + herança ajustada (0 após colação)
    const qConjuge = quotaDe('Cônjuge', r.quotas);
    expect(r2(qConjuge.valor)).toBe(70_000); // 100k meação + 0 herança - 30k colação
  });

  it('CP: filho tem colação; meação do cônjuge inalterada', () => {
    const bens = [bemComum(100_000)];
    const c = conjuge();
    const f = filho('Ana');
    const colacoes = [colacao(f.id, 20_000)];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros: [f, c], colacoes, temConjuge: true, regimeBens: 'comunhao_parcial'
    }));
    expect(r.meacao).toBe(50_000);
  });
});

describe('CalculoService — parteDisponivel com colação', () => {
  it('colação não eleva parteDisponivel (permanece herança/2)', () => {
    // herança = 50k; colação = 20k
    // parteDisponivel deve ser 25k (herança/2), não 35k (patrimonioAjustado/2)
    // legítima = 25k + 20k = 45k
    const bens = [bemComum(100_000)];
    const c = conjuge();
    const f = filho('Ana');
    const colacoes = [colacao(f.id, 20_000)];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros: [f, c], colacoes, temConjuge: true, regimeBens: 'comunhao_parcial'
    }));
    expect(r.parteDisponivel).toBe(r.heranca / 2);
    expect(r.legitima).toBe(r.heranca / 2 + r.totalColacoes);
  });
});

describe('CalculoService — herança colateral', () => {
  it('dois irmãos bilaterais dividem em partes iguais', () => {
    const i1 = irmao('Ana');
    const i2 = irmao('Carlos');
    const e = criarEspolio({ herdeiros: [i1, i2], bens: [bemParticular(120_000)] });
    const { quotas } = svc().calcular(e);
    expect(r2(quotaDe('Ana', quotas).valor)).toBe(60_000);
    expect(r2(quotaDe('Carlos', quotas).valor)).toBe(60_000);
  });

  it('bilateral recebe o dobro do unilateral (Art. 1.841)', () => {
    const iBi = irmao('Bi');
    const iUni = irmao('Uni', { natureza: 'UNILATERAL' });
    const e = criarEspolio({ herdeiros: [iBi, iUni], bens: [bemParticular(300_000)] });
    const { quotas } = svc().calcular(e);
    expect(r2(quotaDe('Bi', quotas).valor)).toBe(200_000);
    expect(r2(quotaDe('Uni', quotas).valor)).toBe(100_000);
  });


  it('sobrinho recebe quota do irmão bilateral pré-morto por representação', () => {
    const irmaoFalecido = irmao('Pedro', { falecido: true });
    const sob = sobrinho('Maria', { ascendenteId: irmaoFalecido.id });
    const irmaoVivo = irmao('Carlos');
    const e = criarEspolio({
      herdeiros: [irmaoFalecido, sob, irmaoVivo],
      bens: [bemParticular(300_000)]
    });
    const { quotas } = svc().calcular(e);
    expect(r2(quotaDe('Carlos', quotas).valor)).toBe(150_000);
    expect(r2(quotaDe('Maria', quotas).valor)).toBe(150_000);
  });

  it('dois sobrinhos de um irmão pré-morto dividem a quota desse irmão', () => {
    const irmaoFalecido = irmao('Pedro', { falecido: true });
    const sob1 = sobrinho('Maria', { ascendenteId: irmaoFalecido.id });
    const sob2 = sobrinho('José', { ascendenteId: irmaoFalecido.id });
    const e = criarEspolio({
      herdeiros: [irmaoFalecido, sob1, sob2],
      bens: [bemParticular(100_000)]
    });
    const { quotas } = svc().calcular(e);
    expect(r2(quotaDe('Maria', quotas).valor)).toBe(50_000);
    expect(r2(quotaDe('José', quotas).valor)).toBe(50_000);
  });

  it('sobrinho de bilateral recebe o dobro do sobrinho de unilateral — só sobrinhos (Art. 1.843 §2)', () => {
    const irmBi = irmao('Bi', { falecido: true });
    const irmUni = irmao('Uni', { falecido: true, natureza: 'UNILATERAL' });
    const sobBi = sobrinho('SobBi', { ascendenteId: irmBi.id });
    const sobUni = sobrinho('SobUni', { ascendenteId: irmUni.id });
    const e = criarEspolio({
      herdeiros: [irmBi, irmUni, sobBi, sobUni],
      bens: [bemParticular(300_000)]
    });
    const { quotas } = svc().calcular(e);
    expect(r2(quotaDe('SobBi', quotas).valor)).toBe(200_000);
    expect(r2(quotaDe('SobUni', quotas).valor)).toBe(100_000);
  });

  it('irmão não herda quando há filho (descendente exclui colateral)', () => {
    const f = filho('Filho');
    const i = irmao('Carlos');
    const e = criarEspolio({ herdeiros: [f, i], bens: [bemParticular(100_000)] });
    const { quotas } = svc().calcular(e);
    expect(quotas.find(q => q.herdeiro.id === i.id)).toBeUndefined();
    expect(r2(quotaDe('Filho', quotas).valor)).toBe(100_000);
  });

  it('irmão não herda quando há pai (ascendente exclui colateral)', () => {
    const p = pai();
    const i = irmao('Carlos');
    const e = criarEspolio({ herdeiros: [p, i], bens: [bemParticular(100_000)] });
    const { quotas } = svc().calcular(e);
    expect(quotas.find(q => q.herdeiro.id === i.id)).toBeUndefined();
    expect(r2(quotaDe('Pai', quotas).valor)).toBe(100_000);
  });

  it('irmão não herda quando há cônjuge (Art. 1.838 — cônjuge exclui colateral)', () => {
    const c = conjuge();
    const i = irmao('Carlos');
    const e = criarEspolio({
      temConjuge: true,
      regimeBens: 'comunhao_parcial',
      herdeiros: [c, i],
      bens: [bemParticular(100_000)]
    });
    const { quotas } = svc().calcular(e);
    expect(quotas.find(q => q.herdeiro.id === i.id)).toBeUndefined();
  });

  it('gera narrativa colateral com mensagem de ausência de classes preferenciais', () => {
    const i = irmao('Carlos');
    const e = criarEspolio({ herdeiros: [i], bens: [bemParticular(100_000)] });
    const resultado = svc().calcular(e);
    expect(resultado.narrativaColateral.length).toBeGreaterThan(0);
    expect(resultado.narrativaColateral[0]).toContain('ausência de descendentes');
  });

  it('narrativa menciona bilateral/unilateral quando há concorrência', () => {
    const iBi = irmao('Ana', { natureza: 'BILATERAL' });
    const iUni = irmao('João', { natureza: 'UNILATERAL' });
    const e = criarEspolio({ herdeiros: [iBi, iUni], bens: [bemParticular(100_000)] });
    const resultado = svc().calcular(e);
    expect(resultado.narrativaColateral.some(n => n.includes('bilaterais e unilaterais'))).toBe(true);
  });

  it('narrativa menciona sobrinhos quando há representação', () => {
    const irmaoFalecido = irmao('Pedro', { falecido: true });
    const sob = sobrinho('Maria', { ascendenteId: irmaoFalecido.id });
    const e = criarEspolio({ herdeiros: [irmaoFalecido, sob], bens: [bemParticular(100_000)] });
    const resultado = svc().calcular(e);
    expect(resultado.narrativaColateral.some(n => n.includes('sobrinhos'))).toBe(true);
  });

  it('narrativaColateral é vazia em cenário não-colateral', () => {
    const f = filho('Ana');
    const e = criarEspolio({ herdeiros: [f], bens: [bemParticular(100_000)] });
    const resultado = svc().calcular(e);
    expect(resultado.narrativaColateral).toEqual([]);
  });
});

describe('CalculoService — separação obrigatória sem descendentes', () => {
  it('SO sem filhos: cônjuge herda normalmente (exclusão só se aplica com descendentes)', () => {
    // SO + cônjuge + pai, sem filhos → cônjuge não é excluído
    // herança = 100k, meação = 0; divisão igualitária entre cônjuge e pai
    const bens = [bemComum(100_000)];
    const herdeiros = [conjuge(), pai()];
    const r = svc().calcular(criarEspolio({
      bens, herdeiros, temConjuge: true, regimeBens: 'separacao_obrigatoria'
    }));
    const qConjuge = quotaDe('Cônjuge', r.quotas);
    const qPai = quotaDe('Pai', r.quotas);
    expect(r.meacao).toBe(0);
    expect(r2(qConjuge.valor)).toBe(50_000);
    expect(r2(qPai.valor)).toBe(50_000);
  });
});

describe('CalculoService colateral regressions', () => {
  it('irmao sem natureza definida recebe peso bilateral por padrao', () => {
    const i1 = irmao('Ana', { natureza: undefined });
    const i2 = irmao('Joao', { natureza: 'UNILATERAL' });
    const e = criarEspolio({ herdeiros: [i1, i2], bens: [bemParticular(300_000)] });
    const { quotas } = svc().calcular(e);
    expect(r2(quotaDe('Ana', quotas).valor)).toBe(200_000);
    expect(r2(quotaDe('Joao', quotas).valor)).toBe(100_000);
  });

  it('representante final do ramo colateral nao herda quando ha ascendente', () => {
    const p = pai();
    const irmaoFalecido = irmao('Pedro', { id: 'irmao-colateral', falecido: true });
    const sobrinhoFalecido = sobrinho('Maria', {
      id: 'sobrinha-falecida',
      falecido: true,
      ascendenteId: irmaoFalecido.id,
      representaId: irmaoFalecido.id
    });
    const representanteFinal = outro('Clara', { id: 'clara', representaId: sobrinhoFalecido.id });
    const e = criarEspolio({
      herdeiros: [p, irmaoFalecido, sobrinhoFalecido, representanteFinal],
      bens: [bemParticular(100_000)]
    });
    const { quotas } = svc().calcular(e);
    expect(quotas.find(q => q.herdeiro.id === representanteFinal.id)).toBeUndefined();
    expect(r2(quotaDe('Pai', quotas).valor)).toBe(100_000);
  });

  it('narrativa nao afirma concorrencia bilateral/unilateral quando natureza nao foi explicitamente informada', () => {
    const iBiLegado = irmao('Ana', { natureza: undefined });
    const iUni = irmao('Joao', { natureza: 'UNILATERAL' });
    const e = criarEspolio({ herdeiros: [iBiLegado, iUni], bens: [bemParticular(100_000)] });
    const resultado = svc().calcular(e);
    expect(resultado.narrativaColateral.some(n => n.includes('bilaterais e unilaterais'))).toBe(false);
  });

  it('usa narrativa neutra quando a representacao colateral termina em outro herdeiro', () => {
    const irmaoFalecido = irmao('Pedro', { id: 'irmao-colateral', falecido: true });
    const sobrinhoFalecido = sobrinho('Maria', {
      id: 'sobrinha-falecida',
      falecido: true,
      ascendenteId: irmaoFalecido.id,
      representaId: irmaoFalecido.id
    });
    const representanteFinal = outro('Clara', { id: 'clara', representaId: sobrinhoFalecido.id });
    const e = criarEspolio({
      herdeiros: [irmaoFalecido, sobrinhoFalecido, representanteFinal],
      bens: [bemParticular(100_000)]
    });
    const resultado = svc().calcular(e);
    expect(resultado.narrativaColateral.some(n => n.includes('representação no ramo colateral'))).toBe(true);
    expect(resultado.narrativaColateral.some(n => n.includes('sobrinhos'))).toBe(false);
  });

  it('narrativa e quotas ficam vazias quando nao ha representante colateral valido', () => {
    const e = criarEspolio({ herdeiros: [irmao('Pedro', { falecido: true })], bens: [bemParticular(100_000)] });
    const resultado = svc().calcular(e);
    expect(resultado.quotas).toEqual([]);
    expect(resultado.narrativaColateral).toEqual([]);
  });

  it('desconsidera sobrinho sem ligacao valida em vez de sumir das quotas', () => {
    const sob = sobrinho('Paulo');
    const e = criarEspolio({ herdeiros: [sob], bens: [bemParticular(100_000)] });
    const resultado = svc().calcular(e);
    expect(resultado.quotas).toEqual([]);
    expect(resultado.herdeiroDesconsiderados.map(h => h.nome)).toContain('Paulo');
  });
});

describe('CalculoService — tios e primos', () => {
  it('tio único recebe toda a herança quando não há irmãos nem sobrinhos', () => {
    const e = criarEspolio({ herdeiros: [tio('Carlos')], bens: [bemParticular(90_000)] });
    const r = svc().calcular(e);

    expect(r.ehColateral).toBe(true);
    expect(r.quotas).toHaveLength(1);
    expect(quotaDe('Carlos', r.quotas).valor).toBe(90_000);
  });

  it('dois tios dividem em partes iguais', () => {
    const e = criarEspolio({ herdeiros: [tio('A'), tio('B')], bens: [bemParticular(60_000)] });
    const r = svc().calcular(e);

    expect(quotaDe('A', r.quotas).valor).toBe(30_000);
    expect(quotaDe('B', r.quotas).valor).toBe(30_000);
  });

  it('primos herdam em partes iguais quando não há tios', () => {
    const e = criarEspolio({ herdeiros: [primo('Lia'), primo('Rui')], bens: [bemParticular(80_000)] });
    const r = svc().calcular(e);

    expect(r.ehColateral).toBe(true);
    expect(quotaDe('Lia', r.quotas).valor).toBe(40_000);
    expect(quotaDe('Rui', r.quotas).valor).toBe(40_000);
  });

  it('tio exclui primo da herança', () => {
    const e = criarEspolio({ herdeiros: [tio('Carlos'), primo('Lia')], bens: [bemParticular(90_000)] });
    const r = svc().calcular(e);

    expect(r.quotas).toHaveLength(1);
    expect(quotaDe('Carlos', r.quotas).valor).toBe(90_000);
    expect(r.herdeiroDesconsiderados.map(h => h.nome)).toContain('Lia');
  });

  it('zera a legítima na sucessão colateral por tios', () => {
    const e = criarEspolio({ herdeiros: [tio('Carlos')], bens: [bemParticular(100_000)] });
    const r = svc().calcular(e);

    expect(r.legitima).toBe(0);
    expect(r.parteDisponivel).toBe(100_000);
  });

  it('zera a legítima na sucessão colateral por primos', () => {
    const e = criarEspolio({ herdeiros: [primo('Lia')], bens: [bemParticular(100_000)] });
    const r = svc().calcular(e);

    expect(r.legitima).toBe(0);
    expect(r.parteDisponivel).toBe(100_000);
  });

  it('não exibe avisoDivergencia quando primo é excluído por tio (cenário colateral válido)', () => {
    const e = criarEspolio({ herdeiros: [tio('Carlos'), primo('Lia')], bens: [bemParticular(90_000)] });
    const r = svc().calcular(e);

    expect(r.avisoDivergencia).toBe(false);
  });

  it('não exibe avisoDivergencia em cenário só com primos', () => {
    const e = criarEspolio({ herdeiros: [primo('Lia'), primo('Rui')], bens: [bemParticular(90_000)] });
    const r = svc().calcular(e);

    expect(r.avisoDivergencia).toBe(false);
  });
});

describe('CalculoService — cônjuge com ascendentes', () => {
  it('pai + mae + conjuge (separacao_convencional): conjuge recebe 1/3 da heranca', () => {
    const e = criarEspolio({
      temConjuge: true,
      regimeBens: 'separacao_convencional',
      herdeiros: [pai(), mae(), conjuge()],
      bens: [bemParticular(120_000)]
    });
    const r = svc().calcular(e);
    expect(r2(quotaDe('Cônjuge', r.quotas).valor)).toBe(40_000);
    expect(r2(quotaDe('Pai', r.quotas).valor)).toBe(40_000);
    expect(r2(quotaDe('Mãe', r.quotas).valor)).toBe(40_000);
  });

  it('apenas um pai + conjuge (separacao_convencional): conjuge recebe 1/2 da heranca', () => {
    const e = criarEspolio({
      temConjuge: true,
      regimeBens: 'separacao_convencional',
      herdeiros: [pai(), conjuge()],
      bens: [bemParticular(100_000)]
    });
    const r = svc().calcular(e);
    expect(r2(quotaDe('Cônjuge', r.quotas).valor)).toBe(50_000);
    expect(r2(quotaDe('Pai', r.quotas).valor)).toBe(50_000);
  });

  it('apenas avos + conjuge (separacao_convencional): conjuge recebe 1/2 da heranca', () => {
    const e = criarEspolio({
      temConjuge: true,
      regimeBens: 'separacao_convencional',
      herdeiros: [avo('A1'), avo('A2'), conjuge()],
      bens: [bemParticular(100_000)]
    });
    const r = svc().calcular(e);
    expect(r2(quotaDe('Cônjuge', r.quotas).valor)).toBe(50_000);
    expect(r2(quotaDe('A1', r.quotas).valor)).toBe(25_000);
    expect(r2(quotaDe('A2', r.quotas).valor)).toBe(25_000);
  });

  it('multiparentalidade (3 pais/maes) + conjuge: conjuge recebe 1/4 da heranca', () => {
    const e = criarEspolio({
      temConjuge: true,
      regimeBens: 'separacao_convencional',
      herdeiros: [pai('Pai 1'), pai('Pai 2'), mae('Mãe 1'), conjuge()],
      bens: [bemParticular(120_000)]
    });
    const r = svc().calcular(e);
    expect(r2(quotaDe('Cônjuge', r.quotas).valor)).toBe(30_000);
  });

  it('avo excluido por pai nao gera avisoDivergencia', () => {
    const e = criarEspolio({
      temConjuge: true,
      regimeBens: 'separacao_convencional',
      herdeiros: [pai(), avo('Vovô'), conjuge()],
      bens: [bemParticular(100_000)]
    });
    const r = svc().calcular(e);
    expect(r.avisoDivergencia).toBe(false);
  });

  function calcularNarrativaAscendentes(herdeiros: Herdeiro[]) {
    return svc().calcular(criarEspolio({
      temConjuge: true,
      regimeBens: 'separacao_convencional',
      herdeiros,
      bens: [bemParticular(120_000)]
    }));
  }

  it('narrativa de multiparentalidade so aparece com ascendentes de primeiro grau', () => {
    const resultado = calcularNarrativaAscendentes([pai('Pai 1'), pai('Pai 2'), mae('Mãe 1'), conjuge()]);
    expect(resultado.narrativaAscendentes).toEqual(
      expect.arrayContaining([expect.stringContaining('multiparentalidade')])
    );
  });

  it('3 avos com conjuge nao inclui narrativa de multiparentalidade', () => {
    const resultado = calcularNarrativaAscendentes([avo('A1'), avo('A2'), avo('A3'), conjuge()]);
    expect(resultado.narrativaAscendentes).not.toEqual(
      expect.arrayContaining([expect.stringContaining('multiparentalidade')])
    );
    expect(r2(quotaDe('Cônjuge', resultado.quotas).valor)).toBe(60_000);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 13. Split comum/particular por herdeiro
// ─────────────────────────────────────────────────────────────────────────────

describe('CalculoService — split comum/particular por herdeiro', () => {
  it('CP + 1 filho preserva o split comum/particular por herdeiro', () => {
    const r = svc().calcular(criarEspolio({
      bens: [bemComum(200_000), bemParticular(100_000)],
      herdeiros: [filho('Ana'), conjuge()],
      temConjuge: true,
      regimeBens: 'comunhao_parcial'
    }));

    const ana = quotaDe('Ana', r.quotas);
    const conjugeSobrevivente = quotaDe('Cônjuge', r.quotas);

    expect(r2(ana.valorHerancaComum!)).toBe(100_000);
    expect(r2(ana.valorHerancaParticular!)).toBe(50_000);
    expect(r2(conjugeSobrevivente.valorHerancaComum!)).toBe(0);
    expect(r2(conjugeSobrevivente.valorHerancaParticular!)).toBe(50_000);
  });

  it('colação reduz proporcionalmente os componentes comum/particular da quota hereditária', () => {
    const f = filho('Ana');
    const r = svc().calcular(criarEspolio({
      bens: [bemComum(200_000), bemParticular(100_000)],
      herdeiros: [f, conjuge()],
      colacoes: [colacao(f.id, 30_000)],
      temConjuge: true,
      regimeBens: 'comunhao_parcial'
    }));

    const ana = quotaDe('Ana', r.quotas);
    // quotaTeorica = 172.5k (115k comum + 57.5k particular)
    // saldoFinal = 172.5k - 30k = 142.5k
    // split proporcional: 142.5 * (115/172.5) = 95k comum, 142.5 * (57.5/172.5) = 47.5k particular
    expect(r2(ana.valorHerancaComum!)).toBe(95_000);
    expect(r2(ana.valorHerancaParticular!)).toBe(47_500);
  });
});
