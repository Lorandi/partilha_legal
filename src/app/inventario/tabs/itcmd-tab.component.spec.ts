// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getTestBed, TestBed, type ComponentFixture } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { Injector, runInInjectionContext, ɵresolveComponentResources as resolveComponentResources } from '@angular/core';
import { ItcmdTabComponent } from './itcmd-tab.component';
import { ItcmdPorDivisaoService } from '../../domain/itcmd/itcmd-por-divisao.service';
import type { ResultadoItcmdPorDivisao } from '../../domain/itcmd/itcmd-por-divisao.service';
import { CalculoService } from '../../domain/calculo/calculo.service';
import type { ResultadoCalculo } from '../../domain/calculo/calculo.service';
import { criarEspolio, filho } from '../../test-helpers';
import { ITCMD_PARAMETROS } from '../../domain/itcmd/itcmd-parametros.port';
import type { ItcmdParametrosPort } from '../../domain/itcmd/itcmd-parametros.port';
import type { RegraItcmdResumo } from '../../domain/itcmd/itcmd-regras-resumo';

const UFS_ALL = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];

function buildResumoFake(): RegraItcmdResumo[] {
  return UFS_ALL.map(uf => {
    if (uf === 'RS') return {
      uf, tipo: 'progressivo gradual' as const,
      indexador: 'UPF-RS', valorIndexador: 28.3264,
      statusIndexador: 'oficial' as const, vigenciaIndexador: 'abril/2026',
      observacaoIndexador: null, aliquotaFlat: null,
      faixas: [{ limite: 2_000, aliquota: 0 }, { limite: null, aliquota: 3 }]
    };
    if (uf === 'SE') return {
      uf, tipo: 'progressivo gradual' as const,
      indexador: 'UFP/SE', valorIndexador: 76.06,
      statusIndexador: 'ultimo-conhecido' as const, vigenciaIndexador: 'outubro/2025',
      observacaoIndexador: 'Último valor divulgado (out/2025).', aliquotaFlat: null,
      faixas: [{ limite: 500, aliquota: 0 }, { limite: null, aliquota: 8 }]
    };
    if (uf === 'AP') return {
      uf, tipo: 'progressivo gradual' as const,
      indexador: 'UPF/AP', valorIndexador: 4.7211,
      statusIndexador: 'oficial' as const, vigenciaIndexador: 'abril/2026',
      observacaoIndexador: null, aliquotaFlat: null,
      faixas: [{ limite: 5_000, aliquota: 2 }, { limite: null, aliquota: 6 }]
    };
    if (uf === 'BA') return {
      uf, tipo: 'progressivo gradual' as const,
      indexador: null, valorIndexador: null,
      statusIndexador: null, vigenciaIndexador: null,
      observacaoIndexador: null, aliquotaFlat: null,
      faixas: [{ limite: 100_000, aliquota: 0 }, { limite: null, aliquota: 8 }]
    };
    if (uf === 'SP') return {
      uf, tipo: 'flat' as const,
      indexador: null, valorIndexador: null,
      statusIndexador: null, vigenciaIndexador: null,
      observacaoIndexador: null, aliquotaFlat: 4, faixas: []
    };
    return {
      uf, tipo: 'flat' as const,
      indexador: null, valorIndexador: null,
      statusIndexador: null, vigenciaIndexador: null,
      observacaoIndexador: null, aliquotaFlat: 4, faixas: []
    };
  });
}

const fakeItcmdParametros: ItcmdParametrosPort = {
  estaCarregado: () => true,
  obterRegra: (uf) => {
    if (uf === 'RS') return { tipo: 'progressivo gradual', valorIndexador: 28.3264, faixas: [{ limite: 2_000, aliquota: 0 }, { limite: null, aliquota: 3 }] };
    return null;
  },
  listarResumo: () => buildResumoFake()
};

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

let injector: Injector;
let svc: ItcmdPorDivisaoService;
let comp: ItcmdTabComponent;
let resultadoTeste: ResultadoCalculo;

const calculoFake: ResultadoItcmdPorDivisao = {
  divisaoCompleta: true,
  herdeiros: [{
    herdeiroId: 'h1',
    nomeHerdeiro: 'Ana',
    blocos: [{
      uf: 'RS', base: 100_000, aliquotaEfetiva: 3, imposto: 3_000,
      faixas: [
        { aliquota: 0, parcela: 56_652.80, valor: 0 },
        { aliquota: 3, parcela: 43_347.20, valor: 1_300.42 }
      ]
    }],
    totalImposto: 3_000
  }]
};

