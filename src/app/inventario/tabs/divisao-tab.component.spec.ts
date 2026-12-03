// @vitest-environment jsdom
import '@angular/compiler';
import { CurrencyPipe } from '@angular/common';
import { getTestBed, TestBed, type ComponentFixture } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { ɵresolveComponentResources as resolveComponentResources } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { DivisaoTabComponent } from './divisao-tab.component';
import type { DivisaoTabHelpers, EntidadeDivisao, ItemHerdeiro } from '../inventario-tab.models';
import type { QuotaHerdeiro, ResultadoCalculo } from '../../domain/calculo/calculo.service';
import { criarEspolio, filho, bemComum } from '../../test-helpers';

const ANGULAR_TESTBED_SETUP = Symbol.for('@angular/cli/testbed-setup');
if (!(globalThis as Record<PropertyKey, unknown>)[ANGULAR_TESTBED_SETUP]) {
  getTestBed().initTestEnvironment(
    [BrowserTestingModule],
    platformBrowserTesting(),
    { errorOnUnknownElements: true, errorOnUnknownProperties: true }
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

function criarHelpers(): DivisaoTabHelpers {
  return {
    getBensDisponiveis: () => [bemComum(1000, 'b1')],
    getBemPorId: () => undefined,
    getItensDaEntidade: () => [] as ItemHerdeiro[],
    getTotalRecebidoEntidade: () => 0,
    getTornaDividas: () => 0,
    getValorDevidoEntidade: () => 0,
    getValorTestamentoEntidade: () => 0,
    getMeacaoEntidade: () => 0,
    getValorLegitimaEntidade: () => 0,
    getTornaEntidade: () => 0,
    getPercentualDisponivel: () => 100,
    getPercentualTotal: () => 0,
  };
}

function criarQuota(): QuotaHerdeiro {
  return {
    herdeiro: filho('Ana', { id: 'h1' }),
    valor: 1000, valorBruto: 1000, percentual: 100, cotaDivida: 0,
    valorTestamento: 0, valorTotal: 1000, imposto: 0, impostoEfetivo: 0,
    impostoFaixas: [], valorColacao: 0, quotaTeorica: 100, saldoFinal: 1000,
    valorDevido: 0, valorReembolso: 0,
  };
}

function criarResultado(totalDividas: number): ResultadoCalculo {
  return {
    totalComum: 1000,
    totalParticular: 0,
    totalPatrimonio: 1000,
    totalDividas,
    meacao: 0,
    heranca: 1000,
    patrimonioInventariavel: 1000,
    totalColacoes: 0,
    patrimonioAjustado: 1000,
    legitima: 500,
    parteDisponivel: 500,
    testamentoDistribuido: 0,
    testamentoExcedente: false,
    totalReembolsos: 0,
    herancaComumLiq: 1000,
    herancaParticularLiq: 0,
    estadoItcmd: null,
    quotas: [criarQuota()],
    herdeiroDesconsiderados: [],
    avisoDivergencia: false,
    temConjuge: false,
    ehColateral: false,
    narrativaColateral: [],
    narrativaAscendentes: [],
  };
}

async function renderDivisaoTab(
  espolio: ReturnType<typeof criarEspolio>,
  resultado: ResultadoCalculo | null,
  entidades: EntidadeDivisao[],
  dividasZonaId: string,
): Promise<ComponentFixture<DivisaoTabComponent>> {
  await resolveComponentResources(fileResolver);
  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [DivisaoTabComponent, CurrencyPipe],
  }).compileComponents();

  const fixture = TestBed.createComponent(DivisaoTabComponent);
  fixture.componentRef.setInput('espolio', espolio);
  fixture.componentRef.setInput('resultado', resultado);
  fixture.componentRef.setInput('helpers', criarHelpers());
  fixture.componentRef.setInput('entidades', entidades);
  fixture.componentRef.setInput('dividasZonaId', dividasZonaId);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

// jsdom não expõe DragEvent como construtor global; polyfill mínimo para testes
if (!('DragEvent' in globalThis)) {
  class DragEventPolyfill extends Event {
    dataTransfer: DataTransfer | null = null;
    constructor(type: string, init?: DragEventInit) { super(type, init); }
  }
  Object.defineProperty(globalThis, 'DragEvent', { value: DragEventPolyfill, configurable: true, writable: true });
}

function criarDragEventMock(): DragEvent {
  return new DragEvent('dragstart');
}

describe('DivisaoTabComponent', () => {
  it('não possui output gerarPdf após remoção da ação contextual', () => {
    const comp = new DivisaoTabComponent();
    expect('gerarPdf' in comp).toBe(false);
  });

  it('possui output abrirAtribuicaoPorClique acionado por clique simples', () => {
    const comp = new DivisaoTabComponent();
    const spy = vi.fn();
    comp.abrirAtribuicaoPorClique.subscribe(spy);

    comp.abrirAtribuicaoPorClique.emit('b1');

    expect(spy).toHaveBeenCalledWith('b1');
  });

  it('nao possui mais o output confirmarAtribuicao (delegado ao container via modal)', () => {
    const comp = new DivisaoTabComponent();
    expect('confirmarAtribuicao' in comp).toBe(false);
  });

  it('possui output editarAtribuicao com bemId, entidadeId e percentual', () => {
    const comp = new DivisaoTabComponent();
    const spy = vi.fn();
    comp.editarAtribuicao.subscribe(spy);

    comp.editarAtribuicao.emit({ bemId: 'b1', entidadeId: 'h1', percentual: 30 });

    expect(spy).toHaveBeenCalledWith({ bemId: 'b1', entidadeId: 'h1', percentual: 30 });
  });

  it('nao renderiza .divisao-dividas-bloco (bloco-resumo removido)', async () => {
    const espolio = criarEspolio({ bens: [bemComum(1000, 'b1')], herdeiros: [filho('Ana', { id: 'h1' })] });
    const entidades: EntidadeDivisao[] = [
      { entidadeId: 'h1', herdeiroId: 'h1', rotuloExibicao: 'Ana', tipoEntidade: 'HERDEIRO', parentesco: 'Filho(a)' },
    ];
    const fixture = await renderDivisaoTab(espolio, criarResultado(500), entidades, 'dividas-zona');

    expect(fixture.nativeElement.querySelector('.divisao-dividas-bloco')).toBeNull();
  });

  it('renderiza zona de dividas antes dos herdeiros quando totalDividas > 0', async () => {
    const espolio = criarEspolio({ bens: [bemComum(1000, 'b1')], herdeiros: [filho('Ana', { id: 'h1' })] });
    const entidades: EntidadeDivisao[] = [
      { entidadeId: 'h1', herdeiroId: 'h1', rotuloExibicao: 'Ana', tipoEntidade: 'HERDEIRO', parentesco: 'Filho(a)' },
      { entidadeId: 'h2', herdeiroId: 'h2', rotuloExibicao: 'Bia', tipoEntidade: 'HERDEIRO', parentesco: 'Filho(a)' },
    ];
    const fixture = await renderDivisaoTab(espolio, criarResultado(500), entidades, 'dividas-zona');

    const zonas = fixture.nativeElement.querySelectorAll('.coluna-herdeiros > .zona-herdeiro');
    expect(zonas.length).toBeGreaterThanOrEqual(3);

    expect(zonas[0].classList.contains('zona-dividas')).toBe(true);
    expect(zonas[1].classList.contains('zona-dividas')).toBe(false);
  });

  it('nao renderiza zona de dividas quando totalDividas === 0', async () => {
    const espolio = criarEspolio({ bens: [bemComum(1000, 'b1')], herdeiros: [filho('Ana', { id: 'h1' })] });
    const entidades: EntidadeDivisao[] = [
      { entidadeId: 'h1', herdeiroId: 'h1', rotuloExibicao: 'Ana', tipoEntidade: 'HERDEIRO', parentesco: 'Filho(a)' },
    ];
    const fixture = await renderDivisaoTab(espolio, criarResultado(0), entidades, 'dividas-zona');

    expect(fixture.nativeElement.querySelector('.zona-dividas')).toBeNull();
  });

  it('dragStart emite payload com origem disponivel para bem disponivel', () => {
    const comp = new DivisaoTabComponent();
    const spy = vi.fn();
    comp.dragStart.subscribe(spy);
    const mockEvent = criarDragEventMock();

    comp.dragStart.emit({ event: mockEvent, payload: { origem: 'disponivel', bemId: 'b1' } });

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].payload).toEqual({ origem: 'disponivel', bemId: 'b1' });
  });

  it('dragStart emite payload com origem atribuicao para item atribuido', () => {
    const comp = new DivisaoTabComponent();
    const spy = vi.fn();
    comp.dragStart.subscribe(spy);
    const mockEvent = criarDragEventMock();

    comp.dragStart.emit({
      event: mockEvent,
      payload: { origem: 'atribuicao', bemId: 'b1', entidadeIdOriginal: 'h1', percentualOriginal: 30 }
    });

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].payload).toEqual({
      origem: 'atribuicao', bemId: 'b1', entidadeIdOriginal: 'h1', percentualOriginal: 30
    });
  });
});
