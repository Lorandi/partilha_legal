import { Injectable, inject } from '@angular/core';
import { herdeiroEstaVivo } from '../herdeiro-utils';
import type { Espolio, Herdeiro, ItemTestamento } from '../entities/espolio.types';
import { analisarVocacaoHereditaria, CONJUGE, isAscendente, isAscendentePrimeiroGrau } from './vocacao-hereditaria';
import { obterRepresentadoDiretoId, obterRepresentantesAtivosComFator } from './representacao-utils';
import { calcularItcmd } from '../itcmd/itcmd-regras';
import type { ResultadoItcmd, ImpostoFaixa } from '../itcmd/itcmd-regras';
import { calcularValorItemTestamento } from '../testamento/testamento-bens';
import { ITCMD_PARAMETROS } from '../itcmd/itcmd-parametros.port';
export type { ImpostoFaixa } from '../itcmd/itcmd-regras';

type RepresentanteColateral = { herdeiro: Herdeiro; fator: number };

export interface QuotaHerdeiro {
  herdeiro: Herdeiro;
  valor: number;             // total recebido líquido (após dívidas e após colação)
  valorBruto: number;        // total bruto (antes de dívidas, após colação); igual a `valor` quando sem dívidas
  percentual: number;        // sobre o patrimônio BRUTO (totalComum + totalParticular)
  meacao?: number;           // apenas cônjuge (líquido, após dívidas comuns)
  valorHeranca?: number;     // apenas cônjuge (líquido, após dívidas)
  meacaoBruta?: number;      // apenas cônjuge — meação antes das dívidas
  dividaMeacao?: number;     // apenas cônjuge — dívidas comuns que reduziram a meação (50%)
  herancaBrutaConjuge?: number; // apenas cônjuge — herança antes das dívidas
  dividaHeranca?: number;    // apenas cônjuge — dívidas que reduziram a herança do cônjuge
  cotaDivida: number;        // parcela das dívidas que o herdeiro absorve via bens na divisão
  valorTestamento: number;   // valor recebido via testamento (0 se não houver)
  valorTotal: number;        // = valor + valorTestamento (para exibição na aba Quotas)
  imposto: number;           // ITCMD calculado sobre valorTotal (meação isenta para cônjuge)
  impostoEfetivo: number;    // alíquota efetiva em % (imposto / base * 100)
  impostoFaixas: ImpostoFaixa[]; // breakdown por faixa para o tooltip
  valorColacao: number;      // soma das colações deste herdeiro (0 se nenhuma)
  quotaTeorica: number;      // quota antes de subtrair colação
  saldoFinal: number;        // quotaTeorica - valorColacao (pode ser negativo)
  valorDevido: number;       // excedente de colação a devolver quando saldoFinal < 0
  valorReembolso: number;    // valor a receber como reembolso de despesas do espólio (isento de ITCMD)
  valorHerancaComum?: number;     // parcela da herança proveniente de bens comuns
  valorHerancaParticular?: number; // parcela da herança proveniente de bens particulares
}

export interface ResultadoCalculo {
  totalComum: number;
  totalParticular: number;
  totalPatrimonio: number;
  totalDividas: number;
  meacao: number;
  heranca: number;
  patrimonioInventariavel: number;  // totalBruto − meação (base antes das dívidas)
  totalColacoes: number;            // soma de todas as colações (0 se nenhuma)
  patrimonioAjustado: number;       // herança + totalColacoes (base teórica para quotas)
  legitima: number;                 // herança/2 + colações — porção reservada (0 na sucessão colateral)
  parteDisponivel: number;          // herança/2 — pode ser distribuída via testamento (100% na colateral)
  testamentoDistribuido: number;    // soma dos itens de testamento
  testamentoExcedente: boolean;     // testamentoDistribuido > parteDisponivel
  totalReembolsos: number;          // soma de todos os reembolsos do espólio
  herancaComumLiq: number;          // porção da herança de bens comuns (após colação e testamento)
  herancaParticularLiq: number;     // porção da herança de bens particulares (após colação e testamento)
  estadoItcmd: string | null;       // UF selecionada no espólio
  quotas: QuotaHerdeiro[];
  herdeiroDesconsiderados: Herdeiro[];
  avisoDivergencia: boolean;
  temConjuge: boolean;
  ehColateral: boolean;             // true quando a sucessão é deferida a colaterais (sem legítima)
  narrativaColateral: string[];
  narrativaAscendentes: string[];   // narrativa jurídica da sucessão de ascendentes (Art. 1.836/1.837 CC)
}

// ─────────────────────────────────────────────────────────────────────────────

@Injectable({ providedIn: 'root' })
export class CalculoService {
  private itcmdParametros = inject(ITCMD_PARAMETROS);

  private isConjuge(herdeiro: Herdeiro): boolean {
    return CONJUGE.includes(herdeiro.parentesco as (typeof CONJUGE)[number]);
  }

  private criarQuotaBase(herdeiro: Herdeiro, valor: number): QuotaHerdeiro {
    return {
      herdeiro,
      valor,
      valorBruto: valor,
      percentual: 0,
      cotaDivida: 0,
      valorTestamento: 0,
      valorTotal: 0,
      imposto: 0,
      impostoEfetivo: 0,
      impostoFaixas: [],
      valorColacao: 0,
      quotaTeorica: 0,
      saldoFinal: 0,
      valorDevido: 0,
      valorReembolso: 0
    };
  }

