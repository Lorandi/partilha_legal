// @vitest-environment jsdom
import '@angular/compiler';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ElementRef } from '@angular/core';
import { BrlCurrencyInputDirective } from './brl-currency-input.directive';

function createDirective(input?: HTMLInputElement): { directive: BrlCurrencyInputDirective; input: HTMLInputElement } {
  const el = input ?? document.createElement('input');
  const directive = new BrlCurrencyInputDirective(new ElementRef<HTMLInputElement>(el));
  return { directive, input: el };
}

function mockKeyboardEvent(key: string, opts: Partial<{ ctrlKey: boolean; metaKey: boolean }> = {}): KeyboardEvent {
  return new KeyboardEvent('keydown', {
    key,
    ctrlKey: !!opts.ctrlKey,
    metaKey: !!opts.metaKey,
    cancelable: true,
  });
}

function mockPasteEvent(text: string): ClipboardEvent {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
  return event as ClipboardEvent;
}

function createInputEvent(target: HTMLInputElement): Event {
  const event = new Event('input', { bubbles: true });
  Object.defineProperty(event, 'target', { value: target });
  return event;
}

function nthDigitPos(text: string, n: number): number {
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    if (/\d/.test(text[i])) {
      count++;
      if (count === n) return i;
    }
  }
  return text.length;
}

function simulateType(directive: BrlCurrencyInputDirective, input: HTMLInputElement, digit: string, previousValue: string, newValue: string, cursorBefore: number, cursorAfter: number): void {
  input.value = previousValue;
  input.setSelectionRange(cursorBefore, cursorBefore);
  directive.handleKeydown(mockKeyboardEvent(digit));
  input.value = newValue;
  input.setSelectionRange(cursorAfter, cursorAfter);
  directive.handleInput(createInputEvent(input));
}

