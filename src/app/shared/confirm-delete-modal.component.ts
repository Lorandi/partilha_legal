import { Component, EventEmitter, Input, Output } from '@angular/core';

@Component({
  selector: 'app-confirm-delete-modal',
  standalone: true,
  template: `
    <div class="overlay" (click)="cancel()">
      <div class="modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
        <h2 class="modal-titulo">{{ titulo }}</h2>
        <p class="modal-mensagem">{{ mensagem }}</p>

        @if (detalhes.length > 0) {
          <ul class="modal-detalhes">
            @for (detalhe of detalhes; track $index) {
              <li>{{ detalhe }}</li>
            }
          </ul>
        }

        <div class="modal-acoes">
          <button class="btn-cancelar" type="button" (click)="cancel()">Cancelar</button>
          <button class="btn-excluir" type="button" (click)="confirm()">{{ textoBotaoConfirmar }}</button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .overlay {
      position: fixed;
      inset: 0;
      z-index: 1000;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(0, 0, 0, 0.45);
    }

    .modal {
      width: min(440px, 90%);
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 28px 32px;
      border-radius: 12px;
      background: #fff;
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2);
    }

    .modal-titulo {
      margin: 0;
      color: #1e2a4a;
      font-size: 1.15rem;
      font-weight: 700;
    }

    .modal-mensagem {
      margin: 0;
      color: #374151;
      font-size: 0.95rem;
      line-height: 1.5;
    }

    .modal-detalhes {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin: 0;
      padding-left: 20px;
      color: #6b7280;
      font-size: 0.88rem;
    }

    .modal-acoes {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      margin-top: 4px;
    }

    .btn-cancelar {
      padding: 8px 20px;
      border: 1px solid #d1d5db;
      border-radius: 6px;
      background: #fff;
      color: #374151;
      cursor: pointer;
      font-size: 0.9rem;
    }

    .btn-cancelar:hover {
      background: #f9fafb;
    }

    .btn-excluir {
      padding: 8px 20px;
      border: none;
      border-radius: 6px;
      background: #dc2626;
      color: #fff;
      cursor: pointer;
      font-size: 0.9rem;
      font-weight: 600;
    }

    .btn-excluir:hover {
      background: #b91c1c;
    }
  `]
})
export class ConfirmDeleteModalComponent {
  @Input() titulo = 'Confirmar exclusão';
  @Input() mensagem = 'Esta ação não pode ser desfeita.';
  @Input() detalhes: string[] = [];
  @Input() textoBotaoConfirmar = 'Excluir';

  @Output() confirmar = new EventEmitter<void>();
  @Output() cancelar = new EventEmitter<void>();

  confirm(): void {
    this.confirmar.emit();
  }

  cancel(): void {
    this.cancelar.emit();
  }
}
