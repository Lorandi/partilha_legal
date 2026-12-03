// @vitest-environment jsdom
import '@angular/compiler';
import { NgModule, ɵresolveComponentResources as resolveComponentResources } from '@angular/core';
import { getTestBed, TestBed, type ComponentFixture } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuotaHerdeiro } from '../../domain/calculo/calculo.service';
import type { Herdeiro } from '../../domain/entities/espolio.types';
import { filho } from '../../test-helpers';
import { QuotasPieChartComponent } from './quotas-pie-chart.component';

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

@NgModule({ providers: [] })
class PieChartVitestTestModule {}

const ANGULAR_TESTBED_SETUP = Symbol.for('@angular/cli/testbed-setup');
const usaTemplateReal = Boolean((globalThis as Record<PropertyKey, unknown>)[ANGULAR_TESTBED_SETUP]);
if (!usaTemplateReal) {
  getTestBed().initTestEnvironment(
    [BrowserTestingModule, PieChartVitestTestModule],
    platformBrowserTesting(),
    { errorOnUnknownElements: false, errorOnUnknownProperties: false }
  );
  (globalThis as Record<symbol, boolean>)[ANGULAR_TESTBED_SETUP] = true;
}

function criarQuota(herdeiro: Herdeiro, overrides: Partial<QuotaHerdeiro> = {}): QuotaHerdeiro {
  return {
    herdeiro, valor: 0, valorBruto: 0, percentual: 0, cotaDivida: 0,
    valorTestamento: 0, valorTotal: 0, imposto: 0, impostoEfetivo: 0,
    impostoFaixas: [], valorColacao: 0, quotaTeorica: 0, saldoFinal: 0,
    valorDevido: 0, valorReembolso: 0, ...overrides,
  };
}

const mockMQL = {
  matches: true,
  media: '(hover: hover) and (pointer: fine)',
  onchange: null,
  addListener: vi.fn(),
  removeListener: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  dispatchEvent: vi.fn(),
} satisfies MediaQueryList;

const mockSvgBCR = new DOMRect(0, 0, 200, 200);

function mockMatchMedia(matches = true): void {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockReturnValue({ ...mockMQL, matches }),
  });
}