  private obterComumPorRepresentacao(
    herdeiro: Herdeiro,
    todosHerdeiros: Herdeiro[],
    visitados = new Set<string>()
  ): boolean {
    if (visitados.has(herdeiro.id)) return herdeiro.comum ?? true;
    if (!herdeiro.representaId) return herdeiro.comum ?? true;

    const representado = todosHerdeiros.find(h => h.id === herdeiro.representaId);
    if (!representado) return herdeiro.comum ?? true;

    const proximosVisitados = new Set(visitados);
    proximosVisitados.add(herdeiro.id);
    return this.obterComumPorRepresentacao(representado, todosHerdeiros, proximosVisitados);
  }

  private calcularColateral(
    herdeiroValidos: Herdeiro[],
    todosHerdeiros: Herdeiro[],
    heranca: number
  ): { quotas: QuotaHerdeiro[]; narrativa: string[] } {
    // Tios e primos: divisão por cabeça, sem representação
    const tiosValidos = herdeiroValidos.filter(h => h.parentesco === 'Tio(a)');
    if (tiosValidos.length > 0) {
      const valorPorTio = heranca / tiosValidos.length;
      return {
        quotas: tiosValidos.map(h => this.criarQuotaBase(h, valorPorTio)),
        narrativa: ['Na ausência de descendentes, ascendentes, cônjuge, irmãos e sobrinhos, a sucessão foi deferida aos tios do falecido, nos termos do Código Civil.']
      };
    }

    const primosValidos = herdeiroValidos.filter(h => h.parentesco === 'Primo(a)');
    if (primosValidos.length > 0) {
      const valorPorPrimo = heranca / primosValidos.length;
      return {
        quotas: primosValidos.map(h => this.criarQuotaBase(h, valorPorPrimo)),
        narrativa: ['Na ausência de descendentes, ascendentes, cônjuge, irmãos, sobrinhos e tios, a sucessão foi deferida aos primos do falecido, nos termos do Código Civil.']
      };
    }

    // Irmãos e sobrinhos (representação por estirpe com pesos bilateral/unilateral)
    const irmaosVivos = herdeiroValidos.filter(h => h.parentesco === 'Irmão/Irmã');
    const irmaosFalecidosCandidatos = todosHerdeiros.filter(
      h => h.parentesco === 'Irmão/Irmã' && (h.falecido ?? false)
    );
    const representantesPorIrmao = new Map<string, RepresentanteColateral[]>();

    for (const irmao of irmaosFalecidosCandidatos) {
      const representantes = obterRepresentantesAtivosComFator(irmao.id, todosHerdeiros);
      if (representantes.length > 0) {
        representantesPorIrmao.set(irmao.id, representantes);
      }
    }

    const irmaosFalecidosComRepresentacao = irmaosFalecidosCandidatos.filter(irmao =>
      representantesPorIrmao.has(irmao.id)
    );

    const pesoIrmao = (h: Herdeiro) => (h.natureza === 'UNILATERAL' ? 1 : 2);
    const stirpes = [...irmaosVivos, ...irmaosFalecidosComRepresentacao];
    const totalPeso = stirpes.reduce((acc, h) => acc + pesoIrmao(h), 0);

    const quotas: QuotaHerdeiro[] = [];

    for (const irmao of irmaosVivos) {
      const valor = totalPeso > 0 ? (pesoIrmao(irmao) / totalPeso) * heranca : 0;
      quotas.push(this.criarQuotaBase(irmao, valor));
    }

    for (const irmao of irmaosFalecidosComRepresentacao) {
      const quotaStirpe = totalPeso > 0 ? (pesoIrmao(irmao) / totalPeso) * heranca : 0;
      const representantes = representantesPorIrmao.get(irmao.id) ?? [];
      for (const { herdeiro, fator } of representantes) {
        quotas.push(this.criarQuotaBase(herdeiro, quotaStirpe * fator));
      }
    }

    const narrativa = this.montarNarrativaColateral(stirpes, representantesPorIrmao, quotas.length > 0);

    return { quotas, narrativa };
  }

  private montarNarrativaColateral(
    stirpes: Herdeiro[],
    representantesPorIrmao: Map<string, RepresentanteColateral[]>,
    temQuotas: boolean
  ): string[] {
    if (!temQuotas) return [];

    const narrativa = [
      'Na ausência de descendentes, ascendentes e cônjuge, a sucessão foi deferida aos irmãos do falecido, nos termos do Código Civil.'
    ];
    const representantesColaterais = Array.from(representantesPorIrmao.values())
      .flatMap(ramo => ramo.map(item => item.herdeiro));
    const temBilateral = stirpes.some(h => h.natureza === 'BILATERAL');
    const temUnilateral = stirpes.some(h => h.natureza === 'UNILATERAL');

    if (temBilateral && temUnilateral) {
      narrativa.push('Houve concorrência entre irmãos bilaterais e unilaterais, sendo atribuída quota em dobro aos bilaterais.');
    }

    if (representantesColaterais.length > 0) {
      const todosRepresentantesSaoSobrinhos = representantesColaterais.every(
        herdeiro => herdeiro.parentesco === 'Sobrinho(a)'
      );
      narrativa.push(
        todosRepresentantesSaoSobrinhos
          ? 'Os sobrinhos participaram da sucessão por representação, recebendo a quota correspondente ao irmão pré-morto.'
          : 'Houve sucessão por representação no ramo colateral, com atribuição da quota do irmão pré-morto aos representantes habilitados.'
      );
    }

    return narrativa;
  }

