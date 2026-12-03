import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import type { ResultadoCalculo } from '../../domain/calculo/calculo.service';
import type { Espolio } from '../../domain/entities/espolio.types';
import type { DivisaoTabHelpers, DragDivisaoPayload, EntidadeDivisao, RemoverItemPayload } from '../inventario-tab.models';
import { IconActionButtonComponent } from '../../shared/icon-action-button.component';

@Component({
  selector: 'app-divisao-tab',
  standalone: true,
  imports: [CurrencyPipe, DecimalPipe, IconActionButtonComponent],
  templateUrl: './divisao-tab.component.html',
  styleUrls: ['../inventario-shared.css', './divisao-tab.component.css']
})
export class DivisaoTabComponent {
  @Input({ required: true }) espolio!: Espolio;
  @Input() resultado!: ResultadoCalculo | null;
  @Input({ required: true }) helpers!: DivisaoTabHelpers;
  @Input({ required: true }) entidades!: EntidadeDivisao[];
  @Input() draggedBemId: string | null = null;
  @Input() dropTargetId: string | null = null;
  @Input({ required: true }) dividasZonaId!: string;

  @Output() sugerirDivisao = new EventEmitter<void>();
  @Output() resetarDivisao = new EventEmitter<void>();
  @Output() dragStart = new EventEmitter<{ event: DragEvent; payload: DragDivisaoPayload }>();
  @Output() dragEnd = new EventEmitter<void>();
  @Output() dragOver = new EventEmitter<{ event: DragEvent; targetId: string }>();
  @Output() dragLeave = new EventEmitter<{ event: DragEvent; targetId: string }>();
  @Output() dropHerdeiro = new EventEmitter<{ event: DragEvent; herdeiroId: string }>();
  @Output() abrirAtribuicaoPorClique = new EventEmitter<string>();
  @Output() removerItem = new EventEmitter<RemoverItemPayload>();
  @Output() editarAtribuicao = new EventEmitter<{ bemId: string; entidadeId: string; percentual: number }>();
}
