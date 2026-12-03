import { obterRepresentadoDiretoId } from './calculo/representacao-utils';
import type { Espolio, Herdeiro } from './entities/espolio.types';

export function herdeiroEstaVivo(espolio: Pick<Espolio, 'herdeiros'>, herdeiroId: string): boolean {
  const herdeiro = espolio.herdeiros.find(h => h.id === herdeiroId);
  return !!herdeiro && !(herdeiro.falecido ?? false);
}

export function coletarIdsRemovidosEmCascata(herdeiroId: string, herdeiros: Herdeiro[]): Set<string> {
  const idsToRemove = new Set<string>([herdeiroId]);
  let changed = true;

  while (changed) {
    changed = false;

    for (const herdeiro of herdeiros) {
      const referenciaDireta = herdeiro.ascendenteId ?? obterRepresentadoDiretoId(herdeiro, herdeiros);
      if (!idsToRemove.has(herdeiro.id) && referenciaDireta != null && idsToRemove.has(referenciaDireta)) {
        idsToRemove.add(herdeiro.id);
        changed = true;
      }
    }
  }

  return idsToRemove;
}
