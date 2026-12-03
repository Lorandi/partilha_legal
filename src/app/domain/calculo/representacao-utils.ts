import type { Herdeiro } from '../entities/espolio.types';

function obterAscendente(herdeiro: Herdeiro, herdeiros: Herdeiro[]): Herdeiro | undefined {
  return herdeiro.ascendenteId
    ? herdeiros.find(h => h.id === herdeiro.ascendenteId)
    : undefined;
}

function obterRepresentadoLegado(herdeiro: Herdeiro, herdeiros: Herdeiro[]): Herdeiro | undefined {
  return herdeiro.representaId
    ? herdeiros.find(h => h.id === herdeiro.representaId)
    : undefined;
}

export function obterRepresentadoDiretoId(
  herdeiro: Herdeiro,
  herdeiros: Herdeiro[]
): string | null {
  if (herdeiro.parentesco === 'Neto(a)') {
    const ascendente = obterAscendente(herdeiro, herdeiros);
    if (ascendente?.parentesco === 'Filho(a)' && (ascendente.falecido ?? false)) {
      return ascendente.id;
    }

    const legado = obterRepresentadoLegado(herdeiro, herdeiros);
    if (legado?.parentesco === 'Filho(a)' && (legado.falecido ?? false)) {
      return legado.id;
    }

    return null;
  }

  if (herdeiro.parentesco === 'Sobrinho(a)') {
    const ascendente = obterAscendente(herdeiro, herdeiros);
    if (ascendente?.parentesco === 'Irmão/Irmã' && (ascendente.falecido ?? false)) {
      return ascendente.id;
    }

    const legado = obterRepresentadoLegado(herdeiro, herdeiros);
    if (legado?.parentesco === 'Irmão/Irmã' && (legado.falecido ?? false)) {
      return legado.id;
    }

    return null;
  }

  if (herdeiro.parentesco === 'Outro') {
    const legado = obterRepresentadoLegado(herdeiro, herdeiros);
    const legadoTemRepresentacaoValida =
      legado != null &&
      (legado.parentesco === 'Neto(a)' || legado.parentesco === 'Sobrinho(a)') &&
      obterRepresentadoDiretoId(legado, herdeiros) != null;

    if (legadoTemRepresentacaoValida) {
      return legado.id;
    }
  }

  return null;
}

function isRepresentanteDiretoDe(
  herdeiro: Herdeiro,
  representadoId: string,
  herdeiros: Herdeiro[]
): boolean {
  return obterRepresentadoDiretoId(herdeiro, herdeiros) === representadoId;
}

export function obterRepresentantesAtivos(
  representadoId: string,
  herdeiros: Herdeiro[],
  visitados = new Set<string>()
): Herdeiro[] {
  if (visitados.has(representadoId)) return [];

  const proximosVisitados = new Set(visitados);
  proximosVisitados.add(representadoId);

  const representantesDiretos = herdeiros.filter(
    h => isRepresentanteDiretoDe(h, representadoId, herdeiros)
  );

  const ativos = representantesDiretos.flatMap(rep =>
    (rep.falecido ?? false)
      ? obterRepresentantesAtivos(rep.id, herdeiros, proximosVisitados)
      : [rep]
  );

  return Array.from(new Map(ativos.map(h => [h.id, h])).values());
}

export function obterRepresentantesAtivosComFator(
  representadoId: string,
  herdeiros: Herdeiro[],
  visitados = new Set<string>()
): Array<{ herdeiro: Herdeiro; fator: number }> {
  if (visitados.has(representadoId)) return [];

  const proximosVisitados = new Set(visitados);
  proximosVisitados.add(representadoId);

  const representantesDiretos = herdeiros.filter(
    h => isRepresentanteDiretoDe(h, representadoId, herdeiros)
  );

  const ramos = representantesDiretos
    .map(rep =>
      (rep.falecido ?? false)
        ? obterRepresentantesAtivosComFator(rep.id, herdeiros, proximosVisitados)
        : [{ herdeiro: rep, fator: 1 }]
    )
    .filter(ramo => ramo.length > 0);

  if (ramos.length === 0) return [];

  const fatorPorRamo = 1 / ramos.length;
  return ramos.flatMap(ramo =>
    ramo.map(item => ({ herdeiro: item.herdeiro, fator: item.fator * fatorPorRamo }))
  );
}