async function renderItcmdTab(
  resultado: ResultadoCalculo | null,
  opcoes: { estadoItcmd?: string | null; calculo?: ResultadoItcmdPorDivisao } = {}
): Promise<ComponentFixture<ItcmdTabComponent>> {
  await resolveComponentResources(fileResolver);
  TestBed.resetTestingModule();
  const mockSvc = { calcular: vi.fn().mockReturnValue(opcoes.calculo ?? calculoFake) };
  await TestBed.configureTestingModule({
    imports: [ItcmdTabComponent],
    providers: [
      { provide: ItcmdPorDivisaoService, useValue: mockSvc },
      { provide: ITCMD_PARAMETROS, useValue: fakeItcmdParametros }
    ],
  }).compileComponents();

  const estadoItcmd = opcoes.estadoItcmd === undefined ? 'RS' : opcoes.estadoItcmd;
  const espolio = criarEspolio({ estadoItcmd, herdeiros: [filho('Ana', { id: 'h1' })] });
  const fixture = TestBed.createComponent(ItcmdTabComponent);
  fixture.componentRef.setInput('espolio', espolio);
  fixture.componentRef.setInput('resultado', resultado);
  fixture.componentRef.setInput('atribuicoes', []);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

beforeEach(() => {
  injector = Injector.create({
    providers: [{ provide: ITCMD_PARAMETROS, useValue: fakeItcmdParametros }]
  });
  runInInjectionContext(injector, () => {
    svc = new ItcmdPorDivisaoService();
  });
  vi.spyOn(svc, 'calcular').mockReturnValue(calculoFake);
  const injectorWithSvc = Injector.create({
    providers: [
      { provide: ITCMD_PARAMETROS, useValue: fakeItcmdParametros },
      { provide: ItcmdPorDivisaoService, useValue: svc }
    ]
  });
  runInInjectionContext(injectorWithSvc, () => {
    const calculoSvc = new CalculoService();
    const espolio = criarEspolio({ estadoItcmd: 'RS', herdeiros: [filho('Ana', { id: 'h1' })] });
    resultadoTeste = calculoSvc.calcular(espolio);
    comp = new ItcmdTabComponent();
  });
  comp.espolio = criarEspolio({ estadoItcmd: 'RS', herdeiros: [filho('Ana', { id: 'h1' })] });
  comp.atribuicoes = [];
});

describe('ItcmdTabComponent', () => {

  it('retorna null quando resultado é null', () => {
    comp.resultado = null;
    expect(comp.calculoItcmd).toBeNull();
  });

  it('delega ao serviço quando resultado está disponível', () => {
    comp.resultado = resultadoTeste;
    const r = comp.calculoItcmd;
    expect(svc.calcular).toHaveBeenCalledWith(comp.espolio, resultadoTeste, comp.atribuicoes);
    expect(r).toBe(calculoFake);
  });

  it('retorna lista de herdeiros elegíveis quando divisão incompleta', () => {
    const incompleto: ResultadoItcmdPorDivisao = {
      divisaoCompleta: false,
      herdeiros: [{ herdeiroId: 'h1', nomeHerdeiro: 'Ana', blocos: [], totalImposto: 0 }]
    };
    vi.spyOn(svc, 'calcular').mockReturnValue(incompleto);
    comp.resultado = resultadoTeste;
    const r = comp.calculoItcmd!;
    expect(r.divisaoCompleta).toBe(false);
    expect(r.herdeiros).toHaveLength(1);
    expect(r.herdeiros[0].nomeHerdeiro).toBe('Ana');
  });

  it('mostra blocos por estado quando divisão completa', () => {
    comp.resultado = resultadoTeste;
    const r = comp.calculoItcmd!;
    expect(r.divisaoCompleta).toBe(true);
    expect(r.herdeiros[0].blocos).toHaveLength(1);
    expect(r.herdeiros[0].blocos[0].uf).toBe('RS');
  });

  it('mostra total consolidado de imposto por herdeiro', () => {
    comp.resultado = resultadoTeste;
    const r = comp.calculoItcmd!;
    expect(r.herdeiros[0].totalImposto).toBe(3_000);
  });

  describe('modal de alíquotas', () => {

    it('inicia com modal fechado', () => {
      expect(comp.mostrarModalAliquotasItcmd).toBe(false);
    });

    it('abrirModalAliquotas define mostrarModalAliquotasItcmd como true', () => {
      comp.abrirModalAliquotas();
      expect(comp.mostrarModalAliquotasItcmd).toBe(true);
    });

    it('fecharModalAliquotas define mostrarModalAliquotasItcmd como false', () => {
      comp.abrirModalAliquotas();
      comp.fecharModalAliquotas();
      expect(comp.mostrarModalAliquotasItcmd).toBe(false);
    });

    it('fecharModalPorEscape fecha o modal quando ele está aberto', () => {
      comp.abrirModalAliquotas();
      comp.fecharModalPorEscape();
      expect(comp.mostrarModalAliquotasItcmd).toBe(false);
    });

    it('regrasResumo contém as 27 UFs', () => {
      expect(comp.regrasResumo).toHaveLength(27);
    });

    it('regrasResumo inclui SE com indexador UFP/SE e status ultimo-conhecido', () => {
      const se = comp.regrasResumo.find(r => r.uf === 'SE');
      expect(se).toBeDefined();
      expect(se!.indexador).toBe('UFP/SE');
      expect(se!.statusIndexador).toBe('ultimo-conhecido');
      expect(se!.valorIndexador).toBe(76.06);
    });

    it('regrasResumo inclui RS como progressivo gradual com indexador', () => {
      const rs = comp.regrasResumo.find(r => r.uf === 'RS');
      expect(rs).toBeDefined();
      expect(rs!.tipo).toBe('progressivo gradual');
      expect(rs!.indexador).toBe('UPF-RS');
      expect(rs!.aliquotaFlat).toBeNull();
    });

    it('unidadeFaixa usa o indexador para estados indexados como AP', () => {
      const ap = comp.regrasResumo.find(r => r.uf === 'AP');
      expect(ap).toBeDefined();
      expect(comp.unidadeFaixa(ap!)).toBe('UPF/AP');
    });

    it('unidadeFaixa usa R$ para estados sem indexador como BA', () => {
      const ba = comp.regrasResumo.find(r => r.uf === 'BA');
      expect(ba).toBeDefined();
      expect(ba!.indexador).toBeNull();
      expect(comp.unidadeFaixa(ba!)).toBe('R$');
    });

    it('regrasResumo inclui SP como flat', () => {
      const sp = comp.regrasResumo.find(r => r.uf === 'SP');
      expect(sp).toBeDefined();
      expect(sp!.tipo).toBe('flat');
      expect(sp!.aliquotaFlat).toBe(4);
    });
  });

  describe('faixas no calculo por divisao', () => {
    it('calculoItcmd retorna blocos com faixas detalhadas', () => {
      comp.resultado = resultadoTeste;
      const r = comp.calculoItcmd!;
      expect(r.divisaoCompleta).toBe(true);
      expect(r.herdeiros[0].blocos[0].faixas.length).toBeGreaterThanOrEqual(1);
      expect(r.herdeiros[0].blocos[0].faixas[0].aliquota).toBe(0);
      expect(r.herdeiros[0].blocos[0].faixas[0].parcela).toBeGreaterThan(0);
    });
  });

  describe('renderização do template - tooltip de faixas', () => {
    it('renderiza .itcmd-tooltip-faixas na coluna Aliq. efetiva', async () => {
      const fixture = await renderItcmdTab(resultadoTeste);
      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('.itcmd-tooltip-faixas')).not.toBeNull();
    });

    it('exibe percentual da alíquota efetiva em .itcmd-aliquota-valor', async () => {
      const fixture = await renderItcmdTab(resultadoTeste);
      const el: HTMLElement = fixture.nativeElement;
      const span = el.querySelector('.itcmd-aliquota-valor');
      expect(span).not.toBeNull();
      expect(span!.textContent).toContain('3');
    });

    it('tooltip contém texto das duas faixas com alíquotas e valores', async () => {
      const fixture = await renderItcmdTab(resultadoTeste);
      const el: HTMLElement = fixture.nativeElement;
      const tooltip = el.querySelector('.itcmd-tooltip-faixas');
      expect(tooltip).not.toBeNull();
      const texto = tooltip!.textContent ?? '';
      expect(texto).toContain('Faixa 1');
      expect(texto).toContain('Faixa 2');
      expect(texto).toContain('0%');
      expect(texto).toContain('3%');
      const digitos = texto.replace(/\D/g, '');
      expect(digitos).toContain('5665280');
      expect(digitos).toContain('4334720');
    });

    it('sem resultado não renderiza .itcmd-tooltip-faixas', async () => {
      const fixture = await renderItcmdTab(null);
      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('.itcmd-tooltip-faixas')).toBeNull();
    });
  });
});

