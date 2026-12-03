import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { Component, Input, OnChanges } from '@angular/core';
import type { QuotaHerdeiro } from '../../domain/calculo/calculo.service';

interface Fatia {
  id: string;
  nome: string;
  pct: number;
  cor: string;
  valorPartilha: number;
  valorFinal: number;
  path: string;
  labelX: number;
  labelY: number;
  showLabel: boolean;
  anchorX: number;
  anchorY: number;
}

const CORES = [
  '#1e2a4a', '#b8954a', '#2563eb', '#15803d',
  '#dc2626', '#7c3aed', '#0891b2', '#d97706', '#6b7280',
];

const CX = 100, CY = 100, R_OUT = 92, R_IN = 50;
const FULL_CIRCLE_EPSILON = 1e-9;
const CURRENCY_DISPLAY_EPSILON = 0.005;
const TOOLTIP_OFFSET_X = 14;
const TOOLTIP_OFFSET_Y = 68;

function polar(deg: number, r: number): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180;
  return { x: CX + r * Math.sin(rad), y: CY - r * Math.cos(rad) };
}

function segPath(startDeg: number, endDeg: number): string {
  const p1 = polar(startDeg, R_OUT);
  const p2 = polar(endDeg, R_OUT);
  const p3 = polar(endDeg, R_IN);
  const p4 = polar(startDeg, R_IN);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  const f = (n: number) => n.toFixed(3);
  return [
    `M ${f(p1.x)} ${f(p1.y)}`,
    `A ${R_OUT} ${R_OUT} 0 ${large} 1 ${f(p2.x)} ${f(p2.y)}`,
    `L ${f(p3.x)} ${f(p3.y)}`,
    `A ${R_IN} ${R_IN} 0 ${large} 0 ${f(p4.x)} ${f(p4.y)}`,
    'Z',
  ].join(' ');
}

// SVG descarta arcos de 360° com pontos inicial/final idênticos; desenhe o anel em dois semicírculos.
function fullRing(): string {
  const top = polar(0, R_OUT);
  const bottom = polar(180, R_OUT);
  const topIn = polar(0, R_IN);
  const botIn = polar(180, R_IN);
  const f = (n: number) => n.toFixed(3);
  return [
    `M ${f(top.x)} ${f(top.y)}`,
    `A ${R_OUT} ${R_OUT} 0 1 1 ${f(bottom.x)} ${f(bottom.y)}`,
    `A ${R_OUT} ${R_OUT} 0 1 1 ${f(top.x)} ${f(top.y)}`,
    `M ${f(topIn.x)} ${f(topIn.y)}`,
    `A ${R_IN} ${R_IN} 0 1 0 ${f(botIn.x)} ${f(botIn.y)}`,
    `A ${R_IN} ${R_IN} 0 1 0 ${f(topIn.x)} ${f(topIn.y)}`,
    'Z',
  ].join(' ');
}

@Component({
  selector: 'app-quotas-pie-chart',
  standalone: true,
  imports: [CurrencyPipe, DecimalPipe],
  templateUrl: './quotas-pie-chart.component.html',
  styleUrl: './quotas-pie-chart.component.css',
})
export class QuotasPieChartComponent implements OnChanges {
  @Input({ required: true }) quotas!: QuotaHerdeiro[];

  fatias: Fatia[] = [];
  tooltipData: Fatia | null = null;
  tooltipX = 0;
  tooltipY = 0;
  activeFatiaId: string | null = null;

  private canUseHoverSync(): boolean {
    return typeof window !== 'undefined'
      && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  }

  setActiveFatia(fatia: Fatia, source: 'segment' | 'legend', event?: MouseEvent): void {
    if (!this.canUseHoverSync()) return;

    this.activeFatiaId = fatia.id;
    this.tooltipData = fatia;

    if (source === 'segment' && event) {
      this.moveTooltipFromPointer(event);
    } else if (source === 'legend') {
      this.moveTooltipToSliceAnchor(fatia);
    }
  }

