import { Injectable } from '@angular/core';
import type { ResultadoCalculo } from '../calculo/calculo.service';
import type { Atribuicao, Bem, Espolio } from '../entities/espolio.types';
import { ehConjuge } from './conjuge-divisao';
import { listarAtribuicoesTestamentarias } from '../testamento/testamento-bens';

@Injectable({ providedIn: 'root' })
export class DistribuicaoService {
  private readonly DIVIDAS_ZONA_ID = '__dividas__';
  private readonly PREFER_WHOLE = ['Imóvel', 'Veículo'];
  private readonly PREFER_SPLIT = ['Dinheiro', 'Investimento'];

  sugerirDivisao(espolio: Espolio, resultado: ResultadoCalculo): Atribuicao[] {
    const bens = espolio.bens;

    // Inicia com atribuições travadas de testamento
    const testamentarias = listarAtribuicoesTestamentarias(espolio);
    const atribuicoes: Atribuicao[] = [...testamentarias];

    // disponivel[bemId] = valor monetario ainda nao atribuido
    const disponivel = new Map<string, number>(bens.map(b => [b.id, b.valor]));

    // Reduz disponível pelos percentuais já travados por testamento
    for (const a of testamentarias) {
      const bem = bens.find(b => b.id === a.bemId);
      if (!bem) continue;
      const valorTravado = bem.valor * a.percentual / 100;
      disponivel.set(a.bemId, Math.max(0, (disponivel.get(a.bemId) ?? 0) - valorTravado));
    }

    const atribuir = (bemId: string, herdeiroId: string, percentual: number, naturezaConjuge?: 'MEACAO' | 'HERANCA') => {
      const nat = naturezaConjuge ?? undefined;
      const restantes = atribuicoes.filter(
        a => !(a.bemId === bemId && a.herdeiroId === herdeiroId
          && (a.naturezaConjuge ?? 'HERANCA') === (nat ?? 'HERANCA')
          && (a.origem ?? 'MANUAL') === 'MANUAL')
      );
      if (percentual > 0) {
        restantes.push({ bemId, herdeiroId, percentual, naturezaConjuge: nat, origem: 'MANUAL' });
      }
      atribuicoes.length = 0;
      atribuicoes.push(...restantes);
    };

    // Fase 0: Dívidas
    // Cobre sequencialmente: financeiros primeiro, outros no meio, imoveis/veiculos por ultimo.
    const totalDividas = resultado.totalDividas ?? 0;
    if (totalDividas > 0) {
      const financeiros = bens.filter(b => this.PREFER_SPLIT.includes(b.tipo));
      const outrosBens = bens.filter(
        b => !this.PREFER_SPLIT.includes(b.tipo) && !this.PREFER_WHOLE.includes(b.tipo)
      );
      const imoveisVeiculos = bens.filter(b => this.PREFER_WHOLE.includes(b.tipo));
      let rem = totalDividas;

      for (const bem of [...financeiros, ...outrosBens, ...imoveisVeiculos]) {
        if (rem <= 0.01) break;
        const disp = disponivel.get(bem.id) ?? 0;
        if (disp <= 0.01) continue;
        const dar = Math.min(disp, rem);
        const pct = parseFloat((dar / bem.valor * 100).toFixed(10));
        atribuir(bem.id, this.DIVIDAS_ZONA_ID, pct);
        disponivel.set(bem.id, disp - dar);
        rem -= dar;
      }
    }

    // Fases 1-3: Herdeiros
    const herdeiros = resultado.quotas.map(q => q.herdeiro.id);
    const remaining = new Map<string, number>();

    // Valor testamentário já coberto pelas atribuições travadas
    const valorTestamentoCoberto = new Map<string, number>();
    for (const a of testamentarias) {
      const bem = bens.find(b => b.id === a.bemId);
      if (!bem) continue;
      const val = bem.valor * a.percentual / 100;
      valorTestamentoCoberto.set(a.herdeiroId, (valorTestamentoCoberto.get(a.herdeiroId) ?? 0) + val);
    }

    for (const quota of resultado.quotas) {
      const coberto = valorTestamentoCoberto.get(quota.herdeiro.id) ?? 0;
      const alvo = quota.valor + quota.valorTestamento - quota.valorDevido - coberto;
      remaining.set(quota.herdeiro.id, Math.max(0, alvo));
    }

    // Fase 1: Meacao do conjuge -> bens comuns primeiro; se esgotados (ex.: testamento
    // travou todos os comuns), complementa de bens não-comuns com a mesma tag MEACAO.
    const quotaConjuge = resultado.quotas.find(q => ehConjuge(q.herdeiro.parentesco));
    if (quotaConjuge) {
      const alvoMeacao = quotaConjuge.meacaoBruta ?? quotaConjuge.meacao ?? 0;
      let remMeacao = Math.min(alvoMeacao, remaining.get(quotaConjuge.herdeiro.id) ?? 0);
      const conjugeId = quotaConjuge.herdeiro.id;

      const alocarMeacao = (bem: (typeof bens)[number]) => {
        if (remMeacao <= 0.01) return;
        const disp = disponivel.get(bem.id) ?? 0;
        if (disp <= 0.01) return;
        const dar = Math.min(disp, remMeacao);
        const pct = parseFloat((dar / bem.valor * 100).toFixed(10));
        atribuir(bem.id, conjugeId, pct, 'MEACAO');
        disponivel.set(bem.id, disp - dar);
        remaining.set(conjugeId, (remaining.get(conjugeId) ?? 0) - dar);
        remMeacao -= dar;
      };

      bens.filter(b => b.natureza === 'comum').forEach(alocarMeacao);
      if (remMeacao > 0.01) {
        bens.filter(b => b.natureza !== 'comum').forEach(alocarMeacao);
      }
    }

    const isConjuge = (id: string) => {
      const h = resultado.quotas.find(q => q.herdeiro.id === id);
      return h ? ehConjuge(h.herdeiro.parentesco) : false;
    };

    const distribute = (bem: Bem) => {
      const dispVal = disponivel.get(bem.id) ?? 0;
      if (dispVal <= 0.01) return;

      const comNecessidade = herdeiros
        .map(id => ({ id, rem: remaining.get(id) ?? 0 }))
        .filter(h => h.rem > 0.01);

      if (comNecessidade.length === 0) return;

      const cabe = comNecessidade
        .filter(h => h.rem >= dispVal - 0.01)
        .sort((a, b) => a.rem - b.rem);

      if (cabe.length > 0) {
        const alvo = cabe[0];
        const pct = parseFloat((dispVal / bem.valor * 100).toFixed(10));
        atribuir(bem.id, alvo.id, pct, isConjuge(alvo.id) ? 'HERANCA' : undefined);
        remaining.set(alvo.id, alvo.rem - dispVal);
        disponivel.set(bem.id, 0);
        return;
      }

      let resto = dispVal;
      for (const herdeiro of comNecessidade.sort((a, b) => b.rem - a.rem)) {
        if (resto <= 0.01) break;
        const dar = Math.min(herdeiro.rem, resto);
        const pct = parseFloat((dar / bem.valor * 100).toFixed(10));
        if (pct > 0) {
          atribuir(bem.id, herdeiro.id, pct, isConjuge(herdeiro.id) ? 'HERANCA' : undefined);
          remaining.set(herdeiro.id, herdeiro.rem - dar);
          resto -= dar;
        }
      }
      disponivel.set(bem.id, Math.max(0, resto));
    };

    const wholeFirst = bens.filter(b => this.PREFER_WHOLE.includes(b.tipo));
    const splitOk = bens.filter(b => this.PREFER_SPLIT.includes(b.tipo));
    const outros = bens.filter(
      b => !this.PREFER_WHOLE.includes(b.tipo) && !this.PREFER_SPLIT.includes(b.tipo)
    );

    [...wholeFirst].sort((a, b) => b.valor - a.valor).forEach(distribute);
    [...outros].sort((a, b) => b.valor - a.valor).forEach(distribute);
    [...splitOk].sort((a, b) => b.valor - a.valor).forEach(distribute);

    return atribuicoes;
  }
}