  private calcularAscendentesEConjuge(
    herdeiroValidos: Herdeiro[],
    heranca: number
  ): { quotas: QuotaHerdeiro[]; narrativa: string[] } {
    const conjugeHerdeiro = herdeiroValidos.find(h => this.isConjuge(h));
    const ascendentes = herdeiroValidos.filter(h => !this.isConjuge(h));
    const nAsc = ascendentes.length;

    // Grau ativo: 1º (pais/mães) ou 2º (avós)
    const ehPrimeiroGrau = ascendentes.some(isAscendentePrimeiroGrau);

    let valorConjuge = 0;
    let valorPorAscendente = 0;

    if (conjugeHerdeiro && nAsc > 0) {
      if (ehPrimeiroGrau) {
        // Art. 1.837 CC: cônjuge e cada ascendente recebem 1/(N+1) da herança
        const divisor = nAsc + 1;
        valorConjuge = heranca / divisor;
        valorPorAscendente = heranca / divisor;
      } else {
        // Art. 1.837 CC com avós: cônjuge sempre recebe 1/2; avós dividem a outra metade
        valorConjuge = heranca / 2;
        valorPorAscendente = (heranca / 2) / nAsc;
      }
    } else if (!conjugeHerdeiro && nAsc > 0) {
      // Sem cônjuge: ascendentes dividem por cabeça (Art. 1.836 CC)
      valorPorAscendente = heranca / nAsc;
    } else if (conjugeHerdeiro && nAsc === 0) {
      // Apenas cônjuge sem ascendentes: recebe tudo
      valorConjuge = heranca;
    }

    const quotas: QuotaHerdeiro[] = [
      ...ascendentes.map(h => this.criarQuotaBase(h, valorPorAscendente)),
      ...(conjugeHerdeiro ? [this.criarQuotaBase(conjugeHerdeiro, valorConjuge)] : [])
    ];

    const narrativa = this.montarNarrativaAscendentes(ascendentes, conjugeHerdeiro, ehPrimeiroGrau);
    return { quotas, narrativa };
  }

  private montarNarrativaAscendentes(
    ascendentes: Herdeiro[],
    conjugeHerdeiro: Herdeiro | undefined,
    ehPrimeiroGrau: boolean
  ): string[] {
    if (ascendentes.length === 0 && !conjugeHerdeiro) return [];

    if (!conjugeHerdeiro) {
      return ['Na ausência de descendentes e cônjuge, a herança foi deferida aos ascendentes do falecido, nos termos do Art. 1.836 do Código Civil.'];
    }

    const grau = ehPrimeiroGrau ? 'pais' : 'avós';
    const narrativa = [
      `O cônjuge sobrevivente concorreu com os ${grau} do falecido, nos termos do Art. 1.837 do Código Civil.`
    ];

    if (ehPrimeiroGrau) {
      const n = ascendentes.length;
      const fracao = n === 1 ? '1/2' : `1/${n + 1}`;
      narrativa.push(`A herança foi dividida em ${n + 1} partes iguais: ${fracao} para o cônjuge e ${fracao} para cada ascendente.`);
    } else {
      narrativa.push('O cônjuge recebeu metade da herança e os avós dividiram igualmente a outra metade (Art. 1.837 CC).');
    }

    const haMultiparentalidadePrimeiroGrau = ehPrimeiroGrau && ascendentes.length > 2;
    if (haMultiparentalidadePrimeiroGrau) {
      narrativa.push('A existência de múltiplos ascendentes do mesmo grau (multiparentalidade) foi tratada analogicamente, aplicando a proporção 1/(N+1) para o cônjuge.');
    }

    return narrativa;
  }

  calcular(espolio: Espolio): ResultadoCalculo {
    const resultado = this.calcularCore(espolio);
    const totalBruto = resultado.totalComum + resultado.totalParticular;

    if (resultado.totalDividas > 0) {
      // Calcular quotas brutas (sem dívidas reais) para derivar cotaDivida e valorBruto.
      // cotaDivida = quotaBruta - quotaLíquida (apenas efeito das dívidas reais).
      const resultadoBruto = this.calcularCore({ ...espolio, dividas: [] });
      resultado.quotas = resultado.quotas.map(q => {
        const bruta = resultadoBruto.quotas.find(b => b.herdeiro.id === q.herdeiro.id);
        const cotaDivida = bruta ? Math.max(0, bruta.valor - q.valor) : 0;
        const valorBruto = q.valor + cotaDivida;

        // Para o cônjuge: registrar meação bruta e impacto das dívidas na herança.
        // A meação não é afetada por dívidas (sempre calculada sobre o bruto).
        let extraConjuge: Partial<QuotaHerdeiro> = {};
        if (q.meacao !== undefined && bruta?.meacao !== undefined) {
          const meacaoBruta = bruta.meacao;
          const dividaMeacao = 0; // meação não é mais afetada por dívidas
          const herancaBrutaConjuge = bruta.valorHeranca ?? 0;
          const dividaHeranca = Math.max(0, herancaBrutaConjuge - (q.valorHeranca ?? 0));
          extraConjuge = { meacaoBruta, dividaMeacao, herancaBrutaConjuge, dividaHeranca };
        }

        return {
          ...q,
          cotaDivida,
          valorBruto,
          percentual: totalBruto > 0 ? ((valorBruto + q.valorTestamento) / totalBruto) * 100 : 0,
          ...extraConjuge
        };
      });
    } else {
      resultado.quotas = resultado.quotas.map(q => ({
        ...q,
        valorBruto: q.valor,
        percentual: totalBruto > 0 ? ((q.valor + q.valorTestamento) / totalBruto) * 100 : 0
      }));
    }

    return resultado;
  }

