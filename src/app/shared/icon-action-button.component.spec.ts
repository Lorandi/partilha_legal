// @vitest-environment jsdom
import '@angular/compiler';
import { ɵresolveComponentResources as resolveComponentResources } from '@angular/core';
import { getTestBed, TestBed, type ComponentFixture } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { describe, expect, it, vi } from 'vitest';
import { IconActionButtonComponent } from './icon-action-button.component';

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

describe('IconActionButtonComponent', () => {
  async function render(
    overrides: Partial<Pick<IconActionButtonComponent, 'icon' | 'variant' | 'tooltip' | 'ariaLabel' | 'blocked'>> = {}
  ): Promise<ComponentFixture<IconActionButtonComponent>> {
    await resolveComponentResources(fileResolver);
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [IconActionButtonComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(IconActionButtonComponent);
    Object.assign(fixture.componentInstance, {
      tooltip: 'Acao',
      ariaLabel: 'Acao',
      ...overrides,
    });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('renderiza classe base, tooltip e aria-label', async () => {
    const fixture = await render({ tooltip: 'Editar', ariaLabel: 'Editar herdeiro' });
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    const tooltip = fixture.nativeElement.querySelector('.btn-tooltip') as HTMLElement;

    expect(button.type).toBe('button');
    expect(button.classList.contains('btn-icone')).toBe(true);
    expect(button.classList.contains('btn-acao-item')).toBe(true);
    expect(button.getAttribute('aria-label')).toBe('Editar herdeiro');
    expect(tooltip.textContent?.trim()).toBe('Editar');
  });

  it('renderiza variante de perigo', async () => {
    const fixture = await render({ variant: 'danger' });
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;

    expect(button.classList.contains('btn-icone-perigo')).toBe(true);
  });

  it('renderiza icone de editar por padrao', async () => {
    const fixture = await render();
    const editPath = fixture.nativeElement.querySelector('svg path[d^="M11 4"]');

    expect(editPath).not.toBeNull();
  });

  it('renderiza icone de excluir', async () => {
    const fixture = await render({ icon: 'delete' });
    const deletePolyline = fixture.nativeElement.querySelector('svg polyline[points="3 6 5 6 21 6"]');

    expect(deletePolyline).not.toBeNull();
  });

  it('emite MouseEvent ao clicar no botao renderizado', async () => {
    const fixture = await render();
    const spy = vi.fn();
    fixture.componentInstance.clicked.subscribe(spy);

    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    button.click();

    expect(spy).toHaveBeenCalledOnce();
    expect(spy.mock.calls[0][0]).toBeInstanceOf(MouseEvent);
  });

  it('renderiza icone de download', async () => {
    const fixture = await render({ icon: 'download' });
    const pathD = fixture.nativeElement.querySelector('svg path[d^="M21 15"]');

    expect(pathD).not.toBeNull();
  });

  it('aplica classe de bloqueado e preserva clique', async () => {
    const fixture = await render({ blocked: true });
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    const spy = vi.fn();
    fixture.componentInstance.clicked.subscribe(spy);

    expect(button.classList.contains('btn-icone-bloqueado')).toBe(true);
    expect(button.type).toBe('button');

    button.click();
    expect(spy).toHaveBeenCalledOnce();
  });
});
