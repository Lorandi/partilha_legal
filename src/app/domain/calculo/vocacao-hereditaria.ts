import type { Espolio, Herdeiro, RegimeBens } from '../entities/espolio.types';
import { obterRepresentadoDiretoId, obterRepresentantesAtivos } from './representacao-utils';

export const DESCENDENTES = ['Filho(a)', 'Neto(a)'] as const;
export const CONJUGE = ['Cônjuge/Companheiro(a)'] as const;
export const ASCENDENTES = ['Pai', 'Mãe', 'Avô/Avó'] as const;
export const ASCENDENTES_PRIMEIRO_GRAU = ['Pai', 'Mãe'] as const;
export const ASCENDENTES_SEGUNDO_GRAU = ['Avô/Avó'] as const;
export const COLATERAIS = ['Irmão/Irmã', 'Sobrinho(a)', 'Outro', 'Tio(a)', 'Primo(a)'] as const;

export function isAscendente(herdeiro: Herdeiro): boolean {
  return ASCENDENTES.includes(herdeiro.parentesco as (typeof ASCENDENTES)[number]);
}

export function isAscendentePrimeiroGrau(herdeiro: Herdeiro): boolean {
  return ASCENDENTES_PRIMEIRO_GRAU.includes(herdeiro.parentesco as (typeof ASCENDENTES_PRIMEIRO_GRAU)[number]);
}

export type MotivoDesconsideracao =
  | 'conjuge_fantasma'
  | 'conjuge_excluido_por_regime'
  | 'filho_pre_morto_representado'
  | 'neto_sem_representacao'
  | 'colateral_sem_representacao'
  | 'colateral_ordem_posterior'
  | 'classe_preferencial_excludente'
  | 'ascendente_grau_posterior';

export interface DetalheDesconsideracao {
  herdeiroId: string;
  motivo: MotivoDesconsideracao;
}

export interface AnaliseVocacaoHereditaria {
  temConjuge: boolean;
  temDescendente: boolean;
  ehColateral: boolean;
  herdeirosAtivos: Herdeiro[];
  herdeiroValidos: Herdeiro[];
  herdeiroDesconsiderados: Herdeiro[];
  filhosFalecidos: Herdeiro[];
  detalhesDesconsideracao: DetalheDesconsideracao[];
}

interface ClassificacaoColateral {
  ativos: Herdeiro[];
  validosAtivos: Herdeiro[];
  validosAtivosIds: Set<string>;
  /** Colaterais ativos sem ligação válida (sobrinho sem irmão, etc.) */
  semRepresentacao: Herdeiro[];
  /** Colaterais ativos de grau posterior ao nível ativo escolhido */
  ordemPosterior: Herdeiro[];
  temRepresentacaoAtiva: boolean;
}

interface ClassificacaoAscendentes {
  grauAtivo: 1 | 2 | null;
  validosAtivos: Herdeiro[];
  validosAtivosIds: Set<string>;
  grauPosterior: Herdeiro[];
}

function classificarAscendentes(herdeirosAtivos: Herdeiro[]): ClassificacaoAscendentes {
  const primeiroGrau = herdeirosAtivos.filter(
    h => ASCENDENTES_PRIMEIRO_GRAU.includes(h.parentesco as (typeof ASCENDENTES_PRIMEIRO_GRAU)[number])
  );
  const segundoGrau = herdeirosAtivos.filter(
    h => ASCENDENTES_SEGUNDO_GRAU.includes(h.parentesco as (typeof ASCENDENTES_SEGUNDO_GRAU)[number])
  );

  if (primeiroGrau.length > 0) {
    return {
      grauAtivo: 1,
      validosAtivos: primeiroGrau,
      validosAtivosIds: new Set(primeiroGrau.map(h => h.id)),
      grauPosterior: segundoGrau
    };
  }
  if (segundoGrau.length > 0) {
    return {
      grauAtivo: 2,
      validosAtivos: segundoGrau,
      validosAtivosIds: new Set(segundoGrau.map(h => h.id)),
      grauPosterior: []
    };
  }
  return { grauAtivo: null, validosAtivos: [], validosAtivosIds: new Set(), grauPosterior: [] };
}

function excluirConjugeComDescendentes(regimeBens: RegimeBens | null): boolean {
  return regimeBens === 'separacao_obrigatoria';
}

function isConjuge(herdeiro: Herdeiro): boolean {
  return CONJUGE.includes(herdeiro.parentesco as (typeof CONJUGE)[number]);
}

function isColateralPorParentesco(herdeiro: Herdeiro): boolean {
  return COLATERAIS.includes(herdeiro.parentesco as (typeof COLATERAIS)[number]);
}

function dedupeById(herdeiros: Herdeiro[]): Herdeiro[] {
  return Array.from(new Map(herdeiros.map(herdeiro => [herdeiro.id, herdeiro])).values());
}