  private calcularCore(espolio: Espolio): ResultadoCalculo {
    const dividas = espolio.dividas ?? [];
    const totalReembolsos = 0;

    const totalDividas = dividas.reduce((acc, d) => acc + d.valor, 0);
    const totalTodasDividas = totalDividas;

    // totalComum e totalParticular são os valores BRUTOS dos bens (para exibição)
    const totalComum = espolio.bens
      .filter(b => b.natureza === 'comum')
      .reduce((acc, b) => acc + b.valor, 0);
    const totalParticular = espolio.bens
      .filter(b => b.natureza === 'particular')
      .reduce((acc, b) => acc + b.valor, 0);
    const totalBruto = totalComum + totalParticular;

    // Cônjuge "fantasma": herdeiro marcado como Cônjuge sem cônjuge definido no regime
    const vocacao = analisarVocacaoHereditaria(espolio);

    // Filhos falecidos: excluídos da herança direta; seus netos podem representá-los por estirpe
    const { temConjuge, temDescendente, ehColateral } = vocacao;


    // ── Meação e Herança ─────────────────────────────────────────────────────
    // Meação é calculada sobre valores BRUTOS (não afetada por dívidas).
    // Patrimônio Inventariável (PI) = totalBruto − meação.
    // Todas as dívidas + reembolsos reduzem o PI → Patrimônio Líquido (herança).
    // A proporção comum/particular é calculada sobre o PI e aplicada ao PL.
    // Se dívidas > PI → herança = 0; herdeiros não assumem dívida.
    let meacao = 0;
    let heranca = 0;
    let patrimonioInventariavel = 0;
    // Partes líquidas da herança por natureza — usadas internamente em CP + descendentes
    // (cônjuge só concorre nos bens particulares nesse regime)
    let herancaComumLiq = 0;
    let herancaParticularLiq = 0;

    if (temConjuge) {
      switch (espolio.regimeBens) {
        case 'comunhao_parcial': {
          meacao = totalComum / 2;
          const herancaComumBruta = totalComum / 2;
          patrimonioInventariavel = herancaComumBruta + totalParticular;
          const propComum = patrimonioInventariavel > 0 ? herancaComumBruta / patrimonioInventariavel : 0;
          const propParticular = patrimonioInventariavel > 0 ? totalParticular / patrimonioInventariavel : 0;
          heranca = Math.max(0, patrimonioInventariavel - totalTodasDividas);
          herancaComumLiq = heranca * propComum;
          herancaParticularLiq = heranca * propParticular;
          break;
        }
        case 'comunhao_universal': {
          meacao = totalBruto / 2;
          patrimonioInventariavel = totalBruto / 2;
          heranca = Math.max(0, patrimonioInventariavel - totalTodasDividas);
          break;
        }
        case 'separacao_convencional':
        case 'separacao_obrigatoria':
          meacao = 0;
          patrimonioInventariavel = totalBruto;
          heranca = Math.max(0, totalBruto - totalTodasDividas);
          herancaParticularLiq = heranca;
          break;
        default: {
          // Fallback: comunhão parcial
          meacao = totalComum / 2;
          const herancaComumBrutaDef = totalComum / 2;
          patrimonioInventariavel = herancaComumBrutaDef + totalParticular;
          const propComumDef = patrimonioInventariavel > 0 ? herancaComumBrutaDef / patrimonioInventariavel : 0;
          const propParticularDef = patrimonioInventariavel > 0 ? totalParticular / patrimonioInventariavel : 0;
          heranca = Math.max(0, patrimonioInventariavel - totalTodasDividas);
          herancaComumLiq = heranca * propComumDef;
          herancaParticularLiq = heranca * propParticularDef;
          break;
        }
      }
    } else {
      // Sem cônjuge: sem meação; todas as dívidas reduzem a herança
      meacao = 0;
      patrimonioInventariavel = totalBruto;
      heranca = Math.max(0, totalBruto - totalTodasDividas);
      herancaParticularLiq = heranca;
    }

    // totalPatrimonio = valor líquido efetivamente distribuído (meação + herança)
    const totalPatrimonio = meacao + heranca;

    // ── Vocação hereditária ──────────────────────────────────
    const herdeiroValidos = vocacao.herdeiroValidos;
    const herdeiroDesconsiderados = vocacao.herdeiroDesconsiderados;


    // ── Colação ───────────────────────────────────────────────
    // Colação é um ajuste contábil SOBRE a herança líquida (após dívidas).
    // Só se aplica para herdeiros necessários que estejam concorrendo na legítima.
    // Aqui usamos os herdeiros válidos da vocação, pois um representante em cadeia
    // pode estar cadastrado como "Outro" e ainda assim ocupar uma posição de
    // descendente na estirpe.
    const descendentesResolvidos = temDescendente
      ? this.resolverDescendentes(herdeiroValidos, espolio.herdeiros).resolved
      : [];
    const necessariosValidosIds = new Set([
      ...descendentesResolvidos.map(({ herdeiro }) => herdeiro.id),
      ...herdeiroValidos
        .filter(h => this.isConjuge(h))
        .map(h => h.id)
    ]);
    // Redistribuir colações de descendentes pré-mortos para os representantes
    // vivos no fim da cadeia de representação.
    const colacoesBruta = espolio.colacoes ?? [];
    const colacoesMapeadas: typeof colacoesBruta = [];
    for (const c of colacoesBruta) {
      const titular = espolio.herdeiros.find(h => h.id === c.herdeiroId);
      if (titular && (titular.falecido ?? false)) {
        const representantes = obterRepresentantesAtivosComFator(c.herdeiroId, espolio.herdeiros);
        if (representantes.length > 0) {
          for (const representante of representantes) {
            colacoesMapeadas.push({
              ...c,
              id: c.id + '_' + representante.herdeiro.id,
              herdeiroId: representante.herdeiro.id,
              valor: c.valor * representante.fator
            });
          }
          continue;
        }
      }
      colacoesMapeadas.push(c);
    }
    const colacoes = colacoesMapeadas.filter(c => necessariosValidosIds.has(c.herdeiroId));
    const totalColacoes = heranca > 0 ? colacoes.reduce((s, c) => s + c.valor, 0) : 0;
    const patrimonioAjustado = heranca + totalColacoes;

    // Ajuste proporcional das partes comum/particular para a base de quotas.
    // Mantém a mesma proporção com que herdeiros participam em cada pool (comunhão parcial).
    const fatorColacao = heranca > 0 ? patrimonioAjustado / heranca : 1;
    const herancaComumAjustado     = herancaComumLiq      * fatorColacao;
    const herancaParticularAjustado = herancaParticularLiq * fatorColacao;

    // Mapa: herdeiroId → soma de todas as colações desse herdeiro (apenas elegíveis)
    const colacaoMap = new Map<string, number>();
    for (const c of colacoes) {
      colacaoMap.set(c.herdeiroId, (colacaoMap.get(c.herdeiroId) ?? 0) + c.valor);
    }

    // ── Testamento ────────────────────────────────────────────
    const itensTestamento: ItemTestamento[] = [];
    for (const item of espolio.itensTestamento ?? []) {
      if (!herdeiroEstaVivo(espolio, item.herdeiroId)) continue;
      itensTestamento.push({
        ...item,
        valor: calcularValorItemTestamento(item, espolio.bens),
      });
    }
    const temTestamento = itensTestamento.length > 0;
    const totalTestamento = itensTestamento.reduce((s, i) => s + i.valor, 0);
    // parteDisponivel agora usa patrimonioAjustado como base (colação eleva o teto do testamento)
    // Na sucessão colateral não há herdeiros necessários → legítima = 0 e parte disponível = 100%.
    const parteDisponivel = ehColateral ? heranca : heranca / 2;

    // Sem redução proporcional: valor real informado por item (excesso sinalizado como alerta).
    const testamentoMap = new Map<string, number>();
    for (const item of itensTestamento) {
      testamentoMap.set(item.herdeiroId, (testamentoMap.get(item.herdeiroId) ?? 0) + item.valor);
    }
    const totalTestamentoEfetivo = totalTestamento;

    // ── Quotas (porções da herança) ──────────────────────────
    // Base das quotas = patrimonioAjustado − totalTestamento (sem teto da parte disponível).
    // Piso defensivo em zero para dados importados onde testamento > base patrimonial.
    const herancaBase       = Math.max(0, patrimonioAjustado - totalTestamento);
    const reducaoRelativa   = patrimonioAjustado > 0 ? herancaBase / patrimonioAjustado : 0;
    const herancaComumBase  = herancaComumAjustado      * reducaoRelativa;
    const herancaParticBase = herancaParticularAjustado * reducaoRelativa;

    let narrativaColateral: string[] = [];
    let narrativaAscendentes: string[] = [];
    let quotasHeranca: QuotaHerdeiro[];

    if (ehColateral) {
      const colateral = this.calcularColateral(herdeiroValidos, espolio.herdeiros, herancaBase);
      quotasHeranca = colateral.quotas;
      narrativaColateral = colateral.narrativa;
    } else {
      // Verificar se é sucessão de ascendentes (sem descendentes)
      const temAscendente = herdeiroValidos.some(isAscendente);

      if (!temDescendente && temAscendente) {
        const asc = this.calcularAscendentesEConjuge(herdeiroValidos, herancaBase);
        quotasHeranca = asc.quotas;
        narrativaAscendentes = asc.narrativa;
      } else {
        quotasHeranca = this.calcularQuotas(
          herdeiroValidos, herancaBase, herancaComumBase, herancaParticBase,
          temConjuge, temDescendente, espolio.regimeBens, espolio.herdeiros
        );
      }
    }

    // Enrich quotas with common/particular split when not already set explicitly
    const totalBaseSplit = herancaComumBase + herancaParticBase;
    if (totalBaseSplit > 0) {
      for (const q of quotasHeranca) {
        if (q.valorHerancaComum === undefined) {
          q.valorHerancaComum = q.valor * (herancaComumBase / totalBaseSplit);
          q.valorHerancaParticular = q.valor * (herancaParticBase / totalBaseSplit);
        }
      }
    }

    // ── Agregação final: cônjuge recebe meação + herança; colação e ITCMD ──
    const regraItcmd = this.itcmdParametros.obterRegra(espolio.estadoItcmd);
    const semItcmd: ResultadoItcmd = { total: 0, faixas: [], efetivo: 0 };

    const quotas: QuotaHerdeiro[] = quotasHeranca.map(q => {
      const valorTestamento = testamentoMap.get(q.herdeiro.id) ?? 0;
      const valorColacao = colacaoMap.get(q.herdeiro.id) ?? 0;

      if (this.isConjuge(q.herdeiro) && temConjuge) {
        const valorHerancaTeorico = q.valor; // quota teórica do cônjuge sobre herancaBase
        const quotaTeorica = meacao + valorHerancaTeorico;
        const saldoFinal = quotaTeorica - valorColacao;
        const valorDevido = Math.max(0, -saldoFinal);
        const valorQuota = Math.max(0, saldoFinal);
        // ITCMD do cônjuge continua incidindo sobre a parcela hereditária recebida (meação é isenta).
        const valorHeranca = Math.max(0, valorQuota - meacao);
        const valorTotal   = valorQuota + valorTestamento;
        // ITCMD: base = herança líquida recebida + testamento; meação isenta
        const baseItcmd    = valorHeranca + valorTestamento;
        const ri = regraItcmd ? calcularItcmd(baseItcmd, regraItcmd) : semItcmd;
        // Ajustar split proporcionalmente à redução da herança por colação
        const herRatio = valorHerancaTeorico > 0 ? valorHeranca / valorHerancaTeorico : 0;
        return {
          ...q,
          valor: valorQuota,
          valorBruto: valorQuota, // sobrescrito em calcular() quando há dívidas
          percentual: totalBruto > 0 ? (valorTotal / totalBruto) * 100 : 0,
          meacao,
          valorHeranca,
          valorTestamento,
          valorTotal,
          imposto: ri.total,
          impostoEfetivo: ri.efetivo,
          impostoFaixas: ri.faixas,
          valorColacao,
          quotaTeorica,
          saldoFinal,
          valorDevido,
          valorReembolso: 0,
          valorHerancaComum: (q.valorHerancaComum ?? 0) * herRatio,
          valorHerancaParticular: (q.valorHerancaParticular ?? 0) * herRatio
        };
      }

      const quotaTeorica = q.valor;
      const saldoFinal = quotaTeorica - valorColacao;
      const valorDevido = Math.max(0, -saldoFinal);
      const valorLiquido = Math.max(0, saldoFinal);
      const valorTotal = valorLiquido + valorTestamento;
      // ITCMD: base = quota líquida (após colação) + testamento
      const ri = regraItcmd ? calcularItcmd(valorTotal, regraItcmd) : semItcmd;
      // Ajustar split proporcionalmente à redução por colação
      const liqRatio = quotaTeorica > 0 ? valorLiquido / quotaTeorica : 0;
      return {
        ...q,
        valor: valorLiquido,
        valorBruto: valorLiquido, // sobrescrito em calcular() quando há dívidas
        percentual: totalBruto > 0 ? (valorTotal / totalBruto) * 100 : 0,
        valorTestamento,
        valorTotal,
        imposto: ri.total,
        impostoEfetivo: ri.efetivo,
        impostoFaixas: ri.faixas,
        valorColacao,
        quotaTeorica,
        saldoFinal,
        valorDevido,
        valorReembolso: 0,
        valorHerancaComum: (q.valorHerancaComum ?? 0) * liqRatio,
        valorHerancaParticular: (q.valorHerancaParticular ?? 0) * liqRatio
      };
    });

    // Herdeiros que recebem testamento mas não participam das quotas hereditárias
    const quotaIds = new Set(quotas.map(q => q.herdeiro.id));
    for (const item of itensTestamento) {
      if (quotaIds.has(item.herdeiroId)) continue;
      const herdeiro = espolio.herdeiros.find(h => h.id === item.herdeiroId);
      if (!herdeiro) continue;
      const valorTestamento = testamentoMap.get(item.herdeiroId) ?? 0;
      const ri = regraItcmd ? calcularItcmd(valorTestamento, regraItcmd) : semItcmd;
      quotas.push({
        herdeiro,
        valor: 0,
        valorBruto: 0,
        percentual: totalBruto > 0 ? (valorTestamento / totalBruto) * 100 : 0,
        cotaDivida: 0,
        valorTestamento,
        valorTotal: valorTestamento,
        imposto: ri.total,
        impostoEfetivo: ri.efetivo,
        impostoFaixas: ri.faixas,
        valorColacao: 0,
        quotaTeorica: 0,
        saldoFinal: 0,
        valorDevido: 0,
        valorReembolso: 0
      });
    }

    return {
      totalComum,
      totalParticular,
      totalPatrimonio,
      totalDividas,
      totalReembolsos,
      meacao,
      heranca,
      patrimonioInventariavel,
      totalColacoes,
      patrimonioAjustado,
      legitima: ehColateral ? 0 : heranca / 2 + totalColacoes,
      parteDisponivel,
      testamentoDistribuido: totalTestamentoEfetivo,
      testamentoExcedente: totalTestamento > parteDisponivel,
      herancaComumLiq: herancaComumBase,
      herancaParticularLiq: herancaParticBase,
      estadoItcmd: espolio.estadoItcmd ?? null,
      quotas,
      herdeiroDesconsiderados,
      avisoDivergencia: vocacao.detalhesDesconsideracao.some(
        d => d.motivo !== 'colateral_ordem_posterior'
          && d.motivo !== 'filho_pre_morto_representado'
          && d.motivo !== 'ascendente_grau_posterior'
      ),
      temConjuge,
      ehColateral,
      narrativaColateral,
      narrativaAscendentes
    };
  }

