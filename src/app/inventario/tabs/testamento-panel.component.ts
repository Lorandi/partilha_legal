import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import type { ResultadoCalculo } from '../../domain/calculo/calculo.service';
import type { Espolio, ItemTestamento } from '../../domain/entities/espolio.types';
import type { EditarTestamentoPayload } from '../inventario-tab.models';
import { IconActionButtonComponent } from '../../shared/icon-action-button.component';

@Component({
  selector: 'app-testamento-panel',
  standalone: true,
  imports: [CurrencyPipe, DecimalPipe, IconActionButtonComponent],
  templateUrl: './testamento-panel.component.html',
  styleUrls: ['../inventario-shared.css', './testamento-panel.component.css']
})
export class TestamentoPanelComponent {
  @Input({ required: true }) espolio!: Espolio;
  @Input() resultado: ResultadoCalculo | null = null;

  @Output() abrirTestamento = new EventEmitter<void>();
  @Output() editarTestamento = new EventEmitter<EditarTestamentoPayload>();
  @Output() removerTestamento = new EventEmitter<string>(); // emite item.id

  get itensTestamento(): ItemTestamento[] {
    return this.espolio?.itensTestamento ?? [];
  }

  get podeAdicionarTestamento(): boolean {
    const temHerdeiro = (this.espolio?.herdeiros ?? []).some(h => !(h.falecido ?? false));
    const temBem = (this.espolio?.bens ?? []).length > 0;
    return temHerdeiro && temBem;
  }

  getNomeHerdeiro(id: string): string {
    return this.espolio?.herdeiros.find(h => h.id === id)?.nome ?? '—';
  }

  getNomeBem(bemId: string | null | undefined): string {
    if (!bemId) return '—';
    return this.espolio?.bens.find(b => b.id === bemId)?.descricao ?? '—';
  }

  getPercentualSobreDisponivel(valor: number): number {
    const pd = this.resultado?.parteDisponivel ?? 0;
    return pd > 0 ? (valor / pd) * 100 : 0;
  }
}
