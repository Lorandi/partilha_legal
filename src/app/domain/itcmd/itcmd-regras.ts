import { normalizarTipoRegraItcmd } from './itcmd-tipo';
import type { TipoRegraItcmd, TipoRegraItcmdLegado } from './itcmd-tipo';

/** Linha de detalhe do ITCMD por faixa — usada em tooltips de detalhamento do ITCMD. */
export interface ImpostoFaixa {
  aliquota: number;  // % da faixa
  parcela: number;   // base tributada nessa faixa (R$)
  valor: number;     // imposto desta faixa (R$)
}

export interface FaixaITCMD {
  limite: number | null;  // em unidades do indexador (ou R$ quando sem indexador); null = sem limite
  aliquota: number;       // em % (ex: 3 para 3%)
}

export interface RegraITCMD {
  tipo: TipoRegraItcmd;
  // flat                → alíquota única sobre o valor total
  // progressivo gradual → alíquota marginal por faixa (como IR): cada faixa tributa apenas a sua parcela
  // progressivo simples → alíquota da faixa em que o valor se enquadra aplica sobre o valor TOTAL
  aliquota?: number;        // apenas tipo 'flat'
  faixas?: FaixaITCMD[];   // apenas tipos 'progressivo gradual' e 'progressivo simples'
  indexador?: string;       // nome do indexador (ex: 'UPF-RS')
  valorIndexador?: number;  // valor atual em R$; omitido → limites já em R$
}

/** Tipo de entrada de calcularItcmd — aceita tipos canônicos e legados na borda de normalização. */
export type RegraITCMDEntrada = Omit<RegraITCMD, 'tipo'> & { tipo: TipoRegraItcmdLegado };

export interface ResultadoItcmd {
  total: number;
  faixas: ImpostoFaixa[];
  efetivo: number; // alíquota efetiva em %
}

/** Calcula ITCMD conforme o tipo da regra do estado. */
export function calcularItcmd(base: number, regra: RegraITCMDEntrada): ResultadoItcmd {
  if (base <= 0) return { total: 0, faixas: [], efetivo: 0 };

  const tipo = normalizarTipoRegraItcmd(regra.tipo);

  if (tipo === 'flat') {
    const aliquota = regra.aliquota ?? 0;
    const total = base * (aliquota / 100);
    return {
      total,
      faixas: [{ aliquota, parcela: base, valor: total }],
      efetivo: aliquota
    };
  }

  if (tipo === 'progressivo simples') {
    const mult = regra.valorIndexador ?? 1;
    let aliquotaAplicavel = 0;
    for (const faixa of regra.faixas!) {
      aliquotaAplicavel = faixa.aliquota;
      if (faixa.limite === null || base <= faixa.limite * mult) break;
    }
    const total = base * (aliquotaAplicavel / 100);
    return {
      total,
      faixas: [{ aliquota: aliquotaAplicavel, parcela: base, valor: total }],
      efetivo: aliquotaAplicavel
    };
  }

  // tipo === 'progressivo gradual': alíquota marginal por faixa (como IR)
  const mult = regra.valorIndexador ?? 1;
  let total = 0;
  let limiteAnterior = 0;
  const faixas: ImpostoFaixa[] = [];

  for (const faixa of regra.faixas!) {
    const limiteAtual = faixa.limite != null ? faixa.limite * mult : Infinity;
    if (base <= limiteAnterior) break;
    const parcela = Math.min(base, limiteAtual) - limiteAnterior;
    const valor = parcela * (faixa.aliquota / 100);
    faixas.push({ aliquota: faixa.aliquota, parcela, valor });
    total += valor;
    limiteAnterior = limiteAtual;
    if (faixa.limite === null) break;
  }

  return { total, faixas, efetivo: base > 0 ? (total / base) * 100 : 0 };
}
