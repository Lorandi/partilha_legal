import { Component, EventEmitter, Input, Output } from '@angular/core';

type IconAction = 'edit' | 'download' | 'delete';
type IconActionVariant = 'default' | 'danger';

@Component({
  selector: 'app-icon-action-button',
  standalone: true,
  imports: [],
  template: `
    <button
      type="button"
      class="btn-icone btn-acao-item"
      [class.btn-icone-perigo]="variant === 'danger'"
      [class.btn-icone-bloqueado]="blocked"
      [attr.aria-label]="ariaLabel"
      (click)="clicked.emit($event)"
    >
      @switch (icon) {
        @case ('edit') {
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
        }
        @case ('download') {
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        }
        @case ('delete') {
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
        }
      }
      <span class="btn-tooltip">{{ tooltip }}</span>
    </button>
  `,
  styleUrls: ['./icon-action-button.css']
})
export class IconActionButtonComponent {
  @Input() icon: IconAction = 'edit';
  @Input() variant: IconActionVariant = 'default';
  @Input() tooltip = '';
  @Input() ariaLabel = '';
  @Input() blocked = false;
  @Output() clicked = new EventEmitter<MouseEvent>();
}
