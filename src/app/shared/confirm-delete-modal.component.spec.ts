import '@angular/compiler';
import { describe, it, expect, vi } from 'vitest';
import { ConfirmDeleteModalComponent } from './confirm-delete-modal.component';

describe('ConfirmDeleteModalComponent', () => {
  function make() {
    const comp = new ConfirmDeleteModalComponent();
    comp.titulo = 'Excluir herdeiro';
    comp.mensagem = 'Tem certeza?';
    comp.detalhes = [];
    return comp;
  }

  it('emite confirmar ao chamar confirm()', () => {
    const comp = make();
    const spy = vi.fn();
    comp.confirmar.subscribe(spy);

    comp.confirm();

    expect(spy).toHaveBeenCalledOnce();
  });

  it('emite cancelar ao chamar cancel()', () => {
    const comp = make();
    const spy = vi.fn();
    comp.cancelar.subscribe(spy);

    comp.cancel();

    expect(spy).toHaveBeenCalledOnce();
  });

  it('usa "Excluir" como textoBotaoConfirmar padrao', () => {
    const comp = new ConfirmDeleteModalComponent();
    expect(comp.textoBotaoConfirmar).toBe('Excluir');
  });

  it('usa defaults com acentuacao correta', () => {
    const comp = new ConfirmDeleteModalComponent();
    expect(comp.titulo).toBe('Confirmar exclusão');
    expect(comp.mensagem).toBe('Esta ação não pode ser desfeita.');
  });

  it('aceita array de detalhes', () => {
    const comp = make();
    comp.detalhes = ['1 colacao sera removida', '2 reembolsos serao removidos'];
    expect(comp.detalhes).toHaveLength(2);
  });
});