  /**
   * Art. 1.832 CC: cônjuge tem direito ao mínimo de 25% da herança SOMENTE quando
   * concorre exclusivamente com descendentes comuns ao casal.
   * Se houver ao menos um descendente exclusivo do falecido (não comum), divide em partes iguais.
   * Netos representantes assumem o atributo `comum` do filho falecido que representam.
   */
  private todosDescendentesComuns(
    resolved: Array<{ herdeiro: Herdeiro; fator: number }>,
    todosHerdeiros: Herdeiro[]
  ): boolean {
    for (const { herdeiro } of resolved) {
      if (!this.obterComumPorRepresentacao(herdeiro, todosHerdeiros)) return false;
    }
    return true;
  }

  private resolverDescendentes(
    herdeiroValidos: Herdeiro[],
    todosHerdeiros: Herdeiro[]
  ): { resolved: Array<{ herdeiro: Herdeiro; fator: number }>; numEstirpes: number } {
    const filhosVivos = herdeiroValidos.filter(h => h.parentesco === 'Filho(a)');
    const stirpesFilho = todosHerdeiros
      .filter(h => h.parentesco === 'Filho(a)' && (h.falecido ?? false))
      .map(h => obterRepresentantesAtivosComFator(h.id, todosHerdeiros))
      .filter(representantes => representantes.length > 0);

    const numEstirpes = filhosVivos.length + stirpesFilho.length;

    if (numEstirpes === 0) {
      const stirpesNeto = todosHerdeiros
        .filter(h => h.parentesco === 'Neto(a)' && !h.ascendenteId && !h.representaId)
        .map(h =>
          (h.falecido ?? false)
            ? obterRepresentantesAtivosComFator(h.id, todosHerdeiros)
            : [{ herdeiro: h, fator: 1 }]
        )
        .filter(representantes => representantes.length > 0);

      return { resolved: stirpesNeto.flatMap(representantes => representantes), numEstirpes: stirpesNeto.length };
    }

    const resolved: Array<{ herdeiro: Herdeiro; fator: number }> = [];
    for (const f of filhosVivos) {
      resolved.push({ herdeiro: f, fator: 1 });
    }
    for (const representantes of stirpesFilho) {
      resolved.push(...representantes);
    }
    return { resolved, numEstirpes };
  }

