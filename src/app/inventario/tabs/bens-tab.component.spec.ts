// @vitest-environment jsdom
import '@angular/compiler';
import { CurrencyPipe } from '@angular/common';
import { ɵresolveComponentResources as resolveComponentResources } from '@angular/core';
import { getTestBed, TestBed, type ComponentFixture } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bemComum,
  bemParticular,
  colacao,
  criarEspolio,
  divida,
  filho,
  itemTestamento,
} from '../../test-helpers';
import type { Espolio } from '../../domain/entities/espolio.types';
import type { ResultadoCalculo, QuotaHerdeiro } from '../../domain/calculo/calculo.service';
import { BensTabComponent } from './bens-tab.component';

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

async function renderBensTab(
  espolio: Espolio,
  resultado: ResultadoCalculo | null = null
): Promise<ComponentFixture<BensTabComponent>> {
  await resolveComponentResources(fileResolver);
  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [BensTabComponent, CurrencyPipe],
  }).compileComponents();

  const fixture = TestBed.createComponent(BensTabComponent);
  fixture.componentRef.setInput('espolio', espolio);
  if (resultado !== null) {
    fixture.componentRef.setInput('resultado', resultado);
  }
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

function criarEspolioComItens(): Espolio {
  const herdeiro = filho('Maria', { id: 'her-1' });
  return criarEspolio({
    herdeiros: [herdeiro],
    bens: [bemComum(100_000, 'bem-1')],
    dividas: [divida(10_000)],
    colacoes: [colacao(herdeiro.id, 5_000)],
  });
}