  clearActiveFatia(): void {
    this.activeFatiaId = null;
    this.tooltipData = null;
  }

  isActive(fatia: Fatia): boolean {
    return this.activeFatiaId === fatia.id;
  }

  private moveTooltipFromPointer(event: MouseEvent): void {
    const rect = (event.target as SVGElement).ownerSVGElement!.getBoundingClientRect();
    this.tooltipX = event.clientX - rect.left + TOOLTIP_OFFSET_X;
    this.tooltipY = event.clientY - rect.top - TOOLTIP_OFFSET_Y;
  }

  private moveTooltipToSliceAnchor(fatia: Fatia): void {
    this.tooltipX = fatia.anchorX + TOOLTIP_OFFSET_X;
    this.tooltipY = fatia.anchorY - TOOLTIP_OFFSET_Y;
  }

  ngOnChanges(): void {
    if (!this.quotas?.length) {
      this.fatias = [];
      this.tooltipData = null;
      this.activeFatiaId = null;
      return;
    }

    const totalPartilha = this.quotas.reduce((acc, q) => acc + this.valorPartilha(q), 0);
    if (totalPartilha <= 0) {
      this.fatias = [];
      this.tooltipData = null;
      this.activeFatiaId = null;
      return;
    }

    let acum = 0;
    this.fatias = this.quotas.map((q, i) => {
      const valorPartilha = this.valorPartilha(q);
      const pct = (valorPartilha / totalPartilha) * 100;
      const startDeg = acum * 3.6;
      acum += pct;
      const endDeg = acum * 3.6;
      const midDeg = (startDeg + endDeg) / 2;
      const lp = polar(midDeg, (R_OUT + R_IN) / 2);
      const anchor = polar(midDeg, (R_OUT + R_IN) / 2);
      return {
        id: q.herdeiro.id,
        nome: q.herdeiro.nome,
        pct,
        cor: CORES[i % CORES.length],
        valorPartilha,
        valorFinal: this.valorFinal(q),
        path: endDeg - startDeg >= 360 - FULL_CIRCLE_EPSILON ? fullRing() : segPath(startDeg, endDeg),
        labelX: lp.x,
        labelY: lp.y + 4,
        showLabel: pct >= 8,
        anchorX: anchor.x,
        anchorY: anchor.y + 4,
      };
    });

    // Reconciliar estado ativo quando quotas mudam
    if (this.activeFatiaId) {
      const novaFatiaAtiva = this.fatias.find(f => f.id === this.activeFatiaId);
      if (novaFatiaAtiva) {
        this.tooltipData = novaFatiaAtiva;
        // Reposicionar tooltip com a nova ancora, pois a geometria da pizza pode ter mudado
        this.moveTooltipToSliceAnchor(novaFatiaAtiva);
      } else {
        this.clearActiveFatia();
      }
    }
  }

  onSegmentEnter(event: MouseEvent, f: Fatia): void {
    this.setActiveFatia(f, 'segment', event);
  }

  onSegmentMove(event: MouseEvent): void {
    if (this.tooltipData) this.moveTooltipFromPointer(event);
  }

  onSegmentLeave(): void {
    this.clearActiveFatia();
  }

  onLegendEnter(f: Fatia): void {
    this.setActiveFatia(f, 'legend');
  }

  onLegendLeave(): void {
    this.clearActiveFatia();
  }

  private valorPartilha(q: QuotaHerdeiro): number {
    return Math.max(0, q.valor + q.valorTestamento);
  }

  private valorFinal(q: QuotaHerdeiro): number {
    return Math.max(0, q.valor + q.valorTestamento - q.valorDevido);
  }

  shouldShowValorFinal(f: Fatia): boolean {
    return Math.abs(f.valorFinal - f.valorPartilha) > CURRENCY_DISPLAY_EPSILON;
  }
}