  private calcularQuotas(
    herdeiroValidos: Herdeiro[],
    heranca: number,
    herancaComumLiq: number,
    herancaParticularLiq: number,
    temConjuge: boolean,
    temDescendente: boolean,
    regimeBens: string | null,
    todosHerdeiros: Herdeiro[] = []
  ): QuotaHerdeiro[] {

    if (regimeBens === 'comunhao_parcial' && temConjuge && temDescendente) {
      return this.calcularComunhaoParcialComDescendentes(
        herdeiroValidos, herancaComumLiq, herancaParticularLiq, todosHerdeiros
      );
    }

    if (regimeBens === 'comunhao_universal' && temConjuge && temDescendente) {
      return this.calcularComunhaoUniversalComDescendentes(herdeiroValidos, heranca, todosHerdeiros);
    }

    if (temDescendente) {
      const conjuge = herdeiroValidos.find(h => this.isConjuge(h));
      const { resolved, numEstirpes } = this.resolverDescendentes(herdeiroValidos, todosHerdeiros);

      let valorConjuge = 0;
      let valorPorEstirpe = 0;

      if (conjuge && numEstirpes > 0 && this.todosDescendentesComuns(resolved, todosHerdeiros)) {
        // Art. 1.832 CC: mínimo de 25% para o cônjuge quando todos os descendentes são comuns
        const quotaIgual = heranca / (numEstirpes + 1);
        const minimo25 = heranca * 0.25;
        if (quotaIgual >= minimo25) {
          // Divisão igualitária já respeita o mínimo
          valorConjuge = quotaIgual;
          valorPorEstirpe = quotaIgual;
        } else {
          // Cônjuge fica com 25%; restante dividido entre descendentes
          valorConjuge = minimo25;
          valorPorEstirpe = numEstirpes > 0 ? (heranca - minimo25) / numEstirpes : 0;
        }
      } else {
        // Descendente exclusivo presente ou sem cônjuge: divisão igualitária
        const numParticipantes = numEstirpes + (conjuge ? 1 : 0);
        valorPorEstirpe = numParticipantes > 0 ? heranca / numParticipantes : 0;
        valorConjuge = valorPorEstirpe;
      }

      const quotas: QuotaHerdeiro[] = resolved.map(({ herdeiro, fator }) => {
        const valor = valorPorEstirpe * fator;
        return { herdeiro, valor, valorBruto: valor, percentual: 0, cotaDivida: 0, valorTestamento: 0, valorTotal: 0, imposto: 0, impostoEfetivo: 0, impostoFaixas: [], valorColacao: 0, quotaTeorica: 0, saldoFinal: 0, valorDevido: 0, valorReembolso: 0 };
      });
      if (conjuge) {
        quotas.push({ herdeiro: conjuge, valor: valorConjuge, valorBruto: valorConjuge, percentual: 0, cotaDivida: 0, valorTestamento: 0, valorTotal: 0, imposto: 0, impostoEfetivo: 0, impostoFaixas: [], valorColacao: 0, quotaTeorica: 0, saldoFinal: 0, valorDevido: 0, valorReembolso: 0 });
      }
      return quotas;
    }

    const quantidade = herdeiroValidos.length;
    const valorPorHerdeiro = quantidade > 0 ? heranca / quantidade : 0;

    return herdeiroValidos.map(h => ({
      herdeiro: h,
      valor: valorPorHerdeiro,
      valorBruto: valorPorHerdeiro,
      percentual: 0,
      cotaDivida: 0,
      valorTestamento: 0, valorTotal: 0,
      imposto: 0, impostoEfetivo: 0, impostoFaixas: [],
      valorColacao: 0, quotaTeorica: 0, saldoFinal: 0, valorDevido: 0, valorReembolso: 0
    }));
  }

