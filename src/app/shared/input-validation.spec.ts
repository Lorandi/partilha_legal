import '@angular/compiler';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FormControl } from '@angular/forms';
import {
  TipoLimiteTexto,
  LIMITE_CARACTERES_TEXTO,
  VALOR_MONETARIO_MAXIMO,
  validarTextoPorLimite,
  criarValidadorTexto,
  validarValorMonetario,
  criarValidadorValorMonetario,
} from './input-validation';

describe('validarTextoPorLimite', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('aceita texto vazio', () => {
    expect(() => validarTextoPorLimite('', TipoLimiteTexto.TEXTO_CURTO)).not.toThrow();
  });

  it('aceita null como texto vazio', () => {
    expect(() => validarTextoPorLimite(null, TipoLimiteTexto.TEXTO_CURTO)).not.toThrow();
  });

  it('aceita undefined como texto vazio', () => {
    expect(() => validarTextoPorLimite(undefined, TipoLimiteTexto.TEXTO_LONGO)).not.toThrow();
  });

  it('aceita texto exatamente no limite de TEXTO_CURTO (30)', () => {
    const texto = 'a'.repeat(30);
    expect(() => validarTextoPorLimite(texto, TipoLimiteTexto.TEXTO_CURTO)).not.toThrow();
  });

  it('rejeita texto acima do limite de TEXTO_CURTO (31)', () => {
    const texto = 'a'.repeat(31);
    expect(() => validarTextoPorLimite(texto, TipoLimiteTexto.TEXTO_CURTO)).toThrow();
    expect(console.error).toHaveBeenCalledWith(
      '[InputValidation] Limite textual excedido',
      expect.objectContaining({ tipo: TipoLimiteTexto.TEXTO_CURTO, limite: 30, tamanho: 31 })
    );
  });

  it('aceita texto no limite de TEXTO_LONGO (500)', () => {
    const texto = 'b'.repeat(500);
    expect(() => validarTextoPorLimite(texto, TipoLimiteTexto.TEXTO_LONGO)).not.toThrow();
  });

  it('rejeita texto acima do limite de TEXTO_LONGO (501)', () => {
    const texto = 'b'.repeat(501);
    expect(() => validarTextoPorLimite(texto, TipoLimiteTexto.TEXTO_LONGO)).toThrow();
  });

  it('aceita texto no limite de TEXTO_ENORME (3000)', () => {
    const texto = 'c'.repeat(3000);
    expect(() => validarTextoPorLimite(texto, TipoLimiteTexto.TEXTO_ENORME)).not.toThrow();
  });

  it('rejeita texto acima do limite de TEXTO_ENORME (3001)', () => {
    const texto = 'c'.repeat(3001);
    expect(() => validarTextoPorLimite(texto, TipoLimiteTexto.TEXTO_ENORME)).toThrow();
  });

  it('aceita pontuacoes e simbolos comuns dentro do limite', () => {
    const texto = 'João da Silva, Neto — #1 (2024) @test!';
    expect(() => validarTextoPorLimite(texto, TipoLimiteTexto.TEXTO_LONGO)).not.toThrow();
  });

  it('aceita letras acentuadas dentro do limite', () => {
    const texto = 'áéíóúàãõâêôçÁÉÍÓÚ';
    expect(() => validarTextoPorLimite(texto, TipoLimiteTexto.TEXTO_CURTO)).not.toThrow();
  });
});

describe('criarValidadorTexto', () => {
  it('retorna null para texto valido', () => {
    const validador = criarValidadorTexto(TipoLimiteTexto.TEXTO_CURTO);
    const control = new FormControl('nome valido');
    expect(validador(control)).toBeNull();
  });

  it('retorna erro para texto acima do limite', () => {
    const validador = criarValidadorTexto(TipoLimiteTexto.TEXTO_CURTO);
    const control = new FormControl('a'.repeat(31));
    const erro = validador(control);
    expect(erro).toEqual({ limiteTexto: { tipo: TipoLimiteTexto.TEXTO_CURTO, limite: 30 } });
  });

  it('retorna null para valor null no control', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const validador = criarValidadorTexto(TipoLimiteTexto.TEXTO_LONGO);
    const control = new FormControl(null);
    expect(validador(control)).toBeNull();
  });
});

describe('LIMITE_CARACTERES_TEXTO', () => {
  it('TEXTO_CURTO tem limite 30', () => {
    expect(LIMITE_CARACTERES_TEXTO[TipoLimiteTexto.TEXTO_CURTO]).toBe(30);
  });

  it('TEXTO_LONGO tem limite 500', () => {
    expect(LIMITE_CARACTERES_TEXTO[TipoLimiteTexto.TEXTO_LONGO]).toBe(500);
  });

  it('TEXTO_ENORME tem limite 3000', () => {
    expect(LIMITE_CARACTERES_TEXTO[TipoLimiteTexto.TEXTO_ENORME]).toBe(3000);
  });
});

