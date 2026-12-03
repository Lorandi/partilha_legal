// @vitest-environment jsdom
import '@angular/compiler';
import { ɵresolveComponentResources as resolveComponentResources } from '@angular/core';
import { getTestBed, TestBed, type ComponentFixture } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bemComum, criarEspolio, filho } from '../../test-helpers';
import type { ResultadoCalculo } from '../../domain/calculo/calculo.service';
import type { Espolio, ItemTestamento } from '../../domain/entities/espolio.types';
import { TestamentoPanelComponent } from './testamento-panel.component';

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

async function renderPainel(
  espolio: Espolio,
  resultado: ResultadoCalculo | null = null
): Promise<ComponentFixture<TestamentoPanelComponent>> {
  await resolveComponentResources(fileResolver);
  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [TestamentoPanelComponent],
  }).compileComponents();

  const fixture = TestBed.createComponent(TestamentoPanelComponent);
  fixture.componentRef.setInput('espolio', espolio);
  fixture.componentRef.setInput('resultado', resultado);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('TestamentoPanelComponent', () => {
  const ana = filho('Ana', { id: 'h1' });
  const bem = { ...bemComum(100_000), id: 'b1', descricao: 'Casa' };
  const item: ItemTestamento = { id: 't1', herdeiroId: 'h1', bemId: 'b1', modo: 'percentual', percentualBem: 40, valor: 40_000 };

  let comp: TestamentoPanelComponent;

  beforeEach(() => {
    comp = new TestamentoPanelComponent();
  });

  describe('logica', () => {
    it('podeAdicionarTestamento exige herdeiro vivo e ao menos um bem', () => {
      comp.espolio = criarEspolio({ herdeiros: [ana], bens: [bem] });
      expect(comp.podeAdicionarTestamento).toBe(true);

      comp.espolio = criarEspolio({ herdeiros: [ana], bens: [] });
      expect(comp.podeAdicionarTestamento).toBe(false);

      comp.espolio = criarEspolio({ herdeiros: [{ ...ana, falecido: true }], bens: [bem] });
      expect(comp.podeAdicionarTestamento).toBe(false);
    });

    it('getNomeHerdeiro e getNomeBem resolvem nomes e usam travessao quando ausentes', () => {
      comp.espolio = criarEspolio({ herdeiros: [ana], bens: [bem] });
      expect(comp.getNomeHerdeiro('h1')).toBe('Ana');
      expect(comp.getNomeHerdeiro('x')).toBe('—');
      expect(comp.getNomeBem('b1')).toBe('Casa');
      expect(comp.getNomeBem(null)).toBe('—');
      expect(comp.getNomeBem('x')).toBe('—');
    });

    it('getPercentualSobreDisponivel usa a parte disponivel do resultado', () => {
      comp.resultado = { parteDisponivel: 200_000 } as ResultadoCalculo;
      expect(comp.getPercentualSobreDisponivel(50_000)).toBe(25);
      comp.resultado = null;
      expect(comp.getPercentualSobreDisponivel(50_000)).toBe(0);
    });
  });

  describe('renderizacao e eventos', () => {
    it('renderiza os itens de testamento com herdeiro, bem e valor', async () => {
      const fixture = await renderPainel(
        criarEspolio({ herdeiros: [ana], bens: [bem], itensTestamento: [item] }),
        { parteDisponivel: 100_000, testamentoDistribuido: 40_000 } as ResultadoCalculo
      );
      const el = fixture.nativeElement as HTMLElement;

      expect(el.querySelectorAll('.card').length).toBe(1);
      expect(el.textContent).toContain('Ana');
      expect(el.textContent).toContain('Casa');
      expect(el.textContent).toContain('Parte Disponível Original');
    });

    it('nao renderiza lista quando nao ha itens', async () => {
      const fixture = await renderPainel(criarEspolio({ herdeiros: [ana], bens: [bem], itensTestamento: [] }));
      expect((fixture.nativeElement as HTMLElement).querySelector('.lista')).toBeNull();
    });

    it('emite abrirTestamento ao clicar em Adicionar e desabilita sem herdeiro ou bem', async () => {
      const fixture = await renderPainel(criarEspolio({ herdeiros: [ana], bens: [bem] }));
      const emitido = vi.fn();
      fixture.componentInstance.abrirTestamento.subscribe(emitido);
      const botao = (fixture.nativeElement as HTMLElement).querySelector('.btn-adicionar-sm') as HTMLButtonElement;

      expect(botao.disabled).toBe(false);
      botao.click();
      expect(emitido).toHaveBeenCalledTimes(1);

      const semBens = await renderPainel(criarEspolio({ herdeiros: [ana], bens: [] }));
      const botaoDesabilitado = (semBens.nativeElement as HTMLElement).querySelector('.btn-adicionar-sm') as HTMLButtonElement;
      expect(botaoDesabilitado.disabled).toBe(true);
    });

    it('emite editarTestamento com o item e removerTestamento com o id', async () => {
      const fixture = await renderPainel(
        criarEspolio({ herdeiros: [ana], bens: [bem], itensTestamento: [item] })
      );
      const editar = vi.fn();
      const remover = vi.fn();
      fixture.componentInstance.editarTestamento.subscribe(editar);
      fixture.componentInstance.removerTestamento.subscribe(remover);
      const el = fixture.nativeElement as HTMLElement;

      (el.querySelector('[aria-label="Editar testamento"]') as HTMLElement).click();
      (el.querySelector('[aria-label="Excluir testamento"]') as HTMLElement).click();

      expect(editar).toHaveBeenCalledWith({ item });
      expect(remover).toHaveBeenCalledWith('t1');
    });

    it('exibe alerta quando o testamento excede a parte disponivel', async () => {
      const fixture = await renderPainel(
        criarEspolio({ herdeiros: [ana], bens: [bem], itensTestamento: [item] }),
        { parteDisponivel: 10_000, testamentoDistribuido: 40_000, testamentoExcedente: true } as ResultadoCalculo
      );
      expect((fixture.nativeElement as HTMLElement).querySelector('.aviso-alerta')).not.toBeNull();
    });
  });
});
