import { Injectable } from '@angular/core';
import type { Atribuicao, NaturezaConjuge, OrigemAtribuicao } from '../../domain/entities/espolio.types';
import { normalizarNatureza } from '../../domain/divisao/conjuge-divisao';

@Injectable({ providedIn: 'root' })
export class DivisaoService {
  private atribuicoes: Atribuicao[] = [];

  carregar(atribuicoes: Atribuicao[]): void {
    this.atribuicoes = [...atribuicoes];
  }

  getAtribuicoes(): Atribuicao[] {
    return [...this.atribuicoes];
  }

  atribuir(bemId: string, herdeiroId: string, percentual: number, naturezaConjuge?: NaturezaConjuge): void {
    const nat = normalizarNatureza(naturezaConjuge);
    // Mescla apenas com atribuições MANUAIS da mesma chave
    const existente = this.atribuicoes.find(
      a => a.bemId === bemId && a.herdeiroId === herdeiroId
        && normalizarNatureza(a.naturezaConjuge) === nat
        && (a.origem ?? 'MANUAL') === 'MANUAL'
    );
    const novoPercentual = parseFloat(((existente?.percentual ?? 0) + percentual).toFixed(10));
    this.atribuicoes = this.atribuicoes.filter(
      a => !(a.bemId === bemId && a.herdeiroId === herdeiroId
        && normalizarNatureza(a.naturezaConjuge) === nat
        && (a.origem ?? 'MANUAL') === 'MANUAL')
    );
    if (novoPercentual > 0) {
      this.atribuicoes.push({ bemId, herdeiroId, percentual: novoPercentual, naturezaConjuge: nat, origem: 'MANUAL' });
    }
  }

  /** Remove apenas atribuições MANUAIS por padrão; ignora TESTAMENTO. */
  removerAtribuicao(bemId: string, herdeiroId: string, naturezaConjuge?: NaturezaConjuge, origemAlvo: OrigemAtribuicao = 'MANUAL'): void {
    if (naturezaConjuge !== undefined) {
      const nat = normalizarNatureza(naturezaConjuge);
      this.atribuicoes = this.atribuicoes.filter(
        a => !(a.bemId === bemId && a.herdeiroId === herdeiroId
          && normalizarNatureza(a.naturezaConjuge) === nat
          && (a.origem ?? 'MANUAL') === origemAlvo)
      );
    } else {
      this.atribuicoes = this.atribuicoes.filter(
        a => !(a.bemId === bemId && a.herdeiroId === herdeiroId && (a.origem ?? 'MANUAL') === origemAlvo)
      );
    }
  }

  /** Substitui todas as atribuições TESTAMENTO pelo novo conjunto derivado do testamento atual. */
  substituirAtribuicoesTestamentarias(atribuicoesTestamento: Atribuicao[]): void {
    this.atribuicoes = [
      ...this.atribuicoes.filter(a => (a.origem ?? 'MANUAL') !== 'TESTAMENTO'),
      ...atribuicoesTestamento,
    ];
  }

  getPercentualTotal(bemId: string): number {
    const raw = this.atribuicoes
      .filter(a => a.bemId === bemId)
      .reduce((acc, a) => acc + a.percentual, 0);
    return parseFloat(raw.toFixed(10));
  }

  getPercentualDisponivel(bemId: string): number {
    const disp = 100 - this.getPercentualTotal(bemId);
    return disp < 1e-9 ? 0 : disp;
  }

  isAtribuido(bemId: string): boolean {
    return this.getPercentualTotal(bemId) >= 100 - 1e-9;
  }

  getAtribuicoesDoHerdeiro(herdeiroId: string, naturezaConjuge?: NaturezaConjuge): Atribuicao[] {
    if (naturezaConjuge !== undefined) {
      const nat = normalizarNatureza(naturezaConjuge);
      return this.atribuicoes.filter(a => a.herdeiroId === herdeiroId && normalizarNatureza(a.naturezaConjuge) === nat);
    }
    return this.atribuicoes.filter(a => a.herdeiroId === herdeiroId);
  }

  temAtribuicoes(): boolean {
    return this.atribuicoes.length > 0;
  }

  /** Remove apenas atribuições MANUAIS; preserva travadas de testamento. */
  resetar(): void {
    this.atribuicoes = this.atribuicoes.filter(a => (a.origem ?? 'MANUAL') === 'TESTAMENTO');
  }

  /** Remove todas as atribuições incluindo as de testamento. */
  resetarTudo(): void {
    this.atribuicoes = [];
  }

  removerAtribuicoesManuaisDoBem(bemId: string): void {
    this.atribuicoes = this.atribuicoes.filter(
      a => !(a.bemId === bemId && (a.origem ?? 'MANUAL') === 'MANUAL')
    );
  }
}
