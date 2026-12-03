import { describe, expect, it } from 'vitest';
import { filho, neto, sobrinho } from '../../test-helpers';
import { obterRepresentadoDiretoId, obterRepresentantesAtivos, obterRepresentantesAtivosComFator } from './representacao-utils';

function outro(nome: string, overrides: Record<string, unknown> = {}) {
  return { id: `outro-${nome}`, nome, parentesco: 'Outro', falecido: false, ascendenteId: null, representaId: null, ...overrides };
}

describe('representacao-utils', () => {
  it('resolve neto pelo ascendente pre-morto mesmo sem representaId persistido', () => {
    const mariana = filho('Mariana', { id: 'mariana', falecido: true });
    const jose = neto('Jose', { id: 'jose', ascendenteId: mariana.id, representaId: null });

    expect(obterRepresentadoDiretoId(jose, [mariana, jose])).toBe('mariana');
  });

  it('resolve sobrinho pelo irmao pre-morto mesmo sem representaId persistido', () => {
    const irmao = { id: 'irmao-1', nome: 'Carlos', parentesco: 'Irmão/Irmã', falecido: true, ascendenteId: null, representaId: null };
    const paulo = sobrinho('Paulo', { id: 'paulo', ascendenteId: irmao.id, representaId: null });

    expect(obterRepresentadoDiretoId(paulo, [irmao, paulo])).toBe('irmao-1');
  });

  it('mantem fallback legado por representaId para neto sem ascendenteId', () => {
    const mariana = filho('Mariana', { id: 'mariana', falecido: true });
    const jose = neto('Jose', { id: 'jose', ascendenteId: null, representaId: mariana.id });

    expect(obterRepresentadoDiretoId(jose, [mariana, jose])).toBe('mariana');
  });

  it('ignora fallback legado de neto quando o filho referenciado esta vivo', () => {
    const mariana = filho('Mariana', { id: 'mariana', falecido: false });
    const jose = neto('Jose', { id: 'jose', ascendenteId: null, representaId: mariana.id });

    expect(obterRepresentadoDiretoId(jose, [mariana, jose])).toBeNull();
  });

  it('retorna representantes ativos em cadeia a partir de ascendenteId + Outro', () => {
    const mariana = filho('Mariana', { id: 'mariana', falecido: true });
    const jose = neto('Jose', { id: 'jose', falecido: true, ascendenteId: mariana.id, representaId: null });
    const rodrigo = outro('Rodrigo', { id: 'rodrigo', representaId: jose.id });

    expect(obterRepresentantesAtivos(mariana.id, [mariana, jose, rodrigo]).map(h => h.id)).toEqual(['rodrigo']);
  });

  it('nao permite Outro representar neto pre-morto quando o filho do neto esta vivo', () => {
    const mariana = filho('Mariana', { id: 'mariana', falecido: false });
    const jose = neto('Jose', { id: 'jose', falecido: true, ascendenteId: mariana.id, representaId: null });
    const rodrigo = outro('Rodrigo', { id: 'rodrigo', representaId: jose.id });

    expect(obterRepresentadoDiretoId(rodrigo, [mariana, jose, rodrigo])).toBeNull();
    expect(obterRepresentantesAtivos(mariana.id, [mariana, jose, rodrigo])).toEqual([]);
  });

  it('divide os fatores por ramo na cadeia de representacao', () => {
    const mariana = filho('Mariana', { id: 'mariana', falecido: true });
    const jose = neto('Jose', { id: 'jose', falecido: true, ascendenteId: mariana.id, representaId: null });
    const clara = neto('Clara', { id: 'clara', ascendenteId: mariana.id, representaId: null });
    const rodrigo = outro('Rodrigo', { id: 'rodrigo', representaId: jose.id });

    expect(obterRepresentantesAtivosComFator(mariana.id, [mariana, jose, clara, rodrigo])).toEqual([
      { herdeiro: rodrigo, fator: 0.5 },
      { herdeiro: clara, fator: 0.5 }
    ]);
  });
});
