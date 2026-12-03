import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import type { QuotaHerdeiro, ResultadoCalculo } from '../../domain/calculo/calculo.service';
import type { Espolio } from '../../domain/entities/espolio.types';
import { QuotasPieChartComponent } from './quotas-pie-chart.component';

function getPct(valor: number, base: number): number {
  return base > 0 ? (valor / base) * 100 : 0;
}

function getMassaHerancaSplit(resultado: ResultadoCalculo | null | undefined) {
  const comum = resultado?.herancaComumLiq ?? 0;
  const particular = resultado?.herancaParticularLiq ?? 0;
  return {
    comum,
    particular,
    total: comum + particular,
  };
}

export function getSaldoDisponivelResumo(resultado: ResultadoCalculo | null | undefined): number {
  return (resultado?.parteDisponivel ?? 0) - (resultado?.testamentoDistribuido ?? 0);
}

export function getMassaPartilhavelResumo(resultado: ResultadoCalculo | null | undefined): number {
  return getSaldoDisponivelResumo(resultado) + (resultado?.legitima ?? 0);
}

export function getMassaComumPctResumo(resultado: ResultadoCalculo | null | undefined): number {
  const split = getMassaHerancaSplit(resultado);
  return getPct(split.comum, split.total);
}

export function getMassaParticularPctResumo(resultado: ResultadoCalculo | null | undefined): number {
  const split = getMassaHerancaSplit(resultado);
  return getPct(split.particular, split.total);
}

export function getPctHerancaSobreMassaPartilhavelResumo(
  resultado: ResultadoCalculo | null | undefined,
  q: QuotaHerdeiro
): number {
  const massa = getMassaPartilhavelResumo(resultado);
  const heranca = q.meacao !== undefined
    ? (q.valorHeranca ?? 0) + q.valorTestamento
    : q.valor + q.valorTestamento;
  return getPct(heranca, massa);
}

export function getPctHerancaSobreComumResumo(
  resultado: ResultadoCalculo | null | undefined,
  q: QuotaHerdeiro
): number {
  return getPct(q.valorHerancaComum ?? 0, resultado?.herancaComumLiq ?? 0);
}

export function getPctHerancaSobreParticularResumo(
  resultado: ResultadoCalculo | null | undefined,
  q: QuotaHerdeiro
): number {
  return getPct(q.valorHerancaParticular ?? 0, resultado?.herancaParticularLiq ?? 0);
}

@Component({
  selector: 'app-quotas-tab',
  standalone: true,
  imports: [CurrencyPipe, DecimalPipe, QuotasPieChartComponent],
  templateUrl: './quotas-tab.component.html',
  styleUrls: ['../inventario-shared.css', './quotas-tab.component.css']
})
export class QuotasTabComponent {
  @Input({ required: true }) espolio!: Espolio;
  @Input() resultado!: ResultadoCalculo | null;

  @Output() ajustarTooltipResumo = new EventEmitter<MouseEvent>();
  @Output() resetTooltipResumo = new EventEmitter<MouseEvent>();

  getValorLiquidoCard(q: QuotaHerdeiro): number {
    return Math.max(0, q.valor + q.valorTestamento - q.valorDevido);
  }

  getPercentualLiquidoCard(q: QuotaHerdeiro): number {
    const gross = (this.resultado?.totalComum ?? 0) + (this.resultado?.totalParticular ?? 0);
    if (gross === 0) return 0;
    return (this.getValorLiquidoCard(q) / gross) * 100;
  }

  mostrarTooltipSemLegitimaColateral(): boolean {
    return !!this.resultado?.ehColateral;
  }

  getSaldoDisponivel(): number {
    return getSaldoDisponivelResumo(this.resultado);
  }

  getMassaPartilhavel(): number {
    return getMassaPartilhavelResumo(this.resultado);
  }

  getMassaComumPct(): number {
    return getMassaComumPctResumo(this.resultado);
  }

  getMassaParticularPct(): number {
    return getMassaParticularPctResumo(this.resultado);
  }

  getPctHerancaSobreMassaPartilhavel(q: QuotaHerdeiro): number {
    return getPctHerancaSobreMassaPartilhavelResumo(this.resultado, q);
  }

  getPctHerancaSobreComum(q: QuotaHerdeiro): number {
    return getPctHerancaSobreComumResumo(this.resultado, q);
  }

  getPctHerancaSobreParticular(q: QuotaHerdeiro): number {
    return getPctHerancaSobreParticularResumo(this.resultado, q);
  }
}