function classificarColaterais(
  baseHerdeiros: Herdeiro[],
  herdeirosAtivos: Herdeiro[]
): ClassificacaoColateral {
  // Nível 1: irmãos vivos + representantes de irmãos pré-mortos
  const irmaosFalecidos = baseHerdeiros.filter(
    h => h.parentesco === 'Irmão/Irmã' && (h.falecido ?? false)
  );
  const representantesAtivos = dedupeById(
    irmaosFalecidos.flatMap(irmao => obterRepresentantesAtivos(irmao.id, baseHerdeiros))
  );
  const representantesAtivosIds = new Set(representantesAtivos.map(h => h.id));

  const nv1Validos = herdeirosAtivos.filter(h =>
    h.parentesco === 'Irmão/Irmã' || representantesAtivosIds.has(h.id)
  );

  // Nível 2: tios vivos
  const nv2Tios = herdeirosAtivos.filter(h => h.parentesco === 'Tio(a)');

  // Nível 3: primos vivos — só elegíveis quando não há tios no espólio (vivos ou mortos)
  // Primos não representam tios pré-mortos.
  const haQualquerTio = baseHerdeiros.some(h => h.parentesco === 'Tio(a)');
  const nv3Primos = haQualquerTio ? [] : herdeirosAtivos.filter(h => h.parentesco === 'Primo(a)');

  // Primo presentes mas bloqueados por presença de tio
  const primosAtivos = herdeirosAtivos.filter(h => h.parentesco === 'Primo(a)');
  const primosOrdemPosteriorPorTio = haQualquerTio ? primosAtivos : [];

  // Sobrinhos/Outros que estão ativos mas não pertencem a nenhum nível válido
  const todosNivelIds = new Set([
    ...nv1Validos.map(h => h.id),
    ...nv2Tios.map(h => h.id),
    ...nv3Primos.map(h => h.id),
    ...primosOrdemPosteriorPorTio.map(h => h.id)
  ]);
  const semRepresentacaoCandidatos = herdeirosAtivos.filter(
    h => isColateralPorParentesco(h) && !todosNivelIds.has(h.id)
  );

  // Escolher um único nível ativo
  let validosAtivos: Herdeiro[];
  let ordemPosterior: Herdeiro[];

  if (nv1Validos.length > 0 || representantesAtivos.length > 0) {
    validosAtivos = nv1Validos;
    ordemPosterior = [...nv2Tios, ...nv3Primos, ...primosOrdemPosteriorPorTio];
  } else if (nv2Tios.length > 0) {
    validosAtivos = nv2Tios;
    ordemPosterior = [...nv3Primos, ...primosOrdemPosteriorPorTio];
  } else {
    validosAtivos = nv3Primos;
    ordemPosterior = primosOrdemPosteriorPorTio;
  }

  const validosAtivosIds = new Set(validosAtivos.map(h => h.id));

  return {
    ativos: [...validosAtivos, ...ordemPosterior, ...semRepresentacaoCandidatos],
    validosAtivos,
    validosAtivosIds,
    semRepresentacao: semRepresentacaoCandidatos,
    ordemPosterior,
    temRepresentacaoAtiva: representantesAtivos.length > 0
  };
}

function obterIdsDescendentesParticipantes(herdeiros: Herdeiro[]): Set<string> {
  const filhosVivos = herdeiros.filter(h => h.parentesco === 'Filho(a)' && !(h.falecido ?? false));
  const stirpesFilho = herdeiros
    .filter(h => h.parentesco === 'Filho(a)' && (h.falecido ?? false))
    .map(h => obterRepresentantesAtivos(h.id, herdeiros))
    .filter(representantes => representantes.length > 0);

  if (filhosVivos.length + stirpesFilho.length > 0) {
    return new Set([
      ...filhosVivos.map(h => h.id),
      ...stirpesFilho.flatMap(representantes => representantes.map(h => h.id))
    ]);
  }

  const netosRaiz = herdeiros.filter(
    h => h.parentesco === 'Neto(a)' && !h.ascendenteId && !h.representaId
  );
  const descendentes = netosRaiz.flatMap(neto =>
    (neto.falecido ?? false)
      ? obterRepresentantesAtivos(neto.id, herdeiros)
      : [neto]
  );

  return new Set(descendentes.map(h => h.id));
}