  private calcularComunhaoUniversalComDescendentes(
    herdeiroValidos: Herdeiro[],
    heranca: number,
    todosHerdeiros: Herdeiro[]
  ): QuotaHerdeiro[] {
    const conjuge = herdeiroValidos.find(h => this.isConjuge(h));
    const { resolved, numEstirpes } = this.resolverDescendentes(herdeiroValidos, todosHerdeiros);
    const valorPorEstirpe = numEstirpes > 0 ? heranca / numEstirpes : 0;

    const quotas: QuotaHerdeiro[] = resolved.map(({ herdeiro, fator }) => {
      const valor = valorPorEstirpe * fator;
      return { herdeiro, valor, valorBruto: valor, percentual: 0, cotaDivida: 0, valorTestamento: 0, valorTotal: 0, imposto: 0, impostoEfetivo: 0, impostoFaixas: [], valorColacao: 0, quotaTeorica: 0, saldoFinal: 0, valorDevido: 0, valorReembolso: 0 };
    });

    // Cônjuge: herança = 0; a agregação final adiciona a meação
    if (conjuge) {
      quotas.push({ herdeiro: conjuge, valor: 0, valorBruto: 0, percentual: 0, cotaDivida: 0, valorTestamento: 0, valorTotal: 0, imposto: 0, impostoEfetivo: 0, impostoFaixas: [], valorColacao: 0, quotaTeorica: 0, saldoFinal: 0, valorDevido: 0, valorReembolso: 0 });
    }

    return quotas;
  }