describe('ItcmdTabComponent - estados e avisos no template real', () => {
  function texto(fixture: ComponentFixture<ItcmdTabComponent>): string {
    const el: HTMLElement = fixture.nativeElement;
    return (el.textContent ?? '').replace(/\s+/g, ' ');
  }

  it('resultado null exibe orientação', async () => {
    const fixture = await renderItcmdTab(null);
    expect(texto(fixture)).toContain('Calcule a partilha na aba Quotas');
  });

  it('sem estadoItcmd solicita a localidade de abertura', async () => {
    const fixture = await renderItcmdTab(resultadoTeste, { estadoItcmd: null });
    expect(texto(fixture)).toContain('Localidade de abertura');
    expect(fixture.nativeElement.querySelector('.itcmd-herdeiro-card')).toBeNull();
  });

  it('divisão incompleta exibe aviso e herdeiros pendentes', async () => {
    const fixture = await renderItcmdTab(resultadoTeste, {
      calculo: { divisaoCompleta: false, herdeiros: [{ herdeiroId: 'h1', nomeHerdeiro: 'Ana', blocos: [], totalImposto: 0 }] }
    });
    const t = texto(fixture);
    expect(t).toContain('Conclua a divisão');
    expect(t).toContain('Ana');
    expect(t).toContain('Aguardando divisão');
  });

  it('divisão completa exibe bloco por UF e total por herdeiro', async () => {
    const fixture = await renderItcmdTab(resultadoTeste);
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('.itcmd-herdeiro-card')).toHaveLength(1);
    expect(el.querySelector('.itcmd-blocos-tabela tbody td')?.textContent).toContain('RS');
    expect(texto(fixture)).toContain('Total ITCMD');
    expect((el.querySelector('.itcmd-herdeiro-total')?.textContent ?? '').replace(/\D/g, '')).toBe('300000');
  });

  it('regra ausente produz "Sem tributação" sem inventar alíquota', async () => {
    const fixture = await renderItcmdTab(resultadoTeste, {
      calculo: { divisaoCompleta: true, herdeiros: [{ herdeiroId: 'h1', nomeHerdeiro: 'Ana', blocos: [], totalImposto: 0 }] }
    });
    expect(texto(fixture)).toContain('Sem tributação');
    expect(fixture.nativeElement.querySelector('.itcmd-blocos-tabela')).toBeNull();
  });

  it('exibe aviso de estimativa e data-base mesmo sem resultado', async () => {
    const fixture = await renderItcmdTab(null);
    const t = texto(fixture);
    expect(t).toContain('Estimativa informativa de ITCMD');
    expect(t).toContain('legislação estadual vigente');
    expect(t).toContain('abril/2026');
    expect(t).not.toMatch(/cálculo oficial|valor exato|valor devido definitivo/i);
  });

  it('modal abre, lista 27 UFs, diferencia último valor conhecido e fecha por botão, backdrop e Escape', async () => {
    const fixture = await renderItcmdTab(resultadoTeste);
    const el: HTMLElement = fixture.nativeElement;
    const abrir = (): void => {
      el.querySelector<HTMLButtonElement>('.itcmd-link-aliquotas')?.click();
      fixture.detectChanges();
    };

    abrir();
    expect(el.querySelectorAll('.aliquotas-tabela tbody tr')).toHaveLength(27);
    expect(el.querySelectorAll('.linha-indexador-provisorio')).toHaveLength(1);
    expect(el.querySelector('.linha-indexador-provisorio .cel-uf')?.textContent).toContain('SE');
    expect(el.querySelector('.indexador-aviso')?.textContent).toContain('provisório');
    expect(el.querySelector('.modal-nota')?.textContent).toContain('abril/2026');

    el.querySelector<HTMLButtonElement>('.modal-fechar')?.click();
    fixture.detectChanges();
    expect(el.querySelector('.modal-backdrop')).toBeNull();

    abrir();
    el.querySelector<HTMLElement>('.modal-backdrop')?.click();
    fixture.detectChanges();
    expect(el.querySelector('.modal-backdrop')).toBeNull();

    abrir();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(el.querySelector('.modal-backdrop')).toBeNull();
  });

  it('não possui bloqueio comercial', async () => {
    const fixture = await renderItcmdTab(resultadoTeste);
    expect(texto(fixture)).not.toMatch(/plano|pro beta|upgrade|assine/i);
  });
});
