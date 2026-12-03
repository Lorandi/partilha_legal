import { CurrencyPipe } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import type { ResultadoCalculo } from '../../domain/calculo/calculo.service';
import type { Colacao, Divida, Espolio } from '../../domain/entities/espolio.types';
import type { EditarBemPayload, EditarTestamentoPayload } from '../inventario-tab.models';
import { IconActionButtonComponent } from '../../shared/icon-action-button.component';
import { TestamentoPanelComponent } from './testamento-panel.component';

@Component({
  selector: 'app-bens-tab',
  standalone: true,
  imports: [CurrencyPipe, IconActionButtonComponent, TestamentoPanelComponent],
  templateUrl: './bens-tab.component.html',
  styleUrls: ['../inventario-shared.css', './bens-tab.component.css']
})
export class BensTabComponent {
  @Input({ required: true }) espolio!: Espolio;
  @Input() resultado: ResultadoCalculo | null = null;

  @Output() adicionarBem = new EventEmitter<void>();
  @Output() editarBem = new EventEmitter<EditarBemPayload>();
  @Output() removerBem = new EventEmitter<string>();
  @Output() adicionarDivida = new EventEmitter<void>();
  @Output() editarDivida = new EventEmitter<Divida>();
  @Output() removerDivida = new EventEmitter<string>();
  @Output() adicionarColacao = new EventEmitter<void>();
  @Output() editarColacao = new EventEmitter<Colacao>();
  @Output() removerColacao = new EventEmitter<string>();
  @Output() abrirTestamento = new EventEmitter<void>();
  @Output() editarTestamento = new EventEmitter<EditarTestamentoPayload>();
  @Output() removerTestamento = new EventEmitter<string>();

  getNomeHerdeiro(id: string): string {
    return this.espolio.herdeiros.find(h => h.id === id)?.nome ?? '—';
  }

  calcularTotalBens(): number {
    return this.espolio.bens.reduce((acc, b) => acc + b.valor, 0);
  }

  calcularTotalDividas(): number {
    return (this.espolio.dividas ?? []).reduce((acc, d) => acc + d.valor, 0);
  }

  calcularTotalColacoes(): number {
    return (this.espolio.colacoes ?? []).reduce((acc, c) => acc + c.valor, 0);
  }
}
