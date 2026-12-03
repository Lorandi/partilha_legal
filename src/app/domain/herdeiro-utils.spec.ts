import { describe, expect, it } from 'vitest';
import { criarEspolio, filho, neto, sobrinho } from '../test-helpers';
import { coletarIdsRemovidosEmCascata, herdeiroEstaVivo } from './herdeiro-utils';

describe('herdeiro-utils', () => {
  describe('herdeiroEstaVivo', () => {
    it('retorna true apenas para herdeiro vivo existente', () => {
      const espolio = criarEspolio({
        herdeiros: [
          filho('Ana', { id: 'h1', falecido: false }),
          filho('Bruno', { id: 'h2', falecido: true })
        ]
      });

      expect(herdeiroEstaVivo(espolio, 'h1')).toBe(true);
      expect(herdeiroEstaVivo(espolio, 'h2')).toBe(false);
      expect(herdeiroEstaVivo(espolio, 'inexistente')).toBe(false);
    });
  });

  describe('coletarIdsRemovidosEmCascata', () => {
    it('remove cadeia por ascendenteId e representaId transitivo', () => {
      const pai = filho('Carlos', { id: 'pai-1', falecido: true });
      const netoFalecido = neto('Joao', { id: 'neto-1', falecido: true, ascendenteId: 'pai-1', representaId: 'pai-1' });
      const outro = {
        id: 'outro-1',
        nome: 'Rodrigo',
        parentesco: 'Outro',
        falecido: false,
        ascendenteId: null,
        representaId: 'neto-1'
      };
      const primoSemLinha = {
        id: 'primo-1',
        nome: 'Lia',
        parentesco: 'Primo(a)',
        falecido: false,
        ascendenteId: null,
        representaId: 'pai-1'
      };

      const ids = coletarIdsRemovidosEmCascata('pai-1', [pai, netoFalecido, outro, primoSemLinha]);

      expect([...ids]).toEqual(expect.arrayContaining(['pai-1', 'neto-1', 'outro-1']));
      expect(ids.has('primo-1')).toBe(false);
    });

    it('remove cadeia colateral legado por representaId', () => {
      const irmao = {
        id: 'irmao-1',
        nome: 'Marcos',
        parentesco: 'Irmão/Irmã',
        falecido: true,
        ascendenteId: null,
        representaId: null,
        natureza: 'BILATERAL' as const
      };
      const sobr = sobrinho('Paulo', { id: 'sob-1', falecido: true, ascendenteId: null, representaId: 'irmao-1' });
      const outro = {
        id: 'out-1',
        nome: 'Maria',
        parentesco: 'Outro',
        falecido: false,
        ascendenteId: null,
        representaId: 'sob-1'
      };

      const ids = coletarIdsRemovidosEmCascata('irmao-1', [irmao, sobr, outro]);

      expect([...ids]).toEqual(expect.arrayContaining(['irmao-1', 'sob-1', 'out-1']));
    });
  });
});
