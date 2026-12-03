// @vitest-environment jsdom
import '@angular/compiler';
import { ɵresolveComponentResources as resolveComponentResources } from '@angular/core';
import { getTestBed, TestBed, type ComponentFixture } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  QuotasTabComponent,
  getMassaComumPctResumo,
  getMassaParticularPctResumo,
  getMassaPartilhavelResumo,
  getPctHerancaSobreComumResumo,
  getPctHerancaSobreMassaPartilhavelResumo,
  getPctHerancaSobreParticularResumo,
  getSaldoDisponivelResumo,
} from './quotas-tab.component';
import type { QuotaHerdeiro, ResultadoCalculo } from '../../domain/calculo/calculo.service';
import { criarEspolio, filho, conjuge, bemComum, bemParticular, pai, r2, tio } from '../../test-helpers';
import type { Espolio, Herdeiro } from '../../domain/entities/espolio.types';

const ANGULAR_TESTBED_SETUP = Symbol.for('@angular/cli/testbed-setup');
if (!(globalThis as Record<PropertyKey, unknown>)[ANGULAR_TESTBED_SETUP]) {
  getTestBed().initTestEnvironment(
    [BrowserTestingModule],
    platformBrowserTesting(),
    {
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }
  );
  (globalThis as Record<symbol, boolean>)[ANGULAR_TESTBED_SETUP] = true;
}

type LeitorDeArquivos = { readFileSync(arquivo: URL, codificacao: 'utf-8'): string };
const MODULO_FS = 'node:fs';
const fileResolver = async (url: string): Promise<string> => {
  try {
    const { readFileSync } = (await import(/* @vite-ignore */ MODULO_FS)) as LeitorDeArquivos;
    return readFileSync(new URL(url, import.meta.url), 'utf-8');
  } catch {
    return '';
  }
};

function criarQuota(h: Herdeiro, overrides: Partial<QuotaHerdeiro> = {}): QuotaHerdeiro {
  return {
    herdeiro: h,
    valor: 0,
    valorBruto: 0,
    percentual: 0,
    cotaDivida: 0,
    valorTestamento: 0,
    valorTotal: 0,
    imposto: 0,
    impostoEfetivo: 0,
    impostoFaixas: [],
    valorColacao: 0,
    quotaTeorica: 0,
    saldoFinal: 0,
    valorDevido: 0,
    valorReembolso: 0,
    ...overrides,
  };
}

function criarResultado(overrides: Partial<ResultadoCalculo> = {}): ResultadoCalculo {
  return {
    totalComum: 0,
    totalParticular: 0,
    totalPatrimonio: 0,
    totalDividas: 0,
    meacao: 0,
    heranca: 0,
    patrimonioInventariavel: 0,
    totalColacoes: 0,
    patrimonioAjustado: 0,
    legitima: 0,
    parteDisponivel: 0,
    testamentoDistribuido: 0,
    testamentoExcedente: false,
    totalReembolsos: 0,
    herancaComumLiq: 0,
    herancaParticularLiq: 0,
    estadoItcmd: null,
    quotas: [],
    herdeiroDesconsiderados: [],
    avisoDivergencia: false,
    temConjuge: false,
    ehColateral: false,
    narrativaColateral: [],
    narrativaAscendentes: [],
    ...overrides,
  };
}

async function renderQuotasTab(params: {
  espolio: Espolio;
  resultado: ResultadoCalculo | null;
}): Promise<ComponentFixture<QuotasTabComponent>> {
  await resolveComponentResources(fileResolver);
  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [QuotasTabComponent],
  }).compileComponents();

  const fixture = TestBed.createComponent(QuotasTabComponent);
  fixture.componentRef.setInput('espolio', params.espolio);
  fixture.componentRef.setInput('resultado', params.resultado);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

