import { Component, EventEmitter, Input, Output } from '@angular/core';
import type { Espolio, Herdeiro } from '../../domain/entities/espolio.types';
import { obterRepresentadoDiretoId } from '../../domain/calculo/representacao-utils';
import { IconActionButtonComponent } from '../../shared/icon-action-button.component';

@Component({
  selector: 'app-herdeiros-tab',
  standalone: true,
  imports: [IconActionButtonComponent],
  templateUrl: './herdeiros-tab.component.html',
  styleUrls: ['../inventario-shared.css', './herdeiros-tab.component.css']
})
export class HerdeirosTabComponent {
  @Input({ required: true }) espolio!: Espolio;

  @Output() adicionar = new EventEmitter<void>();
  @Output() editar = new EventEmitter<Herdeiro>();
  @Output() remover = new EventEmitter<string>();

  representaIdEfetivo(herdeiro: Herdeiro): string | null {
    return obterRepresentadoDiretoId(herdeiro, this.espolio.herdeiros);
  }

  nomeRepresentadoDireto(herdeiro: Herdeiro): string {
    const representaId = this.representaIdEfetivo(herdeiro);
    if (!representaId) return '';
    return this.espolio.herdeiros.find(h => h.id === representaId)?.nome ?? '';
  }

  nomeVinculoSalvo(herdeiro: Herdeiro): string {
    if (!herdeiro.representaId) return '';
    return this.espolio.herdeiros.find(h => h.id === herdeiro.representaId)?.nome ?? '';
  }
}