describe('QuotasPieChartComponent', () => {
  let comp: QuotasPieChartComponent;

  beforeEach(() => {
    mockMatchMedia();
    comp = new QuotasPieChartComponent();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calcula as fatias sobre a partilha (valor + testamento)', () => {
    const ana = filho('Ana');
    const bruno = filho('Bruno');

    comp.quotas = [
      criarQuota(ana, { valor: 60_000 }),
      criarQuota(bruno, { valor: 40_000 }),
    ];
    comp.ngOnChanges();

    expect(comp.fatias).toHaveLength(2);
    expect(comp.fatias[0].pct).toBe(60);
    expect(comp.fatias[0].valorPartilha).toBe(60_000);
    expect(comp.fatias[0].valorFinal).toBe(60_000);
    expect(comp.fatias[1].pct).toBe(40);
  });

  it('desenha um anel completo quando ha um unico herdeiro com 100% da partilha', () => {
    comp.quotas = [criarQuota(filho('Ana'), { valor: 100_000 })];
    comp.ngOnChanges();

    expect(comp.fatias).toHaveLength(1);
    expect(comp.fatias[0].pct).toBe(100);
    expect(comp.fatias[0].path).toContain('A 92 92 0 1 1');
    expect(comp.fatias[0].path).toContain('A 50 50 0 1 0');
  });

  it('omite o grafico quando nao ha partilha positiva', () => {
    comp.quotas = [criarQuota(filho('Ana'), { valor: 0, valorTestamento: 0 })];
    comp.ngOnChanges();

    expect(comp.fatias).toEqual([]);
    expect(comp.tooltipData).toBeNull();
  });

  it('so exibe o total final quando a diferenca superar meio centavo', () => {
    const base = {
      id: 'ana',
      nome: 'Ana',
      pct: 50,
      cor: '#000',
      path: '',
      labelX: 0,
      labelY: 0,
      showLabel: true,
      anchorX: 100,
      anchorY: 100,
    };

    expect(comp.shouldShowValorFinal({ ...base, valorPartilha: 100, valorFinal: 100.004 })).toBe(false);
    expect(comp.shouldShowValorFinal({ ...base, valorPartilha: 100, valorFinal: 100.006 })).toBe(true);
  });

  it('mantem fatias com id correspondente ao herdeiro.id', () => {
    const ana = filho('Ana');
    const bruno = filho('Bruno');

    comp.quotas = [criarQuota(ana, { valor: 60_000 }), criarQuota(bruno, { valor: 40_000 })];
    comp.ngOnChanges();

    expect(comp.fatias[0].id).toBe(ana.id);
    expect(comp.fatias[1].id).toBe(bruno.id);
  });

  it('calcula anchorX e anchorY para cada fatia', () => {
    comp.quotas = [criarQuota(filho('Ana'), { valor: 100_000 })];
    comp.ngOnChanges();

    expect(comp.fatias[0].anchorX).toBeGreaterThan(0);
    expect(comp.fatias[0].anchorY).toBeGreaterThan(0);
  });

  it('fornece metodos setActiveFatia, clearActiveFatia e isActive', () => {
    const ana = filho('Ana');
    const bruno = filho('Bruno');

    comp.quotas = [criarQuota(ana, { valor: 60_000 }), criarQuota(bruno, { valor: 40_000 })];
    comp.ngOnChanges();

    expect(comp.isActive(comp.fatias[0])).toBe(false);
    expect(typeof comp.setActiveFatia).toBe('function');
    expect(typeof comp.clearActiveFatia).toBe('function');
    expect(typeof comp.isActive).toBe('function');

    comp.clearActiveFatia();
    expect(comp.activeFatiaId).toBeNull();
  });

  it('mantem contratos existentes de calculo de quotas', () => {
    const ana = filho('Ana');
    const bruno = filho('Bruno');

    comp.quotas = [
      criarQuota(ana, { valor: 60_000, valorTestamento: 10_000 }),
      criarQuota(bruno, { valor: 40_000 }),
    ];
    comp.ngOnChanges();

    expect(comp.fatias[0].valorPartilha).toBe(70_000);
    expect(comp.fatias[0].valorFinal).toBe(70_000);
    expect(comp.fatias[0].pct).toBeCloseTo((70 / 110) * 100, 0);
    expect(comp.fatias[1].pct).toBeCloseTo((40 / 110) * 100, 0);
  });

  it('nao ativa hover quando matchMedia retorna matches false (dispositivo sem hover fino)', () => {
    mockMatchMedia(false);
    comp = new QuotasPieChartComponent();
    comp.quotas = [criarQuota(filho('Ana'), { valor: 100_000 })];
    comp.ngOnChanges();

    const fatia = comp.fatias[0];
    comp.setActiveFatia(fatia, 'legend');

    expect(comp.activeFatiaId).toBeNull();
    expect(comp.tooltipData).toBeNull();
  });
});

