import { Injectable, inject } from '@angular/core';
import type { Atribuicao, Bem, Espolio } from '../entities/espolio.types';
import type { ResultadoCalculo } from '../calculo/calculo.service';
import { calcularItcmd } from './itcmd-regras';
import type { ImpostoFaixa } from './itcmd-regras';
import { normalizarNatureza, ehConjuge } from '../divisao/conjuge-divisao';
import { ITCMD_PARAMETROS } from './itcmd-parametros.port';

export interface BlocoItcmdUf {
  uf: string;
  base: number;
  aliquotaEfetiva: number;
  imposto: number;
  faixas: ImpostoFaixa[];
}

export interface ItemItcmdHerdeiro {
  herdeiroId: string;
  nomeHerdeiro: string;
  blocos: BlocoItcmdUf[];
  totalImposto: number;
}

export interface ResultadoItcmdPorDivisao {
  divisaoCompleta: boolean;
  herdeiros: ItemItcmdHerdeiro[];
}

const DIVIDAS_ID = '__dividas__';
const EPSILON = 1e-9;

function resolverUfBem(bem: Bem, estadoItcmd: string | null): string | null {
  if (bem.tipo === 'Imóvel' && bem.ufItcmd) return bem.ufItcmd;
  return estadoItcmd;
}

function isDivisaoCompleta(bens: Bem[], atribuicoes: Atribuicao[]): boolean {
  for (const bem of bens) {
    const total = atribuicoes
      .filter(a => a.bemId === bem.id)
      .reduce((s, a) => s + a.percentual, 0);
    if (Math.abs(total - 100) > EPSILON) return false;
  }
  return true;
}

function isDivisaoSobreAlocada(bens: Bem[], atribuicoes: Atribuicao[]): boolean {
  for (const bem of bens) {
    const total = atribuicoes
      .filter(a => a.bemId === bem.id)
      .reduce((s, a) => s + a.percentual, 0);
    if (total > 100 + EPSILON) return true;
  }
  return false;
}

@Injectable({ providedIn: 'root' })
export class ItcmdPorDivisaoService {
  private itcmdParametros = inject(ITCMD_PARAMETROS);

  calcular(
    espolio: Espolio,
    resultado: ResultadoCalculo,
    atribuicoes: Atribuicao[]
  ): ResultadoItcmdPorDivisao {
    const herdeirosElegiveis = resultado.quotas.map(q => q.herdeiro);
    const divisaoCompleta = espolio.bens.length > 0 && isDivisaoCompleta(espolio.bens, atribuicoes);

    const herdeirosSemCalculo: ItemItcmdHerdeiro[] = herdeirosElegiveis.map(h => ({
      herdeiroId: h.id,
      nomeHerdeiro: h.nome,
      blocos: [],
      totalImposto: 0
    }));

    if (isDivisaoSobreAlocada(espolio.bens, atribuicoes)) {
      return { divisaoCompleta: false, herdeiros: herdeirosSemCalculo };
    }

    const bemMap = new Map<string, Bem>(espolio.bens.map(b => [b.id, b]));
    const estadoItcmd = espolio.estadoItcmd ?? null;

    // Agrupa percentuais por herdeiro (excluindo zona de dívidas e MEACAO do cônjuge)
    const conjugeIds = new Set(herdeirosElegiveis.filter(h => ehConjuge(h.parentesco)).map(h => h.id));
    const atribsPorHerdeiro = new Map<string, Atribuicao[]>();
    for (const a of atribuicoes) {
      if (a.herdeiroId === DIVIDAS_ID) continue;
      if (conjugeIds.has(a.herdeiroId) && normalizarNatureza(a.naturezaConjuge) === 'MEACAO') continue;
      const lista = atribsPorHerdeiro.get(a.herdeiroId) ?? [];
      lista.push(a);
      atribsPorHerdeiro.set(a.herdeiroId, lista);
    }

    const herdeiros: ItemItcmdHerdeiro[] = herdeirosElegiveis.map(h => {
      const atribs = atribsPorHerdeiro.get(h.id) ?? [];
      const basesPorUf = new Map<string, number>();

      for (const a of atribs) {
        const bem = bemMap.get(a.bemId);
        if (!bem) continue;
        const uf = resolverUfBem(bem, estadoItcmd);
        if (!uf) continue;
        const parcela = bem.valor * (a.percentual / 100);
        basesPorUf.set(uf, (basesPorUf.get(uf) ?? 0) + parcela);
      }

      const blocos: BlocoItcmdUf[] = [];
      let totalImposto = 0;

      for (const [uf, base] of basesPorUf) {
        const regra = this.itcmdParametros.obterRegra(uf);
        if (!regra) continue;
        const ri = calcularItcmd(base, regra);
        blocos.push({ uf, base, aliquotaEfetiva: ri.efetivo, imposto: ri.total, faixas: ri.faixas });
        totalImposto += ri.total;
      }

      return { herdeiroId: h.id, nomeHerdeiro: h.nome, blocos, totalImposto };
    });

    return { divisaoCompleta, herdeiros };
  }
}
