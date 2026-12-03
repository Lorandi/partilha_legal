import type { Atribuicao, NaturezaConjuge } from '../entities/espolio.types';
import type { EntidadeDivisao } from '../../inventario/inventario-tab.models';

/** Normaliza naturezaConjuge ausente para compatibilidade retroativa: undefined → 'HERANCA'. */
export function normalizarNatureza(natureza?: NaturezaConjuge): NaturezaConjuge {
  return natureza ?? 'HERANCA';
}

/** Gera chave de unicidade de atribuição: (bemId, herdeiroId, naturezaConjuge normalizada). */
export function chaveAtribuicao(a: Atribuicao): string {
  return `${a.bemId}|${a.herdeiroId}|${normalizarNatureza(a.naturezaConjuge)}`;
}

/** Identifica se um herdeiro é cônjuge. */
export function ehConjuge(parentesco: string): boolean {
  return parentesco === 'Cônjuge/Companheiro(a)';
}

/** Filtra atribuições do cônjuge por natureza. */
export function filtrarPorNatureza(
  atribuicoes: Atribuicao[],
  herdeiroId: string,
  natureza: NaturezaConjuge
): Atribuicao[] {
  return atribuicoes.filter(
    a => a.herdeiroId === herdeiroId && normalizarNatureza(a.naturezaConjuge) === natureza
  );
}

/** Consolidar atribuições do cônjuge por bemId (soma MEACAO + HERANCA no mesmo bem). */
export function consolidarPorBem(atribuicoes: Atribuicao[], herdeiroId: string): Atribuicao[] {
  const doConjuge = atribuicoes.filter(a => a.herdeiroId === herdeiroId);
  const porBem = new Map<string, number>();

  for (const a of doConjuge) {
    porBem.set(a.bemId, (porBem.get(a.bemId) ?? 0) + a.percentual);
  }

  const resultado: Atribuicao[] = [];
  for (const [bemId, percentual] of porBem) {
    if (percentual > 0) {
      resultado.push({ bemId, herdeiroId, percentual: parseFloat(percentual.toFixed(10)) });
    }
  }
  return resultado;
}

const SUFFIX_MEACAO = '::MEACAO';
const SUFFIX_HERANCA = '::HERANCA';

/** Extrai herdeiroId e naturezaConjuge de um entidadeId. */
export function parseEntidadeId(entidadeId: string): { herdeiroId: string; naturezaConjuge?: NaturezaConjuge } {
  if (entidadeId.endsWith(SUFFIX_MEACAO)) {
    return { herdeiroId: entidadeId.slice(0, -SUFFIX_MEACAO.length), naturezaConjuge: 'MEACAO' };
  }
  if (entidadeId.endsWith(SUFFIX_HERANCA)) {
    return { herdeiroId: entidadeId.slice(0, -SUFFIX_HERANCA.length), naturezaConjuge: 'HERANCA' };
  }
  return { herdeiroId: entidadeId };
}

/** Constrói o entidadeId de meação do cônjuge a partir do herdeiroId. */
export function buildEntidadeIdMeacao(herdeiroId: string): string {
  return `${herdeiroId}${SUFFIX_MEACAO}`;
}

/** Monta a lista de entidades de divisão a partir das quotas. */
export function montarEntidades(quotas: { herdeiro: { id: string; nome: string; parentesco: string } }[]): EntidadeDivisao[] {
  const entidades: EntidadeDivisao[] = [];

  for (const q of quotas) {
    if (ehConjuge(q.herdeiro.parentesco)) {
      entidades.push({
        entidadeId: `${q.herdeiro.id}${SUFFIX_MEACAO}`,
        herdeiroId: q.herdeiro.id,
        rotuloExibicao: `${q.herdeiro.nome} (Meação)`,
        tipoEntidade: 'CONJUGE_MEACAO',
        parentesco: 'Cônjuge/Companheiro(a)',
        naturezaConjuge: 'MEACAO'
      });
      entidades.push({
        entidadeId: `${q.herdeiro.id}${SUFFIX_HERANCA}`,
        herdeiroId: q.herdeiro.id,
        rotuloExibicao: `${q.herdeiro.nome} (Herança)`,
        tipoEntidade: 'CONJUGE_HERANCA',
        parentesco: 'Cônjuge/Companheiro(a)',
        naturezaConjuge: 'HERANCA'
      });
    } else {
      entidades.push({
        entidadeId: q.herdeiro.id,
        herdeiroId: q.herdeiro.id,
        rotuloExibicao: q.herdeiro.nome,
        tipoEntidade: 'HERDEIRO',
        parentesco: q.herdeiro.parentesco
      });
    }
  }

  return entidades;
}
