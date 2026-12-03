import {
  Atribuicao,
  Bem,
  Espolio,
  ItemTestamento,
} from '../entities/espolio.types';

export function calcularValorItemTestamento(
  item: ItemTestamento,
  bens: Bem[]
): number {
  if (!item.bemId) return item.valor;
  const bem = bens.find((b) => b.id === item.bemId);
  if (!bem) return item.valor;
  if (item.modo === 'percentual' && item.percentualBem != null) {
    return bem.valor * (item.percentualBem / 100);
  }
  return item.valor;
}

export function calcularPercentualItemTestamento(
  item: ItemTestamento,
  bens: Bem[]
): number {
  if (!item.bemId) return 0;
  const bem = bens.find((b) => b.id === item.bemId);
  if (!bem || bem.valor === 0) return 0;
  if (item.modo === 'percentual' && item.percentualBem != null) {
    return item.percentualBem;
  }
  return (item.valor / bem.valor) * 100;
}

export function listarAtribuicoesTestamentarias(espolio: Espolio): Atribuicao[] {
  const herdeirosVivos = new Set(
    espolio.herdeiros.filter((h) => !h.falecido).map((h) => h.id)
  );
  const bemIds = new Set(espolio.bens.map((b) => b.id));

  return espolio.itensTestamento
    .filter(
      (item) =>
        item.id &&
        item.bemId &&
        bemIds.has(item.bemId) &&
        herdeirosVivos.has(item.herdeiroId)
    )
    .map((item) => {
      const percentual = calcularPercentualItemTestamento(item, espolio.bens);
      return {
        bemId: item.bemId!,
        herdeiroId: item.herdeiroId,
        percentual,
        naturezaConjuge: 'HERANCA',
        origem: 'TESTAMENTO',
        itemTestamentoId: item.id,
      } as Atribuicao;
    });
}

export function getPercentualOcupadoPorBem(
  atribuicoes: Atribuicao[],
  bemId: string,
  ignorarItemTestamentoId?: string
): number {
  return atribuicoes
    .filter(
      (a) =>
        a.bemId === bemId &&
        (ignorarItemTestamentoId == null ||
          a.itemTestamentoId !== ignorarItemTestamentoId)
    )
    .reduce((acc, a) => acc + a.percentual, 0);
}

export function getSaldoDisponivelBem(
  atribuicoes: Atribuicao[],
  bemId: string,
  ignorarItemTestamentoId?: string
): number {
  const ocupado = getPercentualOcupadoPorBem(
    atribuicoes,
    bemId,
    ignorarItemTestamentoId
  );
  return Math.max(0, 100 - ocupado);
}

export function consolidarItensTestamentoPorBemPessoa(
  itens: ItemTestamento[]
): ItemTestamento[] {
  const ultimaPosicaoPorChave = new Map<string, number>();
  itens.forEach((item, idx) => {
    if (item.bemId) {
      ultimaPosicaoPorChave.set(`${item.bemId}::${item.herdeiroId}`, idx);
    }
  });
  const ultimasPosicoes = new Set(ultimaPosicaoPorChave.values());
  return itens.filter(
    (item, idx) => !item.bemId || ultimasPosicoes.has(idx)
  );
}