  private calcularComunhaoParcialComDescendentes(
    herdeiroValidos: Herdeiro[],
    herancaComumLiq: number,
    herancaParticularLiq: number,
    todosHerdeiros: Herdeiro[]
  ): QuotaHerdeiro[] {
    const conjuge = herdeiroValidos.find(h => this.isConjuge(h));
    const { resolved, numEstirpes } = this.resolverDescendentes(herdeiroValidos, todosHerdeiros);

    // Descendentes recebem parte dos bens comuns E parte dos particulares
    // Cônjuge recebe apenas parte dos bens particulares (não concorre nos comuns)
    const valorEstirpeComum = numEstirpes > 0 ? herancaComumLiq / numEstirpes : 0;

    // Art. 1.832 CC: cônjuge tem mínimo de 25% sobre herancaParticularLiq quando todos comuns
    let valorConjugeParticular = 0;
    let valorEstirpeParticular = 0;
    if (conjuge && numEstirpes > 0 && this.todosDescendentesComuns(resolved, todosHerdeiros)) {
      const quotaIgualParticular = herancaParticularLiq / (numEstirpes + 1);
      const minimo25Particular = herancaParticularLiq * 0.25;
      if (quotaIgualParticular >= minimo25Particular) {
        valorConjugeParticular = quotaIgualParticular;
        valorEstirpeParticular = quotaIgualParticular;
      } else {
        valorConjugeParticular = minimo25Particular;
        valorEstirpeParticular = numEstirpes > 0 ? (herancaParticularLiq - minimo25Particular) / numEstirpes : 0;
      }
    } else {
      const qtdParticipantesParticular = numEstirpes + (conjuge ? 1 : 0);
      const valorCadaParteParticular = qtdParticipantesParticular > 0
        ? herancaParticularLiq / qtdParticipantesParticular
        : 0;
      valorConjugeParticular = valorCadaParteParticular;
      valorEstirpeParticular = valorCadaParteParticular;
    }

    const quotas: QuotaHerdeiro[] = resolved.map(({ herdeiro, fator }) => {
      const valor = (valorEstirpeComum + valorEstirpeParticular) * fator;
      return { herdeiro, valor, valorBruto: valor, percentual: 0, cotaDivida: 0, valorTestamento: 0, valorTotal: 0, imposto: 0, impostoEfetivo: 0, impostoFaixas: [], valorColacao: 0, quotaTeorica: 0, saldoFinal: 0, valorDevido: 0, valorReembolso: 0, valorHerancaComum: valorEstirpeComum * fator, valorHerancaParticular: valorEstirpeParticular * fator };
    });

    if (conjuge) {
      quotas.push({
        herdeiro: conjuge,
        valor: valorConjugeParticular,
        valorBruto: valorConjugeParticular,
        percentual: 0,
        cotaDivida: 0,
        valorTestamento: 0, valorTotal: 0,
        imposto: 0, impostoEfetivo: 0, impostoFaixas: [],
        valorColacao: 0, quotaTeorica: 0, saldoFinal: 0, valorDevido: 0, valorReembolso: 0,
        valorHerancaComum: 0,
        valorHerancaParticular: valorConjugeParticular
      });
    }

    return quotas;
  }
}
