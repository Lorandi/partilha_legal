import { Directive, ElementRef, forwardRef, HostListener, OnInit } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { VALOR_MONETARIO_MAXIMO, validarValorMonetario } from './input-validation';

const CURRENCY_ERROR_CLASS = 'currency-limit-error';
const CURRENCY_ERROR_DURATION_MS = 1500;

@Directive({
  selector: 'input[appBrlCurrencyInput]',
  standalone: true,
  providers: [{
    provide: NG_VALUE_ACCESSOR,
    useExisting: forwardRef(() => BrlCurrencyInputDirective),
    multi: true
  }]
})
export class BrlCurrencyInputDirective implements ControlValueAccessor, OnInit {
  private onChange: (value: number | null) => void = () => {};
  private onTouched: () => void = () => {};
  private focusTriggeredByPointer = false;
  private caretWasAtEndBeforeInput = false;
  private lastValidValue: number | null = null;
  private errorTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private el: ElementRef<HTMLInputElement>) {}

  ngOnInit(): void {
    const input = this.el.nativeElement;
    input.setAttribute('type', 'text');
    input.setAttribute('inputmode', 'numeric');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('min', '0.01');
    input.setAttribute('max', String(VALOR_MONETARIO_MAXIMO));
    input.style.textAlign = 'right';
    if (!input.getAttribute('placeholder')) {
      input.setAttribute('placeholder', 'R$ 0,00');
    }
  }

  writeValue(value: number | null): void {
    this.lastValidValue = value;
    this.el.nativeElement.value = this.format(value);
  }

  registerOnChange(fn: (value: number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.el.nativeElement.disabled = isDisabled;
  }

  @HostListener('pointerdown')
  onPointerdown(): void {
    this.focusTriggeredByPointer = true;
  }

  @HostListener('focus')
  handleFocus(): void {
    if (this.shouldMoveCaretToEndOnFocus()) {
      this.moveCaretToEnd(this.el.nativeElement);
    }
    this.focusTriggeredByPointer = false;
  }

  @HostListener('keydown', ['$event'])
  handleKeydown(event: KeyboardEvent): void {
    const input = this.el.nativeElement;
    if (/^\d$/.test(event.key) || event.key === 'Backspace' || event.key === 'Delete') {
      this.caretWasAtEndBeforeInput = (input.selectionStart ?? 0) >= input.value.length;
      return;
    }
    const allowed = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab', 'Home', 'End'];
    if (allowed.includes(event.key)) return;
    if (event.ctrlKey || event.metaKey) return;
    if (event.key.length === 1) {
      event.preventDefault();
    }
  }

  @HostListener('input', ['$event'])
  handleInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const cursorPos = input.selectionStart ?? 0;
    const raw = input.value;

    if (/[-−]/.test(raw)) {
      input.value = this.format(this.lastValidValue);
      this.sinalizarErro(input);
      return;
    }

    const value = this.parseCents(raw);

    if (value !== null && value > VALOR_MONETARIO_MAXIMO) {
      input.value = this.format(this.lastValidValue);
      this.sinalizarErro(input);
      return;
    }

    const formatted = this.format(value);
    input.value = formatted;
    this.restoreCaretAfterFormatting(input, raw, formatted, cursorPos);
    this.lastValidValue = value;

    if (value !== null) {
      try {
        validarValorMonetario(value);
      } catch {
        // zero ou negativo: emite o valor para o form lidar via validators
      }
    }
    this.onChange(value);
  }

  @HostListener('paste', ['$event'])
  handlePaste(event: ClipboardEvent): void {
    event.preventDefault();
    const texto = event.clipboardData?.getData('text') ?? '';

    if (/[-−]/.test(texto)) {
      this.sinalizarErro(this.el.nativeElement);
      return;
    }

    const value = this.parseCents(texto);

    if (value !== null && value > VALOR_MONETARIO_MAXIMO) {
      this.sinalizarErro(this.el.nativeElement);
      return;
    }

    const formatted = this.format(value);
    this.el.nativeElement.value = formatted;
    this.el.nativeElement.setSelectionRange(formatted.length, formatted.length);
    this.lastValidValue = value;
    this.onChange(value);
  }

  @HostListener('blur')
  handleBlur(): void {
    this.onTouched();
  }

  private parseCents(raw: string): number | null {
    const digits = raw.replace(/\D/g, '');
    if (!digits) return null;
    return Number(digits) / 100;
  }

  private shouldMoveCaretToEndOnFocus(): boolean {
    return !this.focusTriggeredByPointer && this.el.nativeElement.value.length > 0;
  }

  private restoreCaretAfterFormatting(
    input: HTMLInputElement,
    raw: string,
    formatted: string,
    cursorPos: number
  ): void {
    if (this.caretWasAtEndBeforeInput) {
      this.moveCaretToEnd(input);
      return;
    }

    const digitsBefore = this.countDigitsBefore(raw, cursorPos);
    const newCursor = this.findPositionByDigitCount(formatted, digitsBefore);
    input.setSelectionRange(newCursor, newCursor);
  }

  private moveCaretToEnd(input: HTMLInputElement): void {
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }

  private format(value: number | null): string {
    if (value === null || value === undefined || Number.isNaN(value)) return '';
    return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  private countDigitsBefore(text: string, position: number): number {
    let count = 0;
    for (let i = 0; i < position && i < text.length; i++) {
      if (/\d/.test(text[i])) count++;
    }
    return count;
  }

  private findPositionByDigitCount(formatted: string, targetCount: number): number {
    if (targetCount === 0) return 0;
    let count = 0;
    for (let i = 0; i < formatted.length; i++) {
      if (/\d/.test(formatted[i])) {
        count++;
        if (count === targetCount) return i + 1;
      }
    }
    return formatted.length;
  }

  private sinalizarErro(input: HTMLInputElement): void {
    input.classList.add(CURRENCY_ERROR_CLASS);
    input.setAttribute('aria-invalid', 'true');

    if (this.errorTimer !== null) {
      clearTimeout(this.errorTimer);
    }
    this.errorTimer = setTimeout(() => {
      input.classList.remove(CURRENCY_ERROR_CLASS);
      input.removeAttribute('aria-invalid');
      this.errorTimer = null;
    }, CURRENCY_ERROR_DURATION_MS);
  }
}
