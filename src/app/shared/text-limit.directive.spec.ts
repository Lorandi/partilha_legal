// @vitest-environment jsdom
import '@angular/compiler';
import { Component } from '@angular/core';
import { getTestBed, TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { By } from '@angular/platform-browser';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TextLimitDirective } from './text-limit.directive';
import { TipoLimiteTexto, LIMITE_CARACTERES_TEXTO } from './input-validation';

const ANGULAR_TESTBED_SETUP = Symbol.for('@angular/cli/testbed-setup');
if (!(globalThis as Record<PropertyKey, unknown>)[ANGULAR_TESTBED_SETUP]) {
  getTestBed().initTestEnvironment(
    [BrowserTestingModule],
    platformBrowserTesting(),
    { errorOnUnknownElements: true, errorOnUnknownProperties: true }
  );
  (globalThis as Record<symbol, boolean>)[ANGULAR_TESTBED_SETUP] = true;
}

@Component({
  standalone: true,
  imports: [TextLimitDirective],
  template: `<input [appTextLimit]="'TEXTO_CURTO'" />`,
})
class HostCurtoComponent {}

@Component({
  standalone: true,
  imports: [TextLimitDirective],
  template: `<input [appTextLimit]="'TEXTO_LONGO'" />`,
})
class HostLongoComponent {}

function criarBeforeInputEvent(data: string): InputEvent {
  return new InputEvent('beforeinput', { data, bubbles: true, cancelable: true });
}

function criarPasteEvent(texto: string): ClipboardEvent {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: { getData: () => texto } });
  return event as ClipboardEvent;
}

describe('TextLimitDirective', () => {
  let inputEl: HTMLInputElement;

  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [HostCurtoComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(HostCurtoComponent);
    fixture.detectChanges();
    inputEl = fixture.debugElement.query(By.css('input')).nativeElement as HTMLInputElement;
  });

  it('define maxlength com base no enum TEXTO_CURTO', () => {
    expect(inputEl.getAttribute('maxlength')).toBe('30');
  });

  it('define maxlength com base no enum TEXTO_LONGO', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [HostLongoComponent],
    }).compileComponents();
    const fixture = TestBed.createComponent(HostLongoComponent);
    fixture.detectChanges();
    const input = fixture.debugElement.query(By.css('input')).nativeElement as HTMLInputElement;
    expect(input.getAttribute('maxlength')).toBe('500');
  });

  it('aceita caracteres comuns dentro do limite', () => {
    inputEl.value = 'João da Silva';
    const evento = criarBeforeInputEvent('!');
    inputEl.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(false);
  });

  it('aceita acentos e pontuacoes dentro do limite', () => {
    inputEl.value = 'abc';
    const evento = criarBeforeInputEvent('ç');
    inputEl.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(false);
  });

  it('bloqueia digitacao que ultrapassaria o limite', () => {
    inputEl.value = 'a'.repeat(LIMITE_CARACTERES_TEXTO[TipoLimiteTexto.TEXTO_CURTO]);
    const evento = criarBeforeInputEvent('x');
    inputEl.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(true);
  });

  it('adiciona classe input-limit-error ao bloquear digitacao', () => {
    inputEl.value = 'a'.repeat(30);
    inputEl.dispatchEvent(criarBeforeInputEvent('x'));
    expect(inputEl.classList.contains('input-limit-error')).toBe(true);
  });

  it('define aria-invalid ao bloquear digitacao', () => {
    inputEl.value = 'a'.repeat(30);
    inputEl.dispatchEvent(criarBeforeInputEvent('x'));
    expect(inputEl.getAttribute('aria-invalid')).toBe('true');
  });

  it('trunca colagem que ultrapassaria o limite', () => {
    inputEl.value = 'a'.repeat(25);
    inputEl.selectionStart = 25;
    inputEl.selectionEnd = 25;
    inputEl.dispatchEvent(criarPasteEvent('12345678901'));
    expect(inputEl.value.length).toBeLessThanOrEqual(30);
  });

  it('adiciona classe input-limit-error ao truncar colagem', () => {
    inputEl.value = 'a'.repeat(28);
    inputEl.selectionStart = 28;
    inputEl.selectionEnd = 28;
    inputEl.dispatchEvent(criarPasteEvent('xyz_excess'));
    expect(inputEl.classList.contains('input-limit-error')).toBe(true);
  });

  it('aceita colagem que nao ultrapassa o limite', () => {
    inputEl.value = '';
    inputEl.selectionStart = 0;
    inputEl.selectionEnd = 0;
    inputEl.dispatchEvent(criarPasteEvent('abc'));
    expect(inputEl.value).toBe('abc');
    expect(inputEl.classList.contains('input-limit-error')).toBe(false);
  });

  it('permite delecao em valor legado acima do limite', () => {
    inputEl.value = 'a'.repeat(35);
    const evento = new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true });
    inputEl.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(false);
  });
});
