import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
export { TipoLimiteTexto, LIMITE_CARACTERES_TEXTO } from './text-limits';
import { TipoLimiteTexto, LIMITE_CARACTERES_TEXTO } from './text-limits';

export const VALOR_MONETARIO_MAXIMO = 999_999_999.99;

export function validarTextoPorLimite(texto: unknown, tipo: TipoLimiteTexto): void {
  const valor = texto == null ? '' : String(texto);
  const limite = LIMITE_CARACTERES_TEXTO[tipo];
  if (valor.length > limite) {
    console.error('[InputValidation] Limite textual excedido', {
      tipo,
      limite,
      tamanho: valor.length,
    });
    throw new Error(`[InputValidation] Texto excede o limite de ${limite} caracteres para ${tipo}`);
  }
}

export function criarValidadorTexto(tipo: TipoLimiteTexto): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    try {
      validarTextoPorLimite(control.value, tipo);
      return null;
    } catch {
      const limite = LIMITE_CARACTERES_TEXTO[tipo];
      return { limiteTexto: { tipo, limite } };
    }
  };
}

export function validarValorMonetario(valor: unknown): void {
  const num = typeof valor === 'number' ? valor : Number(valor);
  if (!Number.isFinite(num) || num <= 0 || num > VALOR_MONETARIO_MAXIMO) {
    console.error('[InputValidation] Valor monetario invalido', {
      maximo: VALOR_MONETARIO_MAXIMO,
      recebido: typeof valor === 'number' ? valor : String(valor),
    });
    throw new Error(`[InputValidation] Valor monetario deve ser positivo e ate ${VALOR_MONETARIO_MAXIMO}`);
  }
}

export function criarValidadorNaoVazio(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const valor = typeof control.value === 'string' ? control.value : '';
    return valor.trim().length === 0 ? { textoVazio: true } : null;
  };
}

export function criarValidadorValorMonetario(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (control.value === null || control.value === undefined || control.value === '') {
      return null;
    }
    try {
      validarValorMonetario(control.value);
      return null;
    } catch {
      return { valorMonetario: { maximo: VALOR_MONETARIO_MAXIMO } };
    }
  };
}

export function criarValidadorNumeroNaoNegativo(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (control.value === null || control.value === undefined || control.value === '') {
      return { numeroNaoNegativo: true };
    }
    const numero = typeof control.value === 'number' ? control.value : Number(control.value);
    return Number.isFinite(numero) && numero >= 0 ? null : { numeroNaoNegativo: true };
  };
}

export function criarValidadorNumeroNaoNegativoOpcional(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (control.value === null || control.value === undefined || control.value === '') return null;
    const numero = typeof control.value === 'number' ? control.value : Number(control.value);
    return Number.isFinite(numero) && numero >= 0 ? null : { numeroNaoNegativo: true };
  };
}

export function criarValidadorLimiteFaixaItcmd(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (control.value === null || control.value === undefined || control.value === '') return null;
    const numero = typeof control.value === 'number' ? control.value : Number(control.value);
    return Number.isFinite(numero) && numero > 0 ? null : { limiteFaixaInvalido: true };
  };
}