describe('validarValorMonetario', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    errorSpy.mockClear();
  });

  it('aceita valor positivo abaixo do teto', () => {
    expect(() => validarValorMonetario(1000)).not.toThrow();
  });

  it('aceita valor exatamente no teto (999999999.99)', () => {
    expect(() => validarValorMonetario(VALOR_MONETARIO_MAXIMO)).not.toThrow();
  });

  it('aceita valor minimo positivo (0.01)', () => {
    expect(() => validarValorMonetario(0.01)).not.toThrow();
  });

  it('rejeita valor zero', () => {
    expect(() => validarValorMonetario(0)).toThrow();
    expect(console.error).toHaveBeenCalledWith(
      '[InputValidation] Valor monetario invalido',
      expect.objectContaining({ maximo: VALOR_MONETARIO_MAXIMO })
    );
  });

  it('rejeita valor negativo', () => {
    expect(() => validarValorMonetario(-1)).toThrow();
  });

  it('rejeita NaN', () => {
    expect(() => validarValorMonetario(NaN)).toThrow();
  });

  it('rejeita Infinity', () => {
    expect(() => validarValorMonetario(Infinity)).toThrow();
  });

  it('rejeita -Infinity', () => {
    expect(() => validarValorMonetario(-Infinity)).toThrow();
  });

  it('rejeita valor acima do teto', () => {
    expect(() => validarValorMonetario(1_000_000_000)).toThrow();
  });

  it('nao imprime o valor completo no log de erro para valor acima do teto', () => {
    expect(() => validarValorMonetario(1_000_000_001)).toThrow();
    const chamada = errorSpy.mock.calls[0];
    const metadados = chamada[1] as Record<string, unknown>;
    expect(metadados).not.toHaveProperty('texto');
    expect(metadados).toHaveProperty('maximo');
  });
});

describe('criarValidadorValorMonetario', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('retorna null para valor valido', () => {
    const validador = criarValidadorValorMonetario();
    const control = new FormControl(500);
    expect(validador(control)).toBeNull();
  });

  it('retorna null para control vazio (required cuida disso)', () => {
    const validador = criarValidadorValorMonetario();
    expect(validador(new FormControl(null))).toBeNull();
    expect(validador(new FormControl(''))).toBeNull();
    expect(validador(new FormControl(undefined))).toBeNull();
  });

  it('retorna erro para valor zero', () => {
    const validador = criarValidadorValorMonetario();
    const control = new FormControl(0);
    expect(validador(control)).toEqual({ valorMonetario: { maximo: VALOR_MONETARIO_MAXIMO } });
  });

  it('retorna erro para valor acima do teto', () => {
    const validador = criarValidadorValorMonetario();
    const control = new FormControl(1_000_000_000);
    expect(validador(control)).toEqual({ valorMonetario: { maximo: VALOR_MONETARIO_MAXIMO } });
  });

  it('retorna erro para valor negativo', () => {
    const validador = criarValidadorValorMonetario();
    const control = new FormControl(-1);
    expect(validador(control)).toEqual({ valorMonetario: { maximo: VALOR_MONETARIO_MAXIMO } });
  });
});

describe('limites textuais para campos de ITCMD', () => {
  it('vigencia aceita data curta (TEXTO_CURTO)', () => {
    const v = criarValidadorTexto(TipoLimiteTexto.TEXTO_CURTO);
    expect(v(new FormControl('2024/2025'))).toBeNull();
  });

  it('vigencia rejeita texto acima de 30 chars', () => {
    const v = criarValidadorTexto(TipoLimiteTexto.TEXTO_CURTO);
    expect(v(new FormControl('a'.repeat(31)))).not.toBeNull();
  });

  it('fonte aceita URL longa (TEXTO_LONGO)', () => {
    const v = criarValidadorTexto(TipoLimiteTexto.TEXTO_LONGO);
    expect(v(new FormControl('https://www.fazenda.sp.gov.br/lei-itcmd-2024'))).toBeNull();
  });

  it('fonte rejeita texto acima de 500 chars', () => {
    const v = criarValidadorTexto(TipoLimiteTexto.TEXTO_LONGO);
    expect(v(new FormControl('a'.repeat(501)))).not.toBeNull();
  });

  it('observacao aceita texto explicativo (TEXTO_LONGO)', () => {
    const v = criarValidadorTexto(TipoLimiteTexto.TEXTO_LONGO);
    expect(v(new FormControl('Alíquota progressiva por faixa de valor.'))).toBeNull();
  });

  it('observacao rejeita texto acima de 500 chars', () => {
    const v = criarValidadorTexto(TipoLimiteTexto.TEXTO_LONGO);
    expect(v(new FormControl('a'.repeat(501)))).not.toBeNull();
  });
});
