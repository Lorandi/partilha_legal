// @vitest-environment jsdom
import '@angular/compiler';
import { ɵresolveComponentResources as resolveComponentResources } from '@angular/core';
import { getTestBed, TestBed, type ComponentFixture } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { provideRouter, Router } from '@angular/router';
import type { User } from '@angular/fire/auth';
import { Observable, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../infrastructure/auth.service';
import { LandingComponent } from './landing.component';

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

const usuario = { uid: 'u1' } as User;

async function renderizar(user$: Observable<User | null>): Promise<{ fixture: ComponentFixture<LandingComponent>; navigate: ReturnType<typeof vi.spyOn> }> {
  await resolveComponentResources(fileResolver);
  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [LandingComponent],
    providers: [provideRouter([]), { provide: AuthService, useValue: { user$ } }]
  }).compileComponents();
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(LandingComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, navigate };
}

function texto(fixture: ComponentFixture<LandingComponent>): string {
  return ((fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');
}

describe('LandingComponent', () => {
  let anonimo: Awaited<ReturnType<typeof renderizar>>;

  beforeEach(async () => {
    anonimo = await renderizar(of(null));
  });

  it('cria com usuario anonimo e nao redireciona', () => {
    expect(anonimo.fixture.componentInstance).toBeTruthy();
    expect(anonimo.navigate).not.toHaveBeenCalled();
  });

  it('usuario autenticado navega uma unica vez para /inventario', async () => {
    const { navigate } = await renderizar(of(usuario));

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/inventario']);
  });

  it('renderiza o nome e a descricao oficial', () => {
    const el = anonimo.fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toBe('Partilha Legal');
    expect(texto(anonimo.fixture)).toContain('Simulação clara e organizada da partilha sucessória.');
  });

  it('CTAs principais apontam para /entrar e nenhum link abre nova aba', () => {
    const el = anonimo.fixture.nativeElement as HTMLElement;
    const links = Array.from(el.querySelectorAll('a'));

    expect(links.length).toBeGreaterThanOrEqual(3);
    for (const link of links) {
      expect(link.getAttribute('href')).toBe('/entrar');
      expect(link.getAttribute('target')).toBeNull();
    }
    expect(el.querySelector('.landing-hero a')?.textContent?.trim()).toBe('Entrar');
  });

  it('apresenta propositos, funcionamento e limites antes do rodape', () => {
    const el = anonimo.fixture.nativeElement as HTMLElement;
    const titulos = Array.from(el.querySelectorAll('h2')).map(h => h.textContent?.trim());

    expect(titulos).toContain('O que você pode organizar');
    expect(titulos).toContain('Como funciona');
    expect(titulos).toContain('Limites da simulação');

    const limites = el.querySelector('#titulo-limites');
    const rodape = el.querySelector('footer');
    expect(limites && rodape && (limites.compareDocumentPosition(rodape) & Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
  });

  it('recomenda a conferencia por profissional habilitado e nao promete resultado', () => {
    const t = texto(anonimo.fixture);

    expect(t).toContain('profissional habilitado');
    expect(t).toContain('não substitui análise jurídica, fiscal ou documental');
    expect(t).not.toMatch(/segurança jurídica|garante|garantia|decide|resolve|otimiza|exatidão|valor oficial|assegura|sem erros/i);
  });

  it('nao contem identidade antiga, conteudo comercial ou contatos', () => {
    const t = texto(anonimo.fixture);

    expect(t).not.toMatch(/Partilha Certa|Herança\+|plano|preço|assinatura|beta|whatsapp|contato|@|\+55|https?:|www\./i);
  });

  it('usa HTML semantico com um unico h1', () => {
    const el = anonimo.fixture.nativeElement as HTMLElement;

    expect(el.querySelectorAll('h1')).toHaveLength(1);
    expect(el.querySelector('header')).not.toBeNull();
    expect(el.querySelector('main')).not.toBeNull();
    expect(el.querySelector('footer')).not.toBeNull();
    expect(el.querySelector('img')?.getAttribute('alt')).toBe('');
  });
});
