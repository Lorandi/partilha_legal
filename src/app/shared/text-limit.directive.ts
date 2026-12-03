import { Directive, ElementRef, HostListener, inject, Input, OnChanges } from '@angular/core';
import {
  LIMITE_CARACTERES_TEXTO,
  TipoLimiteTexto,
  validarTextoPorLimite,
} from './input-validation';

const ERROR_CLASS = 'input-limit-error';
const ERROR_DURATION_MS = 1500;

@Directive({
  selector: '[appTextLimit]',
  standalone: true,
})
export class TextLimitDirective implements OnChanges {
  @Input('appTextLimit') tipo: TipoLimiteTexto = TipoLimiteTexto.TEXTO_LONGO;

  private el = inject(ElementRef<HTMLInputElement>);
  private errorTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnChanges(): void {
    const limite = LIMITE_CARACTERES_TEXTO[this.tipo];
    this.el.nativeElement.setAttribute('maxlength', String(limite));
  }

  @HostListener('beforeinput', ['$event'])
  onBeforeInput(event: InputEvent): void {
    if (event.inputType.startsWith('delete')) return;
    const input = this.el.nativeElement;
    const limite = LIMITE_CARACTERES_TEXTO[this.tipo];
    const data = event.data ?? '';
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    const resultante = input.value.slice(0, start) + data + input.value.slice(end);
    if (resultante.length > limite) {
      event.preventDefault();
      this.sinalizarErro(input);
      try {
        validarTextoPorLimite(resultante, this.tipo);
      } catch {
        // erro esperado — prevenimos a entrada, sinalização já feita
      }
    }
  }

  @HostListener('paste', ['$event'])
  onPaste(event: ClipboardEvent): void {
    event.preventDefault();
    const input = this.el.nativeElement;
    const limite = LIMITE_CARACTERES_TEXTO[this.tipo];
    const colado = event.clipboardData?.getData('text') ?? '';
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    const resultante = input.value.slice(0, start) + colado + input.value.slice(end);
    if (resultante.length > limite) {
      const truncado = input.value.slice(0, start) + colado.slice(0, limite - (input.value.length - (end - start))) + input.value.slice(end);
      input.value = truncado.slice(0, limite);
      this.sinalizarErro(input);
    } else {
      input.value = resultante;
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  private sinalizarErro(input: HTMLInputElement): void {
    input.classList.add(ERROR_CLASS);
    input.setAttribute('aria-invalid', 'true');
    input.setCustomValidity(`Limite de ${LIMITE_CARACTERES_TEXTO[this.tipo]} caracteres atingido`);

    if (this.errorTimer !== null) {
      clearTimeout(this.errorTimer);
    }
    this.errorTimer = setTimeout(() => {
      input.classList.remove(ERROR_CLASS);
      input.removeAttribute('aria-invalid');
      input.setCustomValidity('');
      this.errorTimer = null;
    }, ERROR_DURATION_MS);
  }
}