function criarResultadoSimples(overrides: Partial<ResultadoCalculo> = {}): ResultadoCalculo {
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

function criarQuota(h: ReturnType<typeof filho>, overrides: Partial<QuotaHerdeiro> = {}): QuotaHerdeiro {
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

describe('BensTabComponent', () => {
  let comp: BensTabComponent;

  beforeEach(() => {
    comp = new BensTabComponent();
  });

  describe('getNomeHerdeiro', () => {
    it('retorna o nome quando o herdeiro existe', () => {
      const h = filho('Maria', { id: 'h1' });
      comp.espolio = criarEspolio({ herdeiros: [h] });
      expect(comp.getNomeHerdeiro('h1')).toBe('Maria');
    });

    it('retorna marcador quando o herdeiro nao existe', () => {
      comp.espolio = criarEspolio({ herdeiros: [] });
      expect(comp.getNomeHerdeiro('inexistente')).toBe('—');
    });
  });

  describe('calcularTotalBens', () => {
    it('retorna 0 sem bens', () => {
      comp.espolio = criarEspolio({ bens: [] });
      expect(comp.calcularTotalBens()).toBe(0);
    });

    it('soma valores de bens comuns e particulares', () => {
      comp.espolio = criarEspolio({
        bens: [bemComum(100_000), bemParticular(50_000), bemComum(25_000)],
      });
      expect(comp.calcularTotalBens()).toBe(175_000);
    });
  });

  describe('calcularTotalDividas', () => {
    it('retorna 0 sem dividas', () => {
      comp.espolio = criarEspolio({ dividas: [] });
      expect(comp.calcularTotalDividas()).toBe(0);
    });

    it('retorna 0 quando dividas e undefined', () => {
      comp.espolio = criarEspolio({ dividas: undefined });
      expect(comp.calcularTotalDividas()).toBe(0);
    });

    it('soma multiplas dividas', () => {
      comp.espolio = criarEspolio({
        dividas: [divida(10_000), divida(5_000)],
      });
      expect(comp.calcularTotalDividas()).toBe(15_000);
    });
  });

  describe('calcularTotalColacoes', () => {
    it('retorna 0 sem colacoes', () => {
      comp.espolio = criarEspolio({ colacoes: [] });
      expect(comp.calcularTotalColacoes()).toBe(0);
    });

    it('retorna 0 quando colacoes e undefined', () => {
      comp.espolio = criarEspolio({ colacoes: undefined });
      expect(comp.calcularTotalColacoes()).toBe(0);
    });

    it('soma colacoes de herdeiros diferentes', () => {
      const h1 = filho('Ana', { id: 'h1' });
      const h2 = filho('Bruno', { id: 'h2' });
      comp.espolio = criarEspolio({
        herdeiros: [h1, h2],
        colacoes: [colacao('h1', 20_000), colacao('h2', 10_000)],
      });
      expect(comp.calcularTotalColacoes()).toBe(30_000);
    });
  });

  describe('template de acoes', () => {
    it('renderiza botoes de icone com tooltips e labels esperados', async () => {
      const fixture = await renderBensTab(criarEspolioComItens());
      const buttons = Array.from(
        fixture.nativeElement.querySelectorAll('app-icon-action-button button')
      ) as HTMLButtonElement[];

      expect(buttons).toHaveLength(6);
      expect(buttons[0].getAttribute('aria-label')).toBe('Editar bem');
      expect(buttons[1].getAttribute('aria-label')).toBe('Excluir bem');
      expect(buttons[1].classList.contains('btn-icone-perigo')).toBe(true);
      expect(buttons.map(b => b.querySelector('.btn-tooltip')?.textContent?.trim())).toEqual([
        'Editar',
        'Excluir',
        'Editar',
        'Excluir',
        'Editar',
        'Excluir',
      ]);
    });

    it('preserva payloads de editar e remover ao clicar nos botoes renderizados', async () => {
      const espolio = criarEspolioComItens();
      const fixture = await renderBensTab(espolio);
      const editarBemSpy = vi.fn();
      const removerBemSpy = vi.fn();
      const editarDividaSpy = vi.fn();
      const removerDividaSpy = vi.fn();
      const editarColacaoSpy = vi.fn();
      const removerColacaoSpy = vi.fn();
      fixture.componentInstance.editarBem.subscribe(editarBemSpy);
      fixture.componentInstance.removerBem.subscribe(removerBemSpy);
      fixture.componentInstance.editarDivida.subscribe(editarDividaSpy);
      fixture.componentInstance.removerDivida.subscribe(removerDividaSpy);
      fixture.componentInstance.editarColacao.subscribe(editarColacaoSpy);
      fixture.componentInstance.removerColacao.subscribe(removerColacaoSpy);

      const buttons = Array.from(
        fixture.nativeElement.querySelectorAll('app-icon-action-button button')
      ) as HTMLButtonElement[];
      buttons.forEach(button => button.click());

      const bem = espolio.bens[0];
      const dividaItem = espolio.dividas[0];
      const colacaoItem = espolio.colacoes[0];
      expect(editarBemSpy).toHaveBeenCalledWith({
        id: bem.id,
        descricao: bem.descricao,
        tipo: bem.tipo,
        valor: bem.valor,
        natureza: bem.natureza,
        ufItcmd: bem.ufItcmd,
      });
      expect(removerBemSpy).toHaveBeenCalledWith(bem.id);
      expect(editarDividaSpy).toHaveBeenCalledWith(dividaItem);
      expect(removerDividaSpy).toHaveBeenCalledWith(dividaItem.id);
      expect(editarColacaoSpy).toHaveBeenCalledWith(colacaoItem);
      expect(removerColacaoSpy).toHaveBeenCalledWith(colacaoItem.id);
    });
  });

  describe('testamento na aba Bens', () => {
    it('exibe o titulo Testamento na aba Bens', async () => {
      const fixture = await renderBensTab(criarEspolioComItens());
      const texto = fixture.nativeElement.textContent as string;
      expect(texto).toContain('Testamento');
    });

    it('nao quebra quando resultado e null', async () => {
      const espolio = criarEspolioComItens();
      const fixture = await renderBensTab(espolio, null);
      expect(fixture.nativeElement.querySelector('app-testamento-panel')).not.toBeNull();
    });

    it('renderiza herdeiro e valor de item de testamento', async () => {
      const h = filho('Ana', { id: 'h1' });
      const item = itemTestamento('h1', 20_000);
      const resultado = criarResultadoSimples({
        parteDisponivel: 50_000,
        quotas: [criarQuota(h, { valorTestamento: 20_000 })],
      });
      const espolio = criarEspolio({
        herdeiros: [h],
        bens: [bemComum(100_000)],
        itensTestamento: [item],
      });

      const fixture = await renderBensTab(espolio, resultado);
      const panel = fixture.nativeElement.querySelector('app-testamento-panel') as HTMLElement;
      const texto = panel.textContent ?? '';

      expect(texto).toContain('Ana');
      expect(texto).toContain('20,000.00');
    });

    it('exibe percentual sobre a parte disponivel', async () => {
      const h = filho('Ana', { id: 'h1' });
      const item = itemTestamento('h1', 25_000);
      const resultado = criarResultadoSimples({
        parteDisponivel: 50_000,
        quotas: [criarQuota(h, { valorTestamento: 25_000 })],
      });
      const espolio = criarEspolio({
        herdeiros: [h],
        bens: [bemComum(100_000)],
        itensTestamento: [item],
      });

      const fixture = await renderBensTab(espolio, resultado);
      const panel = fixture.nativeElement.querySelector('app-testamento-panel') as HTMLElement;
      const texto = panel.textContent ?? '';
      expect(texto).toContain('50.00%');
    });

    it('botao Adicionar emite abrirTestamento', async () => {
      const espolio = criarEspolio({ herdeiros: [filho('Ana', { id: 'h1' })], bens: [bemComum(100_000)] });
      const fixture = await renderBensTab(espolio);
      const spy = vi.fn();
      fixture.componentInstance.abrirTestamento.subscribe(spy);

      const panel = fixture.nativeElement.querySelector('app-testamento-panel') as HTMLElement;
      const btn = panel?.querySelector('button') as HTMLButtonElement | null;

      expect(btn).not.toBeNull();
      btn!.click();
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('botao Editar emite editarTestamento com herdeiroId e valor', async () => {
      const h = filho('Ana', { id: 'h1' });
      const item = itemTestamento('h1', 10_000);
      const espolio = criarEspolio({
        herdeiros: [h],
        bens: [bemComum(100_000)],
        itensTestamento: [item],
      });
      const fixture = await renderBensTab(espolio);
      const spy = vi.fn();
      fixture.componentInstance.editarTestamento.subscribe(spy);

      const panel = fixture.nativeElement.querySelector('app-testamento-panel') as HTMLElement;
      const iconBtns = Array.from(
        panel.querySelectorAll('app-icon-action-button button')
      ) as HTMLButtonElement[];
      const editBtn = iconBtns.find(b => b.getAttribute('aria-label') === 'Editar testamento');
      expect(editBtn).toBeDefined();
      editBtn!.click();

      expect(spy).toHaveBeenCalledWith({ item: expect.objectContaining({ herdeiroId: 'h1', valor: 10_000 }) });
    });

    it('botao Excluir emite removerTestamento com herdeiroId', async () => {
      const h = filho('Ana', { id: 'h1' });
      const item = itemTestamento('h1', 10_000);
      const espolio = criarEspolio({
        herdeiros: [h],
        bens: [bemComum(100_000)],
        itensTestamento: [item],
      });
      const fixture = await renderBensTab(espolio);
      const spy = vi.fn();
      fixture.componentInstance.removerTestamento.subscribe(spy);

      const panel = fixture.nativeElement.querySelector('app-testamento-panel') as HTMLElement;
      const iconBtns = Array.from(
        panel.querySelectorAll('app-icon-action-button button')
      ) as HTMLButtonElement[];
      const deleteBtn = iconBtns.find(b => b.getAttribute('aria-label') === 'Excluir testamento');
      expect(deleteBtn).toBeDefined();
      deleteBtn!.click();

      expect(spy).toHaveBeenCalledWith('h1');
    });

    it('botao Adicionar fica habilitado mesmo quando herdeiro vivo ja tem testamento (multiplos itens permitidos)', async () => {
      const hVivo = filho('Ana', { id: 'h-vivo' });
      const hFalecido = filho('Bruno', { id: 'h-falecido', falecido: true });
      const item = itemTestamento('h-vivo', 10_000);
      const espolio = criarEspolio({
        herdeiros: [hVivo, hFalecido],
        bens: [bemComum(100_000)],
        itensTestamento: [item],
      });

      const fixture = await renderBensTab(espolio);
      const panel = fixture.nativeElement.querySelector('app-testamento-panel') as HTMLElement;
      const btn = panel?.querySelector('button') as HTMLButtonElement | null;

      expect(btn).not.toBeNull();
      // Nova regra: botão habilitado enquanto há herdeiro vivo e bens (múltiplos itens por herdeiro são permitidos)
      expect(btn!.disabled).toBe(false);
    });
  });
});
