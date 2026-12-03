// @vitest-environment jsdom
import '@angular/compiler';
import { ɵresolveComponentResources as resolveComponentResources } from '@angular/core';
import { getTestBed, TestBed, type ComponentFixture } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarEspolio, filho, irmao, neto, outro, sobrinho } from '../../test-helpers';
import type { Espolio } from '../../domain/entities/espolio.types';
import { HerdeirosTabComponent } from './herdeiros-tab.component';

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

async function renderHerdeirosTab(espolio: Espolio): Promise<ComponentFixture<HerdeirosTabComponent>> {
  await resolveComponentResources(fileResolver);
  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [HerdeirosTabComponent],
  }).compileComponents();

  const fixture = TestBed.createComponent(HerdeirosTabComponent);
  fixture.componentRef.setInput('espolio', espolio);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('HerdeirosTabComponent', () => {
  let comp: HerdeirosTabComponent;

  beforeEach(() => {
    comp = new HerdeirosTabComponent();
  });

  describe('representaIdEfetivo', () => {
    it('retorna null quando nao ha representacao', () => {
      comp.espolio = criarEspolio({ herdeiros: [filho('Ana')] });
      expect(comp.representaIdEfetivo(comp.espolio.herdeiros[0])).toBeNull();
    });

    it('resolve neto pelo ascendente pre-morto', () => {
      const pai = filho('Carlos', { id: 'pai-1', falecido: true });
      const n1 = neto('Joao', { ascendenteId: 'pai-1', representaId: null });
      comp.espolio = criarEspolio({ herdeiros: [pai, n1] });

      expect(comp.representaIdEfetivo(n1)).toBe('pai-1');
      expect(comp.nomeRepresentadoDireto(n1)).toBe('Carlos');
    });

    it('resolve sobrinho pelo ascendente irmao pre-morto', () => {
      const tioFalecido = irmao('Marcos', { id: 'irmao-1', falecido: true });
      const sobr = sobrinho('Paulo', { ascendenteId: 'irmao-1', representaId: null });
      comp.espolio = criarEspolio({ herdeiros: [tioFalecido, sobr] });

      expect(comp.representaIdEfetivo(sobr)).toBe('irmao-1');
      expect(comp.nomeRepresentadoDireto(sobr)).toBe('Marcos');
    });

    it('mantem Outro representando neto pre-morto', () => {
      const pai = filho('Carlos', { id: 'pai-1', falecido: true });
      const netoFalecido = neto('Joao', { id: 'neto-1', falecido: true, ascendenteId: 'pai-1', representaId: 'pai-1' });
      const outroHerdeiro = outro('Rodrigo', { id: 'outro-1', representaId: 'neto-1' });
      comp.espolio = criarEspolio({ herdeiros: [pai, netoFalecido, outroHerdeiro] });

      expect(comp.representaIdEfetivo(outroHerdeiro)).toBe('neto-1');
      expect(comp.nomeRepresentadoDireto(outroHerdeiro)).toBe('Joao');
    });

    it('mantem vinculo salvo de Outro mesmo sem representacao efetiva', () => {
      const pai = filho('Carlos', { id: 'pai-1', falecido: false });
      const outroHerdeiro = outro('Rodrigo', { id: 'outro-1', representaId: 'pai-1' });
      comp.espolio = criarEspolio({ herdeiros: [pai, outroHerdeiro] });

      expect(comp.representaIdEfetivo(outroHerdeiro)).toBeNull();
      expect(comp.nomeVinculoSalvo(outroHerdeiro)).toBe('Carlos');
    });
  });

  describe('template de acoes', () => {
    it('renderiza tooltips e aria-labels dos botoes de editar e excluir', async () => {
      const h = filho('Maria', { id: 'her-1' });
      const fixture = await renderHerdeirosTab(criarEspolio({ herdeiros: [h] }));
      const buttons = fixture.nativeElement.querySelectorAll('app-icon-action-button button') as NodeListOf<HTMLButtonElement>;

      expect(buttons).toHaveLength(2);
      expect(buttons[0].getAttribute('aria-label')).toBe('Editar herdeiro');
      expect(buttons[0].querySelector('.btn-tooltip')?.textContent?.trim()).toBe('Editar');
      expect(buttons[1].getAttribute('aria-label')).toBe('Excluir herdeiro');
      expect(buttons[1].classList.contains('btn-icone-perigo')).toBe(true);
      expect(buttons[1].querySelector('.btn-tooltip')?.textContent?.trim()).toBe('Excluir');
    });

    it('editar e remover emitem os payloads ao clicar nos botoes renderizados', async () => {
      const h = filho('Maria', { id: 'her-1' });
      const fixture = await renderHerdeirosTab(criarEspolio({ herdeiros: [h] }));
      const editarSpy = vi.fn();
      const removerSpy = vi.fn();
      fixture.componentInstance.editar.subscribe(editarSpy);
      fixture.componentInstance.remover.subscribe(removerSpy);

      const buttons = fixture.nativeElement.querySelectorAll('app-icon-action-button button') as NodeListOf<HTMLButtonElement>;
      buttons[0].click();
      buttons[1].click();

      expect(editarSpy).toHaveBeenCalledWith(h);
      expect(removerSpy).toHaveBeenCalledWith('her-1');
    });
  });
});