describe('QuotasPieChartComponent - sincronizacao hover com DOM real', () => {
  let fixture: ComponentFixture<QuotasPieChartComponent>;
  let comp: QuotasPieChartComponent;
  let el: HTMLElement;
  let ana: Herdeiro;
  let bruno: Herdeiro;

  beforeEach(async () => {
    mockMatchMedia();

    await resolveComponentResources(fileResolver);

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [QuotasPieChartComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(QuotasPieChartComponent);
    comp = fixture.componentInstance;
    el = fixture.nativeElement;

    ana = filho('Ana');
    bruno = filho('Bruno');
    fixture.componentRef.setInput('quotas', [
      criarQuota(ana, { valor: 60_000 }),
      criarQuota(bruno, { valor: 40_000 }),
    ]);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('aplica pizza-item-ativo e pizza-segmento-ativo ao fazer mouseenter na legenda', () => {
    const items = el.querySelectorAll<HTMLElement>('.pizza-item');
    const segments = el.querySelectorAll<SVGPathElement>('path.pizza-segmento');
    expect(items.length).toBe(2);

    items[0].dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();

    expect(items[0].classList.contains('pizza-item-ativo')).toBe(true);
    expect(items[1].classList.contains('pizza-item-ativo')).toBe(false);
    expect(segments[0].classList.contains('pizza-segmento-ativo')).toBe(true);
    expect(segments[1].classList.contains('pizza-segmento-ativo')).toBe(false);
  });

  it('renderiza tooltip no DOM com nome do herdeiro ao fazer hover na legenda', () => {
    const items = el.querySelectorAll<HTMLElement>('.pizza-item');

    items[0].dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();

    const tooltip = el.querySelector('.pizza-tooltip');
    expect(tooltip).not.toBeNull();
    expect(tooltip?.querySelector('.pizza-tt-nome')?.textContent?.trim()).toBe('Ana');
    expect(tooltip?.querySelector('.pizza-tt-pct')?.textContent).toContain('%');
  });

  it('aplica pizza-segmento-ativo e pizza-item-ativo ao fazer mouseenter no segmento', () => {
    const svg = el.querySelector('svg');
    expect(svg).not.toBeNull();
    vi.spyOn(svg!, 'getBoundingClientRect').mockReturnValue(mockSvgBCR);

    const segments = el.querySelectorAll<SVGPathElement>('path.pizza-segmento');
    const items = el.querySelectorAll<HTMLElement>('.pizza-item');

    segments[0].dispatchEvent(new MouseEvent('mouseenter', { clientX: 100, clientY: 50 }));
    fixture.detectChanges();

    expect(segments[0].classList.contains('pizza-segmento-ativo')).toBe(true);
    expect(items[0].classList.contains('pizza-item-ativo')).toBe(true);
  });

  it('remove tooltip e classes ativas ao fazer mouseleave no segmento', () => {
    const svg = el.querySelector('svg');
    expect(svg).not.toBeNull();
    vi.spyOn(svg!, 'getBoundingClientRect').mockReturnValue(mockSvgBCR);

    const segments = el.querySelectorAll<SVGPathElement>('path.pizza-segmento');
    const items = el.querySelectorAll<HTMLElement>('.pizza-item');

    segments[0].dispatchEvent(new MouseEvent('mouseenter', { clientX: 100, clientY: 50 }));
    fixture.detectChanges();

    expect(segments[0].classList.contains('pizza-segmento-ativo')).toBe(true);
    expect(el.querySelector('.pizza-tooltip')).not.toBeNull();

    segments[0].dispatchEvent(new MouseEvent('mouseleave'));
    fixture.detectChanges();

    expect(el.querySelector('.pizza-tooltip')).toBeNull();
    expect(segments[0].classList.contains('pizza-segmento-ativo')).toBe(false);
    expect(items[0].classList.contains('pizza-item-ativo')).toBe(false);
  });

  it('remove tooltip e classes ativas ao fazer mouseleave na legenda', () => {
    const items = el.querySelectorAll<HTMLElement>('.pizza-item');

    items[0].dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();

    expect(el.querySelector('.pizza-tooltip')).not.toBeNull();
    expect(items[0].classList.contains('pizza-item-ativo')).toBe(true);

    items[0].dispatchEvent(new MouseEvent('mouseleave'));
    fixture.detectChanges();

    expect(el.querySelector('.pizza-tooltip')).toBeNull();
    expect(items[0].classList.contains('pizza-item-ativo')).toBe(false);
  });

  it('mantem tooltip visivel e ativo apos recalcular quotas com hover na legenda', () => {
    const items = el.querySelectorAll<HTMLElement>('.pizza-item');

    items[0].dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();

    expect(el.querySelector('.pizza-tooltip')).not.toBeNull();
    expect(comp.activeFatiaId).toBe(ana.id);

    fixture.componentRef.setInput('quotas', [
      criarQuota(ana, { valor: 80_000 }),
      criarQuota(bruno, { valor: 20_000 }),
    ]);
    fixture.detectChanges();

    const tooltip = el.querySelector('.pizza-tooltip');
    expect(tooltip).not.toBeNull();
    expect(tooltip?.querySelector('.pizza-tt-nome')?.textContent?.trim()).toBe('Ana');
    expect(comp.activeFatiaId).toBe(ana.id);
  });

  it('posiciona tooltip usando anchorX/anchorY da fatia ao fazer mouseenter na legenda, ignorando clientX/clientY', () => {
    const items = el.querySelectorAll<HTMLElement>('.pizza-item');

    items[0].dispatchEvent(new MouseEvent('mouseenter', { clientX: 999, clientY: 999 }));
    fixture.detectChanges();

    const fatia = comp.fatias[0];
    expect(comp.tooltipX).toBe(fatia.anchorX + 14);
    expect(comp.tooltipY).toBe(fatia.anchorY - 68);
  });
});