describe('BrlCurrencyInputDirective', () => {
  let input: HTMLInputElement;
  let directive: BrlCurrencyInputDirective;
  let emittedValues: (number | null)[];
  let touched: boolean;

  beforeEach(() => {
    const ctx = createDirective();
    input = ctx.input;
    directive = ctx.directive;
    emittedValues = [];
    touched = false;
    directive.registerOnChange(v => emittedValues.push(v));
    directive.registerOnTouched(() => { touched = true; });
    directive.ngOnInit();
  });

  describe('preenchimento da direita para a esquerda', () => {
    it('digita "1" → R$ 0,01 e emite 0.01', () => {
      input.value = '';
      input.setSelectionRange(0, 0);
      directive.handleKeydown(mockKeyboardEvent('1'));
      input.value = '1';
      input.setSelectionRange(1, 1);
      directive.handleInput(createInputEvent(input));

      expect(input.value).toContain('0,01');
      expect(emittedValues.at(-1)).toBe(0.01);
    });

    it('digita "12" → R$ 0,12 e emite 0.12', () => {
      input.value = '';
      input.setSelectionRange(0, 0);
      directive.handleKeydown(mockKeyboardEvent('1'));
      input.value = '1';
      input.setSelectionRange(1, 1);
      directive.handleInput(createInputEvent(input));

      const prev = input.value;
      input.setSelectionRange(prev.length, prev.length);
      directive.handleKeydown(mockKeyboardEvent('2'));
      input.value = prev + '2';
      input.setSelectionRange(input.value.length, input.value.length);
      directive.handleInput(createInputEvent(input));

      expect(input.value).toContain('0,12');
      expect(emittedValues.at(-1)).toBe(0.12);
    });

    it('apagar ate vazio → value vazio, emite null', () => {
      input.value = '123';
      input.setSelectionRange(3, 3);
      directive.handleKeydown(mockKeyboardEvent('3'));
      input.value = '123';
      input.setSelectionRange(3, 3);
      directive.handleInput(createInputEvent(input));

      input.value = '';
      input.setSelectionRange(0, 0);
      directive.handleInput(createInputEvent(input));

      expect(input.value).toBe('');
      expect(emittedValues.at(-1)).toBeNull();
    });
  });

  describe('bloqueio de teclas', () => {
    it('bloqueia virgula', () => {
      const e = mockKeyboardEvent(',');
      directive.handleKeydown(e);
      expect(e.defaultPrevented).toBe(true);
    });

    it('bloqueia ponto', () => {
      const e = mockKeyboardEvent('.');
      directive.handleKeydown(e);
      expect(e.defaultPrevented).toBe(true);
    });

    it('bloqueia menos', () => {
      const e = mockKeyboardEvent('-');
      directive.handleKeydown(e);
      expect(e.defaultPrevented).toBe(true);
    });

    it('bloqueia "e" cientifico', () => {
      const e = mockKeyboardEvent('e');
      directive.handleKeydown(e);
      expect(e.defaultPrevented).toBe(true);
    });

    it('permite digito', () => {
      const e = mockKeyboardEvent('5');
      directive.handleKeydown(e);
      expect(e.defaultPrevented).toBe(false);
    });

    it('permite Backspace', () => {
      const e = mockKeyboardEvent('Backspace');
      directive.handleKeydown(e);
      expect(e.defaultPrevented).toBe(false);
    });

    it('permite Delete', () => {
      const e = mockKeyboardEvent('Delete');
      directive.handleKeydown(e);
      expect(e.defaultPrevented).toBe(false);
    });

    it('permite Tab', () => {
      const e = mockKeyboardEvent('Tab');
      directive.handleKeydown(e);
      expect(e.defaultPrevented).toBe(false);
    });

    it('permite setas', () => {
      const left = mockKeyboardEvent('ArrowLeft');
      const right = mockKeyboardEvent('ArrowRight');
      directive.handleKeydown(left);
      directive.handleKeydown(right);
      expect(left.defaultPrevented).toBe(false);
      expect(right.defaultPrevented).toBe(false);
    });

    it('permite Ctrl+C (copia)', () => {
      const e = mockKeyboardEvent('c', { ctrlKey: true });
      directive.handleKeydown(e);
      expect(e.defaultPrevented).toBe(false);
    });
  });

  describe('colagem', () => {
    it('interpreta colagem de "1234" como R$ 12,34', () => {
      directive.handlePaste(mockPasteEvent('1234'));
      expect(input.value).toContain('12,34');
      expect(emittedValues.at(-1)).toBe(12.34);
      expect(input.selectionStart).toBe(input.value.length);
    });

    it('interpreta colagem de "0" como R$ 0,00', () => {
      directive.handlePaste(mockPasteEvent('0'));
      expect(input.value).toContain('0,00');
      expect(emittedValues.at(-1)).toBe(0);
    });

    it('interpreta colagem de texto com R$ como centavos', () => {
      directive.handlePaste(mockPasteEvent('R$ 1.234,56'));
      expect(input.value).toContain('1.234,56');
      expect(emittedValues.at(-1)).toBe(1234.56);
    });
  });

  describe('writeValue', () => {
    it('formata valor numerico', () => {
      directive.writeValue(12.34);
      expect(input.value).toContain('12,34');
    });

    it('formata valor null como vazio', () => {
      directive.writeValue(null);
      expect(input.value).toBe('');
    });

    it('formata valor zero', () => {
      directive.writeValue(0);
      expect(input.value).toContain('0,00');
    });
  });

  describe('atributos do elemento', () => {
    it('define type como text', () => {
      expect(input.getAttribute('type')).toBe('text');
    });

    it('define inputmode como numeric', () => {
      expect(input.getAttribute('inputmode')).toBe('numeric');
    });

    it('define autocomplete como off', () => {
      expect(input.getAttribute('autocomplete')).toBe('off');
    });

    it('define text-align como right', () => {
      expect(input.style.textAlign).toBe('right');
    });

    it('define placeholder padrao R$ 0,00', () => {
      expect(input.getAttribute('placeholder')).toBe('R$ 0,00');
    });

    it('preserva placeholder existente', () => {
      const customInput = document.createElement('input');
      customInput.setAttribute('placeholder', 'Digite o valor');
      const ctx = createDirective(customInput);
      ctx.directive.ngOnInit();
      expect(customInput.getAttribute('placeholder')).toBe('Digite o valor');
    });
  });

  describe('disabled state', () => {
    it('desabilita o input', () => {
      directive.setDisabledState(true);
      expect(input.disabled).toBe(true);
    });

    it('habilita o input', () => {
      directive.setDisabledState(true);
      directive.setDisabledState(false);
      expect(input.disabled).toBe(false);
    });
  });

  describe('blur', () => {
    it('marca como touched', () => {
      directive.handleBlur();
      expect(touched).toBe(true);
    });
  });

  describe('teto monetario (999.999.999,99)', () => {
    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('define atributo min como 0.01', () => {
      expect(input.getAttribute('min')).toBe('0.01');
    });

    it('define atributo max como 999999999.99', () => {
      expect(input.getAttribute('max')).toBe('999999999.99');
    });

    it('aceita digitacao ate 999.999.999,99', () => {
      input.value = '9999999999';
      input.setSelectionRange(10, 10);
      directive.handleKeydown(mockKeyboardEvent('9'));
      input.value = '99999999999';
      input.setSelectionRange(11, 11);
      directive.handleInput(createInputEvent(input));
      expect(emittedValues.at(-1)).toBe(999_999_999.99);
    });

    it('rejeita digitacao que ultrapassaria o teto e preserva valor anterior', () => {
      directive.writeValue(999_999_999.99);
      const valorAntes = input.value;
      input.setSelectionRange(input.value.length, input.value.length);
      directive.handleKeydown(mockKeyboardEvent('1'));
      input.value = valorAntes + '1';
      directive.handleInput(createInputEvent(input));
      expect(emittedValues.length).toBe(0);
      expect(input.value).toBe(valorAntes);
    });

    it('adiciona currency-limit-error ao rejeitar digitacao acima do teto', () => {
      directive.writeValue(999_999_999.99);
      const valorAntes = input.value;
      input.value = valorAntes + '1';
      directive.handleInput(createInputEvent(input));
      expect(input.classList.contains('currency-limit-error')).toBe(true);
    });

    it('rejeita paste acima do teto', () => {
      directive.handlePaste(mockPasteEvent('100000000000'));
      expect(emittedValues.length).toBe(0);
      expect(input.value).toBe('');
    });

    it('rejeita paste negativo sem converter para positivo', () => {
      directive.handlePaste(mockPasteEvent('-1234'));
      expect(emittedValues.length).toBe(0);
    });

    it('rejeita paste de "R$ -123,00" sem converter para positivo', () => {
      directive.handlePaste(mockPasteEvent('R$ -123,00'));
      expect(emittedValues.length).toBe(0);
      expect(input.value).toBe('');
    });

    it('rejeita paste com sinal menos unicode "−123,00"', () => {
      directive.handlePaste(mockPasteEvent('−123,00'));
      expect(emittedValues.length).toBe(0);
      expect(input.value).toBe('');
    });

    it('aceita paste no teto exato (999999999.99)', () => {
      directive.handlePaste(mockPasteEvent('99999999999'));
      expect(emittedValues.at(-1)).toBe(999_999_999.99);
    });

    it('zero emitido como programatico via writeValue', () => {
      directive.writeValue(0);
      expect(input.value).toContain('0,00');
    });
  });

  describe('foco', () => {
    it('posiciona cursor no final ao focar via teclado com valor preenchido', () => {
      directive.writeValue(123.45);
      directive.handleFocus();
      expect(input.selectionStart).toBe(input.value.length);
    });

    it('nao move cursor ao focar via pointer', () => {
      directive.writeValue(123.45);
      input.setSelectionRange(3, 3);
      directive.onPointerdown();
      directive.handleFocus();
      expect(input.selectionStart).toBe(3);
    });

    it('nao forca cursor ao focar campo vazio', () => {
      directive.writeValue(null);
      directive.handleFocus();
      expect(input.selectionStart).toBe(0);
    });
  });

  describe('cursor ao digitar no final', () => {
    it('cursor permanece no final apos digitar centavo', () => {
      const prev = 'R$ 0,01';
      directive.writeValue(0.01);
      const len = input.value.length;

      input.setSelectionRange(len, len);
      directive.handleKeydown(mockKeyboardEvent('2'));
      input.value = prev + '2';
      input.setSelectionRange(input.value.length, input.value.length);
      directive.handleInput(createInputEvent(input));

      expect(input.value).toContain('0,12');
      expect(input.selectionStart).toBe(input.value.length);
    });

    it('cursor permanece no final quando milhar muda', () => {
      directive.writeValue(99.99);
      const prev = input.value;
      const len = prev.length;

      input.setSelectionRange(len, len);
      directive.handleKeydown(mockKeyboardEvent('9'));
      input.value = prev + '9';
      input.setSelectionRange(input.value.length, input.value.length);
      directive.handleInput(createInputEvent(input));

      expect(emittedValues.at(-1)).toBe(999.99);
      expect(input.selectionStart).toBe(input.value.length);
    });
  });

  describe('cursor ao editar no meio', () => {
    it('digito no meio entra na posicao esperada sem saltar para o fim', () => {
      directive.writeValue(1234.56);
      const formatted = input.value;

      const pos3digit = nthDigitPos(formatted, 3);
      const cursorClick = pos3digit + 1;

      simulateType(directive, input, '0', formatted, formatted.slice(0, cursorClick) + '0' + formatted.slice(cursorClick), cursorClick, cursorClick + 1);

      expect(emittedValues.at(-1)).toBe(12304.56);
      expect(input.value).toContain('12.304,56');
      expect(input.selectionStart).toBeLessThan(input.value.length);
    });

    it('digito no inicio do valor', () => {
      directive.writeValue(123.45);
      const formatted = input.value;

      const pos1digit = nthDigitPos(formatted, 1);

      simulateType(directive, input, '9', formatted, formatted.slice(0, pos1digit) + '9' + formatted.slice(pos1digit), pos1digit, pos1digit + 1);

      expect(emittedValues.at(-1)).toBe(9123.45);
      expect(input.value).toContain('9.123,45');
      expect(input.selectionStart).toBeLessThan(input.value.length);
    });

    it('digito no final quando cursor esta no fim', () => {
      directive.writeValue(123.45);
      const formatted = input.value;
      const len = formatted.length;

      simulateType(directive, input, '6', formatted, formatted + '6', len, len + 1);

      expect(emittedValues.at(-1)).toBe(1234.56);
      expect(input.selectionStart).toBe(input.value.length);
    });
  });

  describe('backspace e delete preservam cursor', () => {
    it('backspace no final mantem cursor no final', () => {
      directive.writeValue(123.45);
      const formatted = input.value;
      const len = formatted.length;

      input.value = formatted;
      input.setSelectionRange(len, len);
      directive.handleKeydown(mockKeyboardEvent('Backspace'));
      input.value = formatted.slice(0, -1);
      input.setSelectionRange(len - 1, len - 1);
      directive.handleInput(createInputEvent(input));

      expect(emittedValues.at(-1)).toBe(12.34);
      expect(input.selectionStart).toBe(input.value.length);
    });

    it('backspace no meio mantem cursor coerente', () => {
      directive.writeValue(1234.56);
      const formatted = input.value;

      const pos4digit = nthDigitPos(formatted, 4);
      const cursorBefore = pos4digit + 1;

      input.value = formatted;
      input.setSelectionRange(cursorBefore, cursorBefore);
      directive.handleKeydown(mockKeyboardEvent('Backspace'));

      input.value = formatted.slice(0, cursorBefore - 1) + formatted.slice(cursorBefore);
      input.setSelectionRange(cursorBefore - 1, cursorBefore - 1);
      directive.handleInput(createInputEvent(input));

      expect(input.selectionStart).toBeLessThan(input.value.length);
      expect(input.selectionStart).toBeGreaterThan(0);
    });

    it('delete no meio mantem cursor coerente', () => {
      directive.writeValue(1234.56);
      const formatted = input.value;

      const pos3digit = nthDigitPos(formatted, 3);
      const cursorPos = pos3digit + 1;

      input.value = formatted;
      input.setSelectionRange(cursorPos, cursorPos);
      directive.handleKeydown(mockKeyboardEvent('Delete'));

      input.value = formatted.slice(0, cursorPos) + formatted.slice(cursorPos + 1);
      input.setSelectionRange(cursorPos, cursorPos);
      directive.handleInput(createInputEvent(input));

      expect(input.selectionStart).toBeLessThan(input.value.length);
      expect(input.selectionStart).toBeGreaterThan(0);
    });
  });
});