function normalizarTexto(element: Element | null): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('QuotasTabComponent', () => {
  let comp: QuotasTabComponent;

  beforeEach(() => {
    comp = new QuotasTabComponent();
    comp.resultado = null;
  });

  describe('getValorLiquidoCard', () => {
    it('soma valor + testamento - devido', () => {
      const h = filho('Ana');
      const q = criarQuota(h, { valor: 50_000, valorTestamento: 5_000, valorDevido: 1_000 });
      expect(comp.getValorLiquidoCard(q)).toBe(54_000);
    });

    it('retorna 0 quando o resultado seria negativo (valorDevido excede tudo)', () => {
      const h = filho('Ana');
      const q = criarQuota(h, { valor: 10_000, valorTestamento: 0, valorReembolso: 0, valorDevido: 15_000 });
      expect(comp.getValorLiquidoCard(q)).toBe(0);
    });

    it('funciona com todos os campos zerados', () => {
      const h = filho('Ana');
      const q = criarQuota(h);
      expect(comp.getValorLiquidoCard(q)).toBe(0);
    });
  });

  describe('getPercentualLiquidoCard', () => {
    it('retorna 0 quando patrimônio bruto é zero', () => {
      comp.espolio = criarEspolio();
      comp.resultado = criarResultado({ totalComum: 0, totalParticular: 0 });
      const q = criarQuota(filho('Ana'), { valor: 50_000 });
      expect(comp.getPercentualLiquidoCard(q)).toBe(0);
    });

    it('calcula percentual sobre totalComum + totalParticular', () => {
      comp.espolio = criarEspolio();
      comp.resultado = criarResultado({ totalComum: 200_000, totalParticular: 100_000 });
      const q = criarQuota(filho('Ana'), { valor: 90_000, valorTestamento: 0, valorReembolso: 0, valorDevido: 0 });
      expect(r2(comp.getPercentualLiquidoCard(q))).toBe(30);
    });
  });

  describe('mostrarTooltipSemLegitimaColateral', () => {
    it('retorna true quando resultado.ehColateral é true', () => {
      comp.espolio = criarEspolio({ herdeiros: [tio('Carlos')] });
      comp.resultado = criarResultado({ ehColateral: true, legitima: 0, parteDisponivel: 80_000 });

      expect(comp.mostrarTooltipSemLegitimaColateral()).toBe(true);
    });

    it('retorna false quando resultado.ehColateral é false', () => {
      comp.espolio = criarEspolio({ herdeiros: [filho('Ana')] });
      comp.resultado = criarResultado({ ehColateral: false, legitima: 50_000, parteDisponivel: 50_000 });

      expect(comp.mostrarTooltipSemLegitimaColateral()).toBe(false);
    });

    it('retorna false quando resultado é null', () => {
      comp.espolio = criarEspolio({});
      comp.resultado = null;

      expect(comp.mostrarTooltipSemLegitimaColateral()).toBe(false);
    });
  });

  describe('getSaldoDisponivel / getMassaPartilhavel', () => {
    it('massa partilhavel = legitima + saldo do disponivel', () => {
      comp.espolio = criarEspolio();
      comp.resultado = criarResultado({
        legitima: 120_000,
        parteDisponivel: 80_000,
        testamentoDistribuido: 30_000,
      });

      expect(comp.getSaldoDisponivel()).toBe(50_000);
      expect(comp.getMassaPartilhavel()).toBe(170_000);
    });

    it('quando testamento excede a parte disponivel, o saldo negativo invade a legitima na massa partilhavel', () => {
      comp.espolio = criarEspolio();
      comp.resultado = criarResultado({
        legitima: 120_000,
        parteDisponivel: 80_000,
        testamentoDistribuido: 100_000,
      });

      expect(comp.getSaldoDisponivel()).toBe(-20_000);
      expect(comp.getMassaPartilhavel()).toBe(100_000);
    });

    it('retorna 0 quando resultado é null', () => {
      comp.espolio = criarEspolio();
      comp.resultado = null;

      expect(comp.getSaldoDisponivel()).toBe(0);
      expect(comp.getMassaPartilhavel()).toBe(0);
    });
  });

  describe('getMassaComumPct / getMassaParticularPct', () => {
    it('retorna percentuais proporcionais entre comuns e particulares', () => {
      comp.espolio = criarEspolio();
      comp.resultado = criarResultado({ herancaComumLiq: 60_000, herancaParticularLiq: 40_000 });
      expect(r2(comp.getMassaComumPct())).toBe(60);
      expect(r2(comp.getMassaParticularPct())).toBe(40);
    });

    it('retorna 0 quando não há herança de nenhum tipo', () => {
      comp.espolio = criarEspolio();
      comp.resultado = criarResultado({ herancaComumLiq: 0, herancaParticularLiq: 0 });
      expect(comp.getMassaComumPct()).toBe(0);
      expect(comp.getMassaParticularPct()).toBe(0);
    });

    it('retorna 100 / 0 quando só há bens comuns', () => {
      comp.espolio = criarEspolio();
      comp.resultado = criarResultado({ herancaComumLiq: 100_000, herancaParticularLiq: 0 });
      expect(r2(comp.getMassaComumPct())).toBe(100);
      expect(r2(comp.getMassaParticularPct())).toBe(0);
    });
  });

  describe('getPctHerancaSobreMassaPartilhavel / comum / particular', () => {
    it('monta percentuais de heranca sobre massa, comuns e particulares', () => {
      const f = filho('Ana');
      const q = criarQuota(f, {
        valor: 150_000,
        valorHerancaComum: 100_000,
        valorHerancaParticular: 50_000,
      });
      comp.espolio = criarEspolio({ herdeiros: [f] });
      comp.resultado = criarResultado({
        legitima: 100_000,
        parteDisponivel: 100_000,
        testamentoDistribuido: 0,
        herancaComumLiq: 100_000,
        herancaParticularLiq: 100_000,
      });

      expect(r2(comp.getPctHerancaSobreMassaPartilhavel(q))).toBe(75);
      expect(r2(comp.getPctHerancaSobreComum(q))).toBe(100);
      expect(r2(comp.getPctHerancaSobreParticular(q))).toBe(50);
    });

    it('conjuge em CP com descendentes: % comuns = 0', () => {
      const c = conjuge('Vitória');
      const f = filho('Pedro');
      const q = criarQuota(c, {
        valor: 50_000,
        meacao: 100_000,
        valorHeranca: 50_000,
        valorHerancaComum: 0,
        valorHerancaParticular: 50_000,
      });
      comp.espolio = criarEspolio({
        temConjuge: true,
        regimeBens: 'comunhao_parcial',
        herdeiros: [c, f],
      });
      comp.resultado = criarResultado({
        legitima: 100_000,
        parteDisponivel: 100_000,
        herancaComumLiq: 100_000,
        herancaParticularLiq: 100_000,
      });

      expect(r2(comp.getPctHerancaSobreComum(q))).toBe(0);
      expect(r2(comp.getPctHerancaSobreParticular(q))).toBe(50);
    });

    it('retorna 0 quando denominador é zero', () => {
      const f = filho('Ana');
      const q = criarQuota(f, { valor: 100_000 });
      comp.espolio = criarEspolio({ herdeiros: [f] });
      comp.resultado = criarResultado({
        legitima: 0,
        parteDisponivel: 0,
        herancaComumLiq: 0,
        herancaParticularLiq: 0,
      });

      expect(comp.getPctHerancaSobreMassaPartilhavel(q)).toBe(0);
      expect(comp.getPctHerancaSobreComum(q)).toBe(0);
      expect(comp.getPctHerancaSobreParticular(q)).toBe(0);
    });
  });

  describe('renderização da aba Quotas', () => {
    it('não renderiza ITCMD nos cards mesmo com estadoItcmd e imposto preenchidos', async () => {
      const ana = filho('Ana', { id: 'h1' });
      const espolio = criarEspolio({
        herdeiros: [ana],
        bens: [bemComum(100_000)],
      });
      const resultado = criarResultado({
        totalComum: 100_000,
        heranca: 100_000,
        estadoItcmd: 'SP',
        quotas: [
          criarQuota(ana, {
            valor: 100_000,
            imposto: 4_200,
            impostoEfetivo: 4.2,
            impostoFaixas: [
              { aliquota: 2.0, parcela: 50_000, valor: 1_000 },
              { aliquota: 4.0, parcela: 50_000, valor: 2_000 },
            ],
          }),
        ],
      });

      const fixture = await renderQuotasTab({ espolio, resultado });
      const root = fixture.nativeElement as HTMLElement;
      const texto = normalizarTexto(root);

      expect(texto).not.toContain('ITCMD');
      expect(texto).not.toContain('Impostos');
      expect(root.querySelector('.cq-section-impostos')).toBeNull();
      expect(root.querySelector('.itcmd-wrapper')).toBeNull();
      expect(root.querySelector('.itcmd-tooltip')).toBeNull();
    });

    it('protege o resumo da massa partilhável e o tooltip atual da linha de herança', async () => {
      const ana = filho('Ana', { id: 'h1' });
      const espolio = criarEspolio({
        herdeiros: [ana],
        bens: [bemComum(80_000), bemParticular(40_000)],
      });
      const resultado = criarResultado({
        totalComum: 80_000,
        totalParticular: 40_000,
        heranca: 90_000,
        legitima: 45_000,
        parteDisponivel: 45_000,
        testamentoDistribuido: 15_000,
        herancaComumLiq: 60_000,
        herancaParticularLiq: 30_000,
        quotas: [
          criarQuota(ana, {
            valor: 75_000,
            valorTestamento: 10_000,
            valorHerancaComum: 50_000,
            valorHerancaParticular: 25_000,
          }),
        ],
      });

      const fixture = await renderQuotasTab({ espolio, resultado });
      const root = fixture.nativeElement as HTMLElement;
      const massaCard = Array.from(root.querySelectorAll('.resumo-item'))
        .find(el => normalizarTexto(el).includes('Massa Partilhável'));
      const herancaTooltip = root.querySelector('.cq-her-tooltip');

      expect(normalizarTexto(root)).toContain('Massa Partilhável');
      expect(root.querySelector('.card-quota-dividas')).toBeNull();
      expect(normalizarTexto(root)).not.toContain('Dívidas do espólio');
      expect(normalizarTexto(massaCard?.querySelector('.resumo-tooltip') ?? null)).toContain('% Bens Comuns');
      expect(normalizarTexto(massaCard?.querySelector('.resumo-tooltip') ?? null)).toContain('% Bens Particulares');
      expect(normalizarTexto(herancaTooltip)).toContain('% Massa Partilhável');
      expect(normalizarTexto(herancaTooltip)).toContain('% Bens Comuns');
      expect(normalizarTexto(herancaTooltip)).toContain('% Bens Particulares');
    });

    it('exibe alerta de ajuste manual quando saldo da parte disponível fica negativo', async () => {
      const ana = filho('Ana', { id: 'h1' });
      const espolio = criarEspolio({
        herdeiros: [ana],
        bens: [bemComum(80_000)],
      });
      const resultado = criarResultado({
        totalComum: 80_000,
        heranca: 80_000,
        legitima: 40_000,
        parteDisponivel: 40_000,
        testamentoDistribuido: 60_000,
        quotas: [criarQuota(ana, { valor: 20_000, valorTestamento: 60_000 })],
      });

      const fixture = await renderQuotasTab({ espolio, resultado });
      const root = fixture.nativeElement as HTMLElement;
      const texto = normalizarTexto(root);

      expect(texto).toContain('Saldo Parte Disponível');
      expect(texto).toContain('Necessário ajuste manual no testamento.');
    });

    it('nao renderiza o painel de testamento na aba Quotas', async () => {
      const ana = filho('Ana', { id: 'h1' });
      const espolio = criarEspolio({
        herdeiros: [ana],
        bens: [bemComum(100_000)],
      });
      const resultado = criarResultado({
        totalComum: 100_000,
        heranca: 100_000,
        quotas: [criarQuota(ana, { valor: 100_000 })],
      });

      const fixture = await renderQuotasTab({ espolio, resultado });
      const root = fixture.nativeElement as HTMLElement;

      expect(root.querySelector('.quotas-coluna-testamento')).toBeNull();
      expect(root.querySelector('app-testamento-panel')).toBeNull();
    });
  });
});