export function analisarVocacaoHereditaria(espolio: Espolio): AnaliseVocacaoHereditaria {
  const conjugesFantasma = espolio.temConjuge
    ? []
    : espolio.herdeiros.filter(isConjuge);

  const baseHerdeiros = espolio.temConjuge
    ? espolio.herdeiros
    : espolio.herdeiros.filter(h => !isConjuge(h));

  const filhosFalecidos = baseHerdeiros.filter(h => h.parentesco === 'Filho(a)' && (h.falecido ?? false));
  const herdeirosFalecidos = baseHerdeiros.filter(h => h.falecido ?? false);
  const herdeirosAtivos = baseHerdeiros.filter(h => !(h.falecido ?? false));
  const descendentesParticipantesIds = obterIdsDescendentesParticipantes(baseHerdeiros);

  const temConjuge = espolio.temConjuge && herdeirosAtivos.some(isConjuge);
  const temDescendente = descendentesParticipantesIds.size > 0;

  const detalhesDesconsideracao: DetalheDesconsideracao[] = conjugesFantasma.map(h => ({
    herdeiroId: h.id,
    motivo: 'conjuge_fantasma'
  }));

  if (!temDescendente) {
    const ascendentes = classificarAscendentes(herdeirosAtivos);
    const temAscendente = ascendentes.validosAtivos.length > 0;
    const colaterais = classificarColaterais(baseHerdeiros, herdeirosAtivos);
    const colateraisDevemSerExcluidos = (temConjuge || temAscendente) && colaterais.ativos.length > 0;

    const isAscendenteAtivo = (h: Herdeiro) =>
      !isAscendente(h) || ascendentes.validosAtivosIds.has(h.id);

    const ehColateral = !colateraisDevemSerExcluidos &&
      (colaterais.validosAtivos.length > 0 || colaterais.temRepresentacaoAtiva);

    const herdeiroValidos = herdeirosAtivos.filter(h => {
      if (colateraisDevemSerExcluidos && isColateralPorParentesco(h)) return false;
      if (!colateraisDevemSerExcluidos && isColateralPorParentesco(h) && !colaterais.validosAtivosIds.has(h.id)) return false;
      return isAscendenteAtivo(h);
    });

    const motivosColaterais = colateraisDevemSerExcluidos
      ? [
          ...colaterais.validosAtivos.map(h => ({
            herdeiroId: h.id, motivo: 'classe_preferencial_excludente' as const
          })),
          ...colaterais.ordemPosterior.map(h => ({
            herdeiroId: h.id, motivo: 'classe_preferencial_excludente' as const
          })),
          ...colaterais.semRepresentacao.map(h => ({
            herdeiroId: h.id, motivo: 'colateral_sem_representacao' as const
          }))
        ]
      : [
          ...colaterais.ordemPosterior.map(h => ({
            herdeiroId: h.id, motivo: 'colateral_ordem_posterior' as const
          })),
          ...colaterais.semRepresentacao.map(h => ({
            herdeiroId: h.id, motivo: 'colateral_sem_representacao' as const
          }))
        ];

    return {
      temConjuge,
      temDescendente,
      ehColateral,
      herdeirosAtivos,
      herdeiroValidos,
      herdeiroDesconsiderados: [
        ...conjugesFantasma,
        ...herdeirosFalecidos,
        ...(colateraisDevemSerExcluidos ? colaterais.ativos : []),
        ...(!colateraisDevemSerExcluidos ? colaterais.ordemPosterior : []),
        ...colaterais.semRepresentacao,
        ...ascendentes.grauPosterior
      ],
      filhosFalecidos,
      detalhesDesconsideracao: [
        ...detalhesDesconsideracao,
        ...filhosFalecidos.map(h => ({ herdeiroId: h.id, motivo: 'filho_pre_morto_representado' as const })),
        ...motivosColaterais,
        ...ascendentes.grauPosterior.map(h => ({
          herdeiroId: h.id, motivo: 'ascendente_grau_posterior' as const
        }))
      ]
    };
  }

  const conjugeExcluido = temConjuge && excluirConjugeComDescendentes(espolio.regimeBens);
  const temFilhoOuStirpe =
    herdeirosAtivos.some(h => h.parentesco === 'Filho(a)') ||
    filhosFalecidos.some(f => obterRepresentantesAtivos(f.id, baseHerdeiros).length > 0);

  const netosInvalidos = temFilhoOuStirpe
    ? herdeirosAtivos.filter(
        h => h.parentesco === 'Neto(a)' && !obterRepresentadoDiretoId(h, baseHerdeiros)
      )
    : [];

  const netosInvalidosIds = new Set(netosInvalidos.map(h => h.id));

  const herdeiroValidos = herdeirosAtivos.filter(h =>
    (descendentesParticipantesIds.has(h.id) && !netosInvalidosIds.has(h.id)) ||
    (isConjuge(h) && !conjugeExcluido)
  );

  const excluidosPorClasse = herdeirosAtivos.filter(
    h => !herdeiroValidos.includes(h) && !netosInvalidosIds.has(h.id)
  );

  detalhesDesconsideracao.push(
    ...filhosFalecidos.map(h => ({ herdeiroId: h.id, motivo: 'filho_pre_morto_representado' as const })),
    ...netosInvalidos.map(h => ({ herdeiroId: h.id, motivo: 'neto_sem_representacao' as const })),
    ...excluidosPorClasse.map(h => ({
      herdeiroId: h.id,
      motivo: isConjuge(h)
        ? ('conjuge_excluido_por_regime' as const)
        : ('classe_preferencial_excludente' as const)
    }))
  );

  return {
    temConjuge,
    temDescendente,
    ehColateral: false,
    herdeirosAtivos,
    herdeiroValidos,
    herdeiroDesconsiderados: [
      ...conjugesFantasma,
      ...herdeirosFalecidos,
      ...netosInvalidos,
      ...excluidosPorClasse
    ],
    filhosFalecidos,
    detalhesDesconsideracao
  };
}
