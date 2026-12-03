// @vitest-environment jsdom
import '@angular/compiler';
import { inject, Injector, ɵresolveComponentResources as resolveComponentResources } from '@angular/core';
import { getTestBed, TestBed, type ComponentFixture } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EspolioStateService } from '../application/espolio-state.service';
import type { Atribuicao, Espolio, Herdeiro } from '../domain/entities/espolio.types';
import type { ResultadoCalculo } from '../domain/calculo/calculo.service';
import { CalculoService } from '../domain/calculo/calculo.service';
import { ITCMD_PARAMETROS } from '../domain/itcmd/itcmd-parametros.port';
import { ItcmdParametrosRepository } from '../infrastructure/itcmd-parametros.repository';
import { CalcularPartilhaUseCase } from '../application/calcular-partilha/calcular-partilha.use-case';
import { DivisaoService } from '../application/divisao/divisao.service';
import { criarEspolio, colacao, filho, neto, sobrinho, tio, primo, conjuge, bemComum, bemParticular, divida, itemTestamento } from '../test-helpers';
import { ItcmdPorDivisaoService } from '../domain/itcmd/itcmd-por-divisao.service';
import type { ResultadoItcmdPorDivisao } from '../domain/itcmd/itcmd-por-divisao.service';
import { InventarioComponent } from './inventario.component';

type TestDragEvent = Pick<DragEvent, 'preventDefault'> & { dataTransfer: { getData(formato: string): string } | null };

const itcmdFake: ResultadoItcmdPorDivisao = { divisaoCompleta: true, herdeiros: [] };

function createActivatedRouteMock(params: Record<string, string | null> = {}): ActivatedRoute {
  return { snapshot: { queryParamMap: convertToParamMap(params) } } as ActivatedRoute;
}

describe('InventarioComponent', () => {
  let comp: InventarioComponent;
  let espolio: Espolio;
  let espolioService: Pick<
    EspolioStateService,
    | 'getAtual'
    | 'adicionarHerdeiro'
    | 'adicionarBem'
    | 'adicionarDivida'
    | 'adicionarColacao'
    | 'atualizarHerdeiro'
    | 'atualizarBem'
    | 'atualizarDivida'
    | 'atualizarColacao'
    | 'atualizarEspolio'
    | 'removerHerdeiro'
    | 'removerBem'
    | 'removerDivida'
    | 'removerColacao'
    | 'remover'
    | 'salvarTestamento'
    | 'salvarDivisao'
  >;
  let calcularPartilhaUseCase: Pick<CalcularPartilhaUseCase, 'executar'>;
  let divisaoService: DivisaoService;
  let itcmdPorDivisaoService: Pick<ItcmdPorDivisaoService, 'calcular'>;
  let router: Pick<Router, 'navigate'>;

  function criarComponente(rota: ActivatedRoute = createActivatedRouteMock()): InventarioComponent {
    return new InventarioComponent(
      new FormBuilder(),
      espolioService as EspolioStateService,
      divisaoService,
      calcularPartilhaUseCase as CalcularPartilhaUseCase,
      router as Router,
      rota,
      itcmdPorDivisaoService as ItcmdPorDivisaoService
    );
  }

  function eventoComAlvo(alvo: HTMLElement): MouseEvent {
    const evento = new MouseEvent('click');
    Object.defineProperty(evento, 'target', { value: alvo, configurable: true });
    return evento;
  }

  function definirAtribuicoes(lista: Atribuicao[]): void {
    if (comp.espolio) comp.espolio.atribuicoes = lista;
  }

  beforeEach(() => {
    espolio = criarEspolio({ herdeiros: [] });

    espolioService = {
      getAtual: vi.fn(() => espolio),
      adicionarHerdeiro: vi.fn(),
      adicionarBem: vi.fn(),
      adicionarDivida: vi.fn(),
      adicionarColacao: vi.fn(),
      atualizarHerdeiro: vi.fn(),
      atualizarBem: vi.fn(),
      atualizarDivida: vi.fn(),
      atualizarColacao: vi.fn(),
      atualizarEspolio: vi.fn(),
      removerHerdeiro: vi.fn(),
      removerBem: vi.fn(),
      removerDivida: vi.fn(),
      removerColacao: vi.fn(),
      remover: vi.fn(),
      salvarTestamento: vi.fn(),
      salvarDivisao: vi.fn()
    };

    calcularPartilhaUseCase = {
      executar: vi.fn(() => ({ resultado: {} as ResultadoCalculo, atribuicoes: [] }))
    };
    divisaoService = new DivisaoService();
    itcmdPorDivisaoService = { calcular: vi.fn(() => itcmdFake) };

    router = { navigate: vi.fn() };

    comp = criarComponente();
    comp.ngOnInit();
  });

  describe('abertura automatica do modal de edicao por query param', () => {
    it('abre o modal quando queryParamMap contem editar=dados e ha espolio', () => {
      const compQP = criarComponente(createActivatedRouteMock({ editar: 'dados' }));
      compQP.ngOnInit();

      expect(compQP.modalEdicaoAberto).toBe(true);
    });

    it('nao abre o modal quando queryParamMap nao contem editar=dados', () => {
      const compDefault = criarComponente();
      compDefault.ngOnInit();

      expect(compDefault.modalEdicaoAberto).toBe(false);
    });
  });

  describe('herdeirosFalecidos', () => {
    it('retorna qualquer herdeiro pre-morto, exceto conjuge e o herdeiro em edicao', () => {
      const falecido1 = filho('Ana', { id: 'h1', falecido: true });
      const falecido2: Herdeiro = { id: 'h2', nome: 'Jose', parentesco: 'Pai', falecido: true, ascendenteId: null, representaId: null };
      const conjugeFalecido: Herdeiro = { id: 'h4', nome: 'Maria', parentesco: 'Cônjuge/Companheiro(a)', falecido: true, ascendenteId: null, representaId: null, comum: true };
      const vivo = filho('Clara', { id: 'h3', falecido: false });
      comp.espolio = criarEspolio({ herdeiros: [falecido1, falecido2, vivo, conjugeFalecido] });
      comp.editandoHerdeiroId = 'h2';

      expect(comp.herdeirosFalecidos.map(h => h.id)).toEqual(['h1']);
    });
  });

  describe('exibirPreMorto', () => {
    it('oculta o checkbox antes de selecionar parentesco', () => {
      comp.formHerdeiro.patchValue({ parentesco: null });
      expect(comp.exibirPreMorto).toBe(false);
    });

    it('oculta o checkbox para Conjuge', () => {
      comp.formHerdeiro.patchValue({ parentesco: 'Cônjuge/Companheiro(a)' });
      expect(comp.exibirPreMorto).toBe(false);
    });

    it('mantem o checkbox para outros parentescos', () => {
      comp.formHerdeiro.patchValue({ parentesco: 'Outro' });
      expect(comp.exibirPreMorto).toBe(true);
    });
  });

  describe('ascendenteId', () => {
    beforeEach(() => {
      const filhoFalecido = filho('Mariana', { id: 'filho-1', falecido: true });
      const filhoVivo = filho('Carlos', { id: 'filho-2' });
      const irmaoFalecido: Herdeiro = { id: 'irmao-1', nome: 'Joao', parentesco: 'Irmão/Irmã', falecido: true, ascendenteId: null, representaId: null };
      comp.espolio = criarEspolio({ herdeiros: [filhoFalecido, filhoVivo, irmaoFalecido] });
    });

    it('exige ascendente para Neto(a)', () => {
      comp.formHerdeiro.patchValue({ parentesco: 'Neto(a)' });

      expect(comp.exibirAscendente).toBe(true);
      expect(comp.exibirRepresenta).toBe(false);
      expect(comp.formHerdeiro.get('ascendenteId')?.hasError('required')).toBe(true);
      expect(comp.opcoesAscendente.map(h => h.id)).toEqual(['filho-1', 'filho-2']);
    });

    it('exige ascendente para Sobrinho', () => {
      comp.formHerdeiro.patchValue({ parentesco: 'Sobrinho(a)' });

      expect(comp.exibirAscendente).toBe(true);
      expect(comp.formHerdeiro.get('ascendenteId')?.hasError('required')).toBe(true);
      expect(comp.opcoesAscendente.map(h => h.id)).toEqual(['irmao-1']);
    });

    it('mostra hint de representacao automatica quando ascendente esta pre-morto', () => {
      comp.formHerdeiro.patchValue({ parentesco: 'Neto(a)', ascendenteId: 'filho-1' });
      expect(comp.hintAscendente).toContain('automaticamente');
    });

    it('mostra hint sem representacao quando ascendente esta vivo', () => {
      comp.formHerdeiro.patchValue({ parentesco: 'Neto(a)', ascendenteId: 'filho-2' });
      expect(comp.hintAscendente).toContain('enquanto o ascendente estiver vivo');
    });
  });

  describe('exibirRepresenta', () => {
    beforeEach(() => {
      const paiFalecido = filho('Pai Falecido', { id: 'pf', falecido: true });
      const netoFalecido = neto('Jose', { id: 'n1', falecido: true, ascendenteId: 'pf', representaId: 'pf' });
      const sobrinhoFalecido = sobrinho('Paulo', { id: 's1', falecido: true, ascendenteId: 'irmao-1', representaId: 'irmao-1' });
      const irmaoFalecido: Herdeiro = { id: 'irmao-1', nome: 'Tio', parentesco: 'Irmão/Irmã', falecido: true, ascendenteId: null, representaId: null };
      const netoSemLinha = neto('Neto Sem Linha', { id: 'n2', falecido: true, ascendenteId: 'pf-vivo', representaId: null });
      const filhoVivo = filho('Pai Vivo', { id: 'pf-vivo', falecido: false });
      comp.espolio = criarEspolio({
        herdeiros: [paiFalecido, netoFalecido, sobrinhoFalecido, irmaoFalecido, netoSemLinha, filhoVivo]
      });
    });

    it('exibe apenas para Outro', () => {
      comp.formHerdeiro.patchValue({ parentesco: 'Outro' });
      expect(comp.exibirRepresenta).toBe(true);

      comp.formHerdeiro.patchValue({ parentesco: 'Neto(a)' });
      expect(comp.exibirRepresenta).toBe(false);
    });

    it('lista qualquer herdeiro como opção de vínculo para Outro', () => {
      expect(comp.opcoesVinculoOutro.map(h => h.id)).toEqual(['pf', 'n1', 's1', 'irmao-1', 'n2', 'pf-vivo']);
    });

    it('continua exibindo o campo para Outro mesmo sem opcoes', () => {
      comp.espolio = criarEspolio({ herdeiros: [] });
      comp.formHerdeiro.patchValue({ parentesco: 'Outro' });

      expect(comp.exibirRepresenta).toBe(true);
      expect(comp.opcoesVinculoOutro).toEqual([]);
      expect(comp.formHerdeiro.get('representaId')?.enabled).toBe(true);
    });

    it('habilita o controle representaId quando Outro tem opcoes', () => {
      comp.formHerdeiro.patchValue({ parentesco: 'Outro' });

      expect(comp.formHerdeiro.get('representaId')?.enabled).toBe(true);
    });

    it('não exige representaId para Outro', () => {
      comp.formHerdeiro.patchValue({ parentesco: 'Outro' });

      expect(comp.formHerdeiro.get('representaId')?.hasError('required')).toBe(false);
    });
  });

  describe('editarHerdeiro', () => {
    it('preenche ascendenteId para neto legado salvo apenas com representaId', () => {
      const h = neto('Marina', { id: 'h1', falecido: true, ascendenteId: null, representaId: 'ref-1' });

      comp.editarHerdeiro(h);

      expect(comp.formHerdeiro.get('falecido')?.value).toBe(true);
      expect(comp.formHerdeiro.get('ascendenteId')?.value).toBe('ref-1');
      expect(comp.formHerdeiro.get('representaId')?.value).toBe('ref-1');
    });

    it('preenche natureza ao editar irmão', () => {
      const h: Herdeiro = {
        id: 'h-irmao',
        nome: 'Carlos',
        parentesco: 'Irmão/Irmã',
        falecido: false,
        ascendenteId: null,
        representaId: null,
        natureza: 'UNILATERAL'
      };

      comp.editarHerdeiro(h);

      expect(comp.formHerdeiro.get('natureza')?.value).toBe('UNILATERAL');
    });
  });

  describe('onSubmitHerdeiro', () => {
    it('envia ascendenteId e representaId automatico ao adicionar Neto(a) com ascendente pre-morto', () => {
      const ascendente = filho('Mariana', { id: 'filho-1', falecido: true });
      comp.espolio = criarEspolio({ herdeiros: [ascendente] });

      comp.formHerdeiro.setValue({
        nome: 'Jose',
        parentesco: 'Neto(a)',
        ascendenteId: 'filho-1',
        representaId: null,
        comum: true,
        falecido: false,
        natureza: null
      });

      comp.onSubmitHerdeiro();

      expect(espolioService.adicionarHerdeiro).toHaveBeenCalledWith(
        'Jose',
        'Neto(a)',
        false,
        'filho-1',
        'filho-1',
        true,
        undefined
      );
    });

    it('envia ascendenteId sem representaId automatico ao adicionar Neto(a) com ascendente vivo', () => {
      const ascendente = filho('Mariana', { id: 'filho-1', falecido: false });
      comp.espolio = criarEspolio({ herdeiros: [ascendente] });

      comp.formHerdeiro.setValue({
        nome: 'Jose',
        parentesco: 'Neto(a)',
        ascendenteId: 'filho-1',
        representaId: null,
        comum: true,
        falecido: false,
        natureza: null
      });

      comp.onSubmitHerdeiro();

      expect(espolioService.adicionarHerdeiro).toHaveBeenCalledWith(
        'Jose',
        'Neto(a)',
        false,
        'filho-1',
        null,
        true,
        undefined
      );
    });

    it('envia representaId manual ao adicionar Outro', () => {
      const paiFalecido = filho('Pai Falecido', { id: 'pf', falecido: true });
      const netoFalecido = neto('Jose', { id: 'n1', falecido: true, ascendenteId: 'pf', representaId: 'pf' });
      comp.espolio = criarEspolio({ herdeiros: [paiFalecido, netoFalecido] });

      comp.formHerdeiro.setValue({
        nome: 'Rodrigo',
        parentesco: 'Outro',
        ascendenteId: null,
        representaId: 'n1',
        comum: true,
        falecido: false,
        natureza: null
      });

      comp.onSubmitHerdeiro();

      expect(espolioService.adicionarHerdeiro).toHaveBeenCalledWith(
        'Rodrigo',
        'Outro',
        false,
        null,
        'n1',
        true,
        undefined
      );
    });

    it('permite salvar Outro sem representaId', () => {
      comp.espolio = criarEspolio({ herdeiros: [filho('Ana', { id: 'h1' })] });

      comp.formHerdeiro.setValue({
        nome: 'Rodrigo',
        parentesco: 'Outro',
        ascendenteId: null,
        representaId: null,
        comum: true,
        falecido: false,
        natureza: null
      });

      comp.onSubmitHerdeiro();

      expect(espolioService.adicionarHerdeiro).toHaveBeenCalledWith(
        'Rodrigo',
        'Outro',
        false,
        null,
        null,
        true,
        undefined
      );
    });

    it('permite vincular Outro a qualquer herdeiro', () => {
      const filhoVivo = filho('Ana', { id: 'h1', falecido: false });
      comp.espolio = criarEspolio({ herdeiros: [filhoVivo] });

      comp.formHerdeiro.setValue({
        nome: 'Rodrigo',
        parentesco: 'Outro',
        ascendenteId: null,
        representaId: 'h1',
        comum: true,
        falecido: false,
        natureza: null
      });

      comp.onSubmitHerdeiro();

      expect(espolioService.adicionarHerdeiro).toHaveBeenCalledWith(
        'Rodrigo',
        'Outro',
        false,
        null,
        'h1',
        true,
        undefined
      );
    });

    it('limpa ascendenteId e representaId ao editar parentesco sem representacao', () => {
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1', falecido: false, ascendenteId: 'legacy-parent', representaId: 'legacy-parent', comum: false })]
      });
      comp.editandoHerdeiroId = 'h1';
      comp.formHerdeiro.setValue({
        nome: 'Ana',
        parentesco: 'Filho(a)',
        ascendenteId: null,
        representaId: null,
        comum: false,
        falecido: true,
        natureza: null
      });

      comp.onSubmitHerdeiro();

      expect(espolioService.atualizarHerdeiro).toHaveBeenCalledWith(
        'h1',
        'Ana',
        'Filho(a)',
        true,
        null,
        null,
        false,
        undefined
      );
    });

    it('forca falecido=false ao salvar conjuge', () => {
      comp.formHerdeiro.setValue({
        nome: 'Maria',
        parentesco: 'Cônjuge/Companheiro(a)',
        ascendenteId: null,
        representaId: null,
        comum: true,
        falecido: true,
        natureza: null
      });

      comp.onSubmitHerdeiro();

      expect(espolioService.adicionarHerdeiro).toHaveBeenCalledWith(
        'Maria',
        'Cônjuge/Companheiro(a)',
        false,
        null,
        null,
        true,
        undefined
      );
    });

    it('envia natureza ao adicionar irmão e assume bilateral por padrão', () => {
      comp.formHerdeiro.patchValue({ parentesco: 'Irmão/Irmã' });
      expect(comp.formHerdeiro.get('natureza')?.value).toBe('BILATERAL');

      comp.formHerdeiro.setValue({
        nome: 'Carlos',
        parentesco: 'Irmão/Irmã',
        ascendenteId: null,
        representaId: null,
        comum: true,
        falecido: false,
        natureza: 'UNILATERAL'
      });

      comp.onSubmitHerdeiro();

      expect(espolioService.adicionarHerdeiro).toHaveBeenCalledWith(
        'Carlos',
        'Irmão/Irmã',
        false,
        null,
        null,
        true,
        'UNILATERAL'
      );
    });
  });

  describe('reset do modal', () => {
    it('reinicia falecido como false ao abrir e fechar o modal', () => {
      comp.formHerdeiro.patchValue({ falecido: true, comum: false, natureza: 'UNILATERAL' });

      comp.abrirModalHerdeiro();
      expect(comp.formHerdeiro.get('falecido')?.value).toBe(false);
      expect(comp.formHerdeiro.get('comum')?.value).toBe(true);
      expect(comp.formHerdeiro.get('natureza')?.value).toBeNull();

      comp.formHerdeiro.patchValue({ falecido: true, comum: false, natureza: 'UNILATERAL' });
      comp.fecharModalHerdeiro();
      expect(comp.formHerdeiro.get('falecido')?.value).toBe(false);
      expect(comp.formHerdeiro.get('comum')?.value).toBe(true);
      expect(comp.formHerdeiro.get('natureza')?.value).toBeNull();
    });
  });

  describe('elegibilidade de vivos para testamento e reembolso', () => {
    it('exclui pre-morto da lista de herdeirosDisponiveisTestamento', () => {
      const vivo = filho('Ana', { id: 'h1', falecido: false });
      const premorto = filho('Bruno', { id: 'h2', falecido: true });
      comp.espolio = criarEspolio({ herdeiros: [vivo, premorto], itensTestamento: [] });

      expect(comp.herdeirosDisponiveisTestamento.map(h => h.id)).toEqual(['h1']);
    });

  });

  describe('confirmacao de exclusao', () => {
    beforeEach(() => {
      espolio = criarEspolio({
        herdeiros: [
          filho('Ana', { id: 'h1' }),
          filho('Bruno', { id: 'h2' }),
          filho('Carla', { id: 'h3', ascendenteId: 'h1', representaId: 'h1' })
        ],
        colacoes: [
          { id: 'c1', herdeiroId: 'h1', descricao: 'Doacao', valor: 1_000 }
        ],
        itensTestamento: [
          { herdeiroId: 'h1', valor: 2_000 }
        ],
        bens: [
          { id: 'b1', descricao: 'Apartamento', tipo: 'Imovel', valor: 100_000, natureza: 'particular' }
        ],
        dividas: [
          { id: 'd1', descricao: 'Emprestimo', valor: 1_000 }
        ]
      });
      comp.espolio = espolio;
      vi.clearAllMocks();
      vi.mocked(espolioService.getAtual).mockReturnValue(espolio);
    });

    it('solicitarRemoverHerdeiro popula confirmacaoExclusao com tipo herdeiro', () => {
      comp.solicitarRemoverHerdeiro('h1');

      expect(comp.confirmacaoExclusao).not.toBeNull();
      expect(comp.confirmacaoExclusao?.tipo).toBe('herdeiro');
    });

    it('solicitarRemoverHerdeiro inclui detalhes de cascade no modal', () => {
      comp.solicitarRemoverHerdeiro('h1');

      const detalhes = (comp.confirmacaoExclusao?.detalhes ?? []).map(s =>
        s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      );
      expect(detalhes.some(s => s.includes('colacao'))).toBe(true);
      expect(detalhes.some(s => s.includes('testamento'))).toBe(true);
      expect(detalhes.some(s => s.includes('removido'))).toBe(true);
      expect(detalhes.some(s => s.includes('carla'))).toBe(true);
    });

    it('solicitarRemoverHerdeiro inclui dependentes ligados por representaId legado', () => {
      comp.espolio = criarEspolio({
        herdeiros: [
          { id: 'irmao-1', nome: 'Carlos', parentesco: 'Irmão/Irmã', falecido: true, ascendenteId: null, representaId: null },
          { id: 'sob-1', nome: 'Pedro', parentesco: 'Sobrinho(a)', falecido: true, ascendenteId: null, representaId: 'irmao-1', comum: true },
          { id: 'out-1', nome: 'Maria', parentesco: 'Outro', falecido: false, ascendenteId: null, representaId: 'sob-1' }
        ]
      });

      comp.solicitarRemoverHerdeiro('irmao-1');

      const detalhes = (comp.confirmacaoExclusao?.detalhes ?? []).join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      expect(detalhes).toContain('pedro');
      expect(detalhes).toContain('maria');
    });

    it('confirmacao de cascata conta colacao e testamento que pertencem somente ao descendente removido', () => {
      const pai = filho('Pai', { id: 'pai-1', falecido: true });
      const netoVinculado = neto('Neto Vinculado', { id: 'neto-1', ascendenteId: 'pai-1' });
      comp.espolio = criarEspolio({
        herdeiros: [pai, netoVinculado],
        colacoes: [{ id: 'c-neto', herdeiroId: 'neto-1', descricao: 'Doacao', valor: 100 }],
        itensTestamento: [{ id: 't-neto', herdeiroId: 'neto-1', modo: 'valor', valor: 50 }]
      });

      comp.solicitarRemoverHerdeiro('pai-1');

      const detalhes = (comp.confirmacaoExclusao?.detalhes ?? []).map(s =>
        s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      );
      expect(detalhes).toHaveLength(3);
      expect(detalhes.some(s => s.includes('neto vinculado'))).toBe(true);
      expect(detalhes.some(s => s.includes('1 colacao'))).toBe(true);
      expect(detalhes.some(s => s.includes('item de testamento'))).toBe(true);
      expect(espolioService.removerHerdeiro).not.toHaveBeenCalled();

      comp.confirmarExclusao();
      expect(espolioService.removerHerdeiro).toHaveBeenCalledWith('pai-1');
    });

    it('solicitarRemoverBem popula confirmacaoExclusao com tipo bem', () => {
      comp.solicitarRemoverBem('b1');
      expect(comp.confirmacaoExclusao?.tipo).toBe('bem');
    });

    it('solicitarRemoverDivida popula confirmacaoExclusao com tipo divida', () => {
      comp.solicitarRemoverDivida('d1');
      expect(comp.confirmacaoExclusao?.tipo).toBe('divida');
    });

    it('solicitarRemoverColacao popula confirmacaoExclusao com tipo colacao', () => {
      comp.solicitarRemoverColacao('c1');
      expect(comp.confirmacaoExclusao?.tipo).toBe('colacao');
    });

    it('solicitarRemoverItemTestamento popula confirmacaoExclusao com tipo testamento', () => {
      comp.solicitarRemoverItemTestamento('h1');
      expect(comp.confirmacaoExclusao?.tipo).toBe('testamento');
    });

    it('solicitarRemoverItemTestamento ignora herdeiroId sem item de testamento', () => {
      comp.solicitarRemoverItemTestamento('h2');
      expect(comp.confirmacaoExclusao).toBeNull();
    });

    it('confirmarExclusao executa removerHerdeiro e limpa estado', () => {
      comp.solicitarRemoverHerdeiro('h1');

      comp.confirmarExclusao();

      expect(espolioService.removerHerdeiro).toHaveBeenCalledWith('h1');
      expect(comp.confirmacaoExclusao).toBeNull();
    });

    it('confirmarExclusao executa removerBem', () => {
      comp.solicitarRemoverBem('b1');

      comp.confirmarExclusao();

      expect(espolioService.removerBem).toHaveBeenCalledWith('b1');
    });

    it('cancelarExclusao limpa estado sem chamar nenhum servico', () => {
      comp.solicitarRemoverHerdeiro('h1');

      comp.cancelarExclusao();

      expect(comp.confirmacaoExclusao).toBeNull();
      expect(espolioService.removerHerdeiro).not.toHaveBeenCalled();
      expect(espolioService.removerBem).not.toHaveBeenCalled();
      expect(espolioService.removerDivida).not.toHaveBeenCalled();
      expect(espolioService.removerColacao).not.toHaveBeenCalled();
      expect(espolioService.salvarTestamento).not.toHaveBeenCalled();
    });

    it('onEsc fecha primeiro a confirmacao de exclusao', () => {
      comp.solicitarRemoverHerdeiro('h1');
      comp.modalBemAberto = true;

      comp.onEsc();

      expect(comp.confirmacaoExclusao).toBeNull();
      expect(comp.modalBemAberto).toBe(true);
    });
  });

  describe('cadastro de Tio e Primo', () => {
    it('inclui Tio e Primo na lista de parentescos', () => {
      expect(comp.parentescos).toContain('Tio(a)');
      expect(comp.parentescos).toContain('Primo(a)');
    });

    it('Avô/Avó continua disponivel como opcao de parentesco', () => {
      expect(comp.parentescos).toContain('Avô/Avó');
    });

    it('não exibe ascendente para Tio', () => {
      comp.formHerdeiro.patchValue({ parentesco: 'Tio(a)' });
      expect(comp.exibirAscendente).toBe(false);
    });

    it('não exibe ascendente para Primo', () => {
      comp.formHerdeiro.patchValue({ parentesco: 'Primo(a)' });
      expect(comp.exibirAscendente).toBe(false);
    });

    it('não exibe representaId para Tio', () => {
      comp.formHerdeiro.patchValue({ parentesco: 'Tio(a)' });
      expect(comp.exibirRepresenta).toBe(false);
    });

    it('não exibe representaId para Primo', () => {
      comp.formHerdeiro.patchValue({ parentesco: 'Primo(a)' });
      expect(comp.exibirRepresenta).toBe(false);
    });

    it('salva Tio sem ascendenteId e sem representaId', () => {
      comp.formHerdeiro.setValue({
        nome: 'Carlos', parentesco: 'Tio(a)',
        ascendenteId: null, representaId: null,
        comum: true, falecido: false, natureza: null
      });
      comp.onSubmitHerdeiro();

      expect(espolioService.adicionarHerdeiro).toHaveBeenCalledWith(
        'Carlos', 'Tio(a)', false, null, null, true, undefined
      );
    });

    it('salva Primo sem ascendenteId e sem representaId', () => {
      comp.formHerdeiro.setValue({
        nome: 'Lia', parentesco: 'Primo(a)',
        ascendenteId: null, representaId: null,
        comum: true, falecido: false, natureza: null
      });
      comp.onSubmitHerdeiro();

      expect(espolioService.adicionarHerdeiro).toHaveBeenCalledWith(
        'Lia', 'Primo(a)', false, null, null, true, undefined
      );
    });
  });

  describe('persistencia numerica com mascara monetaria', () => {
    type FormWithSetValue = { setValue(value: unknown): void };

    function prepararHerdeiroAna(opts?: { comItensTestamento?: boolean }): void {
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' })],
        ...(opts?.comItensTestamento ? { itensTestamento: [] } : {})
      });
    }

    function prepararHerdeiroAnaComBem(opts?: { comItensTestamento?: boolean }): void {
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' })],
        bens: [{ ...bemComum(200_000), id: 'b1' }],
        ...(opts?.comItensTestamento ? { itensTestamento: [] } : {})
      });
    }

    function expectPersistenciaMonetaria(params: {
      form: FormWithSetValue;
      valorFormulario: Record<string, unknown>;
      submit: () => void;
      assertCalledWith: () => void;
      arrange?: () => void;
    }): void {
      params.arrange?.();
      params.form.setValue(params.valorFormulario);
      params.submit();
      params.assertCalledWith();
    }

    it('salva bem com valor numerico', () => {
      expectPersistenciaMonetaria({
        form: comp.formBem,
        valorFormulario: {
          descricao: 'Apartamento',
          tipo: 'Imóvel',
          valor: 12.34,
          natureza: 'particular',
          ufItcmd: null
        },
        submit: () => comp.onSubmitBem(),
        assertCalledWith: () => {
          expect(espolioService.adicionarBem).toHaveBeenCalledWith('Apartamento', 'Imóvel', 12.34, 'particular', null);
        }
      });
    });

    it('salva divida com valor numerico', () => {
      expectPersistenciaMonetaria({
        form: comp.formDivida,
        valorFormulario: {
          descricao: 'Débitos fiscais',
          valor: 12.34
        },
        submit: () => comp.onSubmitDivida(),
        assertCalledWith: () => {
          expect(espolioService.adicionarDivida).toHaveBeenCalledWith('Débitos fiscais', 12.34);
        }
      });
    });

    it('salva colacao com valor numerico', () => {
      expectPersistenciaMonetaria({
        arrange: () => prepararHerdeiroAna(),
        form: comp.formColacao,
        valorFormulario: {
          herdeiroId: 'h1',
          descricao: 'Doação',
          valor: 12.34
        },
        submit: () => comp.onSubmitColacao(),
        assertCalledWith: () => {
          expect(espolioService.adicionarColacao).toHaveBeenCalledWith('h1', 'Doação', 12.34);
        }
      });
    });

    it('salva testamento com valor numerico', () => {
      expectPersistenciaMonetaria({
        arrange: () => prepararHerdeiroAna({ comItensTestamento: true }),
        form: comp.formTestamento,
        valorFormulario: {
          herdeiroId: 'h1',
          bemId: '',
          modo: 'valor',
          percentualBem: null,
          valor: 12.34
        },
        submit: () => comp.onSubmitTestamento(),
        assertCalledWith: () => {
          expect(espolioService.salvarTestamento).toHaveBeenCalledWith(
            expect.arrayContaining([expect.objectContaining({ herdeiroId: 'h1', valor: 12.34 })])
          );
        }
      });
    });

    it('ao informar valor no testamento calcula percentual do bem com 6 casas decimais', () => {
      prepararHerdeiroAnaComBem();
      comp.formTestamento.patchValue({
        herdeiroId: 'h1',
        bemId: 'b1',
        modo: 'valor',
        percentualBem: null,
        valor: 12_345.67
      });

      comp.onTestamentoValorChange();

      expect(comp.formTestamento.get('percentualBem')?.value).toBe(6.172835);
    });

    it('salva percentualBem calculado tambem no modo valor quando houver bem vinculado', () => {
      prepararHerdeiroAnaComBem({ comItensTestamento: true });
      comp.formTestamento.patchValue({
        herdeiroId: 'h1',
        bemId: 'b1',
        modo: 'valor',
        percentualBem: null,
        valor: 12_345.67
      });

      comp.onTestamentoValorChange();
      comp.onSubmitTestamento();

      expect(espolioService.salvarTestamento).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            herdeiroId: 'h1',
            bemId: 'b1',
            modo: 'valor',
            valor: 12_345.67,
            percentualBem: 6.172835
          })
        ])
      );
    });

    it('onSubmitTestamento nao persiste quando percentualBem excede saldo disponivel do bem', () => {
      const bob = filho('Bob', { id: 'h2' });
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' }), bob],
        bens: [{ ...bemComum(100_000), id: 'b1' }],
        itensTestamento: [],
      });
      definirAtribuicoes([
        { bemId: 'b1', herdeiroId: 'h2', percentual: 70, origem: 'TESTAMENTO' as const, itemTestamentoId: 'outro-item' },
      ]);
      comp.formTestamento.setValue({
        herdeiroId: 'h1',
        bemId: 'b1',
        modo: 'percentual',
        percentualBem: 90,
        valor: 90_000,
      });

      comp.onSubmitTestamento();

      expect(espolioService.salvarTestamento).not.toHaveBeenCalled();
      expect(comp.erroTestamentoSaldo).toBeTruthy();
    });

    it('onSubmitTestamento nao persiste quando valor em modo valor deriva percentual acima do saldo', () => {
      const bob = filho('Bob', { id: 'h2' });
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' }), bob],
        bens: [{ ...bemComum(100_000), id: 'b1' }],
        itensTestamento: [],
      });
      definirAtribuicoes([
        { bemId: 'b1', herdeiroId: 'h2', percentual: 70, origem: 'TESTAMENTO' as const, itemTestamentoId: 'outro-item' },
      ]);
      // modo 'valor': percentualBem calculado automaticamente por onTestamentoValorChange
      comp.formTestamento.setValue({
        herdeiroId: 'h1',
        bemId: 'b1',
        modo: 'valor',
        percentualBem: 90,
        valor: 90_000,
      });

      comp.onSubmitTestamento();

      expect(espolioService.salvarTestamento).not.toHaveBeenCalled();
      expect(comp.erroTestamentoSaldo).toBeTruthy();
    });

    it('erroTestamentoSaldo e limpo ao alterar percentual e permite salvar sem fechar o modal', () => {
      const bob = filho('Bob', { id: 'h2' });
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' }), bob],
        bens: [{ ...bemComum(100_000), id: 'b1' }],
        itensTestamento: [],
      });
      definirAtribuicoes([
        { bemId: 'b1', herdeiroId: 'h2', percentual: 70, origem: 'TESTAMENTO' as const, itemTestamentoId: 'outro-item' },
      ]);
      // Primeiro submit: percentual excede saldo → erro
      comp.formTestamento.setValue({ herdeiroId: 'h1', bemId: 'b1', modo: 'percentual', percentualBem: 90, valor: 90_000 });
      comp.onSubmitTestamento();
      expect(comp.erroTestamentoSaldo).toBeTruthy();

      // Usuário corrige percentual → erro deve ser limpo imediatamente
      comp.formTestamento.patchValue({ percentualBem: 20 });
      comp.onTestamentoPercentualBemChange();
      expect(comp.erroTestamentoSaldo).toBeNull();

      // Segundo submit: percentual dentro do saldo → deve persistir
      comp.onSubmitTestamento();
      expect(espolioService.salvarTestamento).toHaveBeenCalled();
    });

    it('erroTestamentoSaldo e limpo ao alterar valor e permite salvar sem fechar o modal', () => {
      const bob = filho('Bob', { id: 'h2' });
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' }), bob],
        bens: [{ ...bemComum(100_000), id: 'b1' }],
        itensTestamento: [],
      });
      definirAtribuicoes([
        { bemId: 'b1', herdeiroId: 'h2', percentual: 70, origem: 'TESTAMENTO' as const, itemTestamentoId: 'outro-item' },
      ]);
      // Primeiro submit: valor excede saldo → erro
      comp.formTestamento.setValue({ herdeiroId: 'h1', bemId: 'b1', modo: 'valor', percentualBem: 90, valor: 90_000 });
      comp.onSubmitTestamento();
      expect(comp.erroTestamentoSaldo).toBeTruthy();

      // Usuário corrige valor → erro deve ser limpo imediatamente
      comp.formTestamento.patchValue({ valor: 20_000 });
      comp.onTestamentoValorChange();
      expect(comp.erroTestamentoSaldo).toBeNull();

      // Segundo submit: valor dentro do saldo → deve persistir
      comp.onSubmitTestamento();
      expect(espolioService.salvarTestamento).toHaveBeenCalled();
    });

    it('salvar testamento recarrega o inventario atualizado sem persistir a divisao', () => {
      const ana = filho('Ana', { id: 'h1' });
      const bem = { ...bemComum(100_000), id: 'b1' };
      const espolioAtualizado = criarEspolio({
        herdeiros: [ana],
        bens: [bem],
        itensTestamento: [
          { id: 't1', herdeiroId: 'h1', bemId: 'b1', modo: 'percentual', percentualBem: 25, valor: 25_000 },
        ],
        atribuicoes: [
          { bemId: 'b1', herdeiroId: 'h1', percentual: 25, naturezaConjuge: 'HERANCA' as const, origem: 'TESTAMENTO' as const, itemTestamentoId: 't1' },
        ],
      });

      comp.espolio = criarEspolio({ herdeiros: [ana], bens: [bem], atribuicoes: [] });
      comp.formTestamento.setValue({ herdeiroId: 'h1', bemId: 'b1', modo: 'percentual', percentualBem: 25, valor: 25_000 });
      vi.mocked(espolioService.getAtual).mockReturnValue(espolioAtualizado);
      vi.mocked(calcularPartilhaUseCase.executar).mockClear();

      comp.onSubmitTestamento();

      expect(espolioService.salvarTestamento).toHaveBeenCalledTimes(1);
      expect(comp.espolio).toBe(espolioAtualizado);
      expect(calcularPartilhaUseCase.executar).toHaveBeenCalledWith(espolioAtualizado, { incluirSugestao: false });
    });

    it('onSubmitTestamento delega uma unica vez a lista final e nao manipula a divisao na UI', () => {
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' }), filho('Bob', { id: 'h2' })],
        bens: [{ ...bemComum(100_000), id: 'b1' }],
        itensTestamento: [],
      });
      definirAtribuicoes([
        { bemId: 'b1', herdeiroId: 'h2', percentual: 100, origem: 'MANUAL' as const },
        { bemId: 'b3', herdeiroId: 'h1', percentual: 10, origem: 'TESTAMENTO' as const, itemTestamentoId: 'x' },
      ]);
      vi.mocked(espolioService.getAtual).mockReturnValue(comp.espolio);
      comp.formTestamento.setValue({
        herdeiroId: 'h1',
        bemId: 'b1',
        modo: 'percentual' as const,
        percentualBem: 100,
        valor: 100_000,
      });

      comp.onSubmitTestamento();

      expect(espolioService.salvarTestamento).toHaveBeenCalledTimes(1);
      expect(espolioService.salvarDivisao).not.toHaveBeenCalled();
      expect(comp.espolio?.atribuicoes).toHaveLength(2);
    });

    it('onSubmitTestamento sem bemId delega uma unica vez a salvarTestamento', () => {
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' })],
        itensTestamento: [],
      });
      comp.formTestamento.setValue({
        herdeiroId: 'h1',
        bemId: '',
        modo: 'valor' as const,
        percentualBem: null,
        valor: 10_000,
      });

      comp.onSubmitTestamento();

      expect(espolioService.salvarTestamento).toHaveBeenCalledTimes(1);
    });

    it('nova inclusao de mesmo bem + herdeiro chama salvarTestamento com apenas o item novo para aquela chave', () => {
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' })],
        bens: [{ ...bemComum(100_000), id: 'b1' }],
        itensTestamento: [
          { id: 'it-1', herdeiroId: 'h1', bemId: 'b1', modo: 'percentual', percentualBem: 30, valor: 30_000 },
        ],
      });
      definirAtribuicoes([]);
      comp.formTestamento.setValue({
        herdeiroId: 'h1', bemId: 'b1', modo: 'percentual', percentualBem: 50, valor: 50_000,
      });
      comp.onSubmitTestamento();

      expect(espolioService.salvarTestamento).toHaveBeenCalledWith(
        expect.arrayContaining([expect.objectContaining({ herdeiroId: 'h1', bemId: 'b1', percentualBem: 50 })])
      );
      const chamada = vi.mocked(espolioService.salvarTestamento).mock.calls[0][0];
      const comBem1H1 = chamada.filter(i => i.bemId === 'b1' && i.herdeiroId === 'h1');
      expect(comBem1H1).toHaveLength(1);
    });

    it('nova inclusao substitui mesmo quando muda de valor para percentual', () => {
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' })],
        bens: [{ ...bemComum(100_000), id: 'b1' }],
        itensTestamento: [
          { id: 'it-1', herdeiroId: 'h1', bemId: 'b1', modo: 'valor', valor: 30_000 },
        ],
      });
      definirAtribuicoes([]);
      comp.formTestamento.setValue({
        herdeiroId: 'h1', bemId: 'b1', modo: 'percentual', percentualBem: 50, valor: 50_000,
      });
      comp.onSubmitTestamento();

      const chamada = vi.mocked(espolioService.salvarTestamento).mock.calls[0][0];
      const comBem1H1 = chamada.filter(i => i.bemId === 'b1' && i.herdeiroId === 'h1');
      expect(comBem1H1).toHaveLength(1);
      expect(comBem1H1[0].modo).toBe('percentual');
    });

    it('edicao para uma chave ja existente remove o concorrente e mantem o item editado', () => {
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' })],
        bens: [{ ...bemComum(100_000), id: 'b1' }],
        itensTestamento: [
          { id: 'it-1', herdeiroId: 'h1', bemId: 'b1', modo: 'percentual', percentualBem: 30, valor: 30_000 },
          { id: 'it-2', herdeiroId: 'h1', bemId: 'b1', modo: 'percentual', percentualBem: 20, valor: 20_000 },
        ],
      });
      definirAtribuicoes([]);
      comp.editandoTestamentoItemId = 'it-1';
      comp.formTestamento.setValue({
        herdeiroId: 'h1', bemId: 'b1', modo: 'percentual', percentualBem: 50, valor: 50_000,
      });
      comp.onSubmitTestamento();

      const chamada = vi.mocked(espolioService.salvarTestamento).mock.calls[0][0];
      const comBem1H1 = chamada.filter(i => i.bemId === 'b1' && i.herdeiroId === 'h1');
      expect(comBem1H1).toHaveLength(1);
      expect(comBem1H1[0].percentualBem).toBe(50);
    });

    it('edicao preserva herdeiroId e bemId originais mesmo que form seja alterado programaticamente', () => {
      const bob = filho('Bob', { id: 'h2' });
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' }), bob],
        bens: [{ ...bemComum(100_000), id: 'b1' }, { ...bemComum(200_000), id: 'b2' }],
        itensTestamento: [
          { id: 'it-1', herdeiroId: 'h1', bemId: 'b1', modo: 'percentual', percentualBem: 30, valor: 30_000 },
        ],
      });
      definirAtribuicoes([]);
      comp.editandoTestamentoItemId = 'it-1';
      comp.formTestamento.setValue({
        herdeiroId: 'h2', bemId: 'b2', modo: 'percentual', percentualBem: 50, valor: 50_000,
      });
      comp.onSubmitTestamento();

      const chamada = vi.mocked(espolioService.salvarTestamento).mock.calls[0][0];
      expect(chamada).toHaveLength(1);
      expect(chamada[0].herdeiroId).toBe('h1');
      expect(chamada[0].bemId).toBe('b1');
      expect(chamada[0].percentualBem).toBe(50);
    });

    it('edicao sem bem vinculado preserva herdeiroId original', () => {
      const bob = filho('Bob', { id: 'h2' });
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' }), bob],
        itensTestamento: [
          { id: 'it-1', herdeiroId: 'h1', bemId: null, modo: 'valor', percentualBem: null, valor: 30_000 },
        ],
      });
      definirAtribuicoes([]);
      comp.editandoTestamentoItemId = 'it-1';
      comp.formTestamento.setValue({
        herdeiroId: 'h2', bemId: '', modo: 'valor', percentualBem: null, valor: 50_000,
      });
      comp.onSubmitTestamento();

      const chamada = vi.mocked(espolioService.salvarTestamento).mock.calls[0][0];
      expect(chamada).toHaveLength(1);
      expect(chamada[0].herdeiroId).toBe('h1');
      expect(chamada[0].bemId).toBeNull();
      expect(chamada[0].valor).toBe(50_000);
    });

    it('apos salvar testamento recarrega o inventario com o item substituto', () => {
      const ana = filho('Ana', { id: 'h1' });
      const bem = { ...bemComum(100_000), id: 'b1' };
      const espolioAtualizado = criarEspolio({
        herdeiros: [ana], bens: [bem],
        itensTestamento: [{ id: 'it-2', herdeiroId: 'h1', bemId: 'b1', modo: 'percentual', percentualBem: 50, valor: 50_000 }],
        atribuicoes: [
          { bemId: 'b1', herdeiroId: 'h1', percentual: 50, naturezaConjuge: 'HERANCA' as const, origem: 'TESTAMENTO' as const, itemTestamentoId: 'it-2' },
        ],
      });

      comp.espolio = criarEspolio({
        herdeiros: [ana], bens: [bem],
        itensTestamento: [{ id: 'it-1', herdeiroId: 'h1', bemId: 'b1', modo: 'percentual', percentualBem: 30, valor: 30_000 }],
        atribuicoes: [],
      });
      comp.formTestamento.setValue({ herdeiroId: 'h1', bemId: 'b1', modo: 'percentual', percentualBem: 50, valor: 50_000 });
      vi.mocked(espolioService.getAtual).mockReturnValue(espolioAtualizado);

      comp.onSubmitTestamento();

      expect(comp.espolio).toBe(espolioAtualizado);
      expect(comp.espolio?.itensTestamento?.[0].id).toBe('it-2');
    });

    it('saldo do modal permite substituir 30% por 50% quando o unico bloqueio do bem era o testamento antigo da mesma pessoa', () => {
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' })],
        bens: [{ ...bemComum(100_000), id: 'b1' }],
        itensTestamento: [
          { id: 'it-1', herdeiroId: 'h1', bemId: 'b1', modo: 'percentual', percentualBem: 30, valor: 30_000 },
        ],
      });
      definirAtribuicoes([
        { bemId: 'b1', herdeiroId: 'h1', percentual: 30, origem: 'TESTAMENTO' as const, itemTestamentoId: 'it-1' },
      ]);
      comp.editandoTestamentoItemId = null;
      comp.formTestamento.setValue({
        herdeiroId: 'h1', bemId: 'b1', modo: 'percentual', percentualBem: 50, valor: 50_000,
      });

      const saldo = comp.getSaldoDisponivelBemModal('b1');

      expect(saldo).toBe(100);
    });
  });

  describe('saldoRemanescenteTestamento', () => {
    it('retorna parteDisponivel - testamentoDistribuido quando nao em modo edicao', () => {
      comp.resultado = {
        parteDisponivel: 100_000,
        testamentoDistribuido: 30_000,
      } as ResultadoCalculo;
      comp.editandoTestamentoItemId = null;

      expect(comp.saldoRemanescenteTestamento).toBe(70_000);
    });

    it('adiciona o valor do item sendo editado ao saldo (desfaz dupla contagem)', () => {
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' })],
        itensTestamento: [{ id: 'it1', herdeiroId: 'h1', modo: 'valor' as const, valor: 30_000 }],
      });
      comp.resultado = {
        parteDisponivel: 100_000,
        testamentoDistribuido: 30_000,
      } as ResultadoCalculo;
      comp.editandoTestamentoItemId = 'it1';

      expect(comp.saldoRemanescenteTestamento).toBe(100_000);
    });

    it('pode retornar valor negativo quando testamentoDistribuido excede parteDisponivel', () => {
      comp.resultado = {
        parteDisponivel: 50_000,
        testamentoDistribuido: 80_000,
      } as ResultadoCalculo;
      comp.editandoTestamentoItemId = null;

      expect(comp.saldoRemanescenteTestamento).toBe(-30_000);
    });

    it('retorna 0 quando resultado e null', () => {
      comp.resultado = null;
      expect(comp.saldoRemanescenteTestamento).toBe(0);
    });
  });

  describe('getSaldoDisponivelBemModal', () => {
    it('ignora atribuicoes MANUAL ao calcular saldo — retorna 100 quando so ha MANUAL', () => {
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' })],
        bens: [{ ...bemComum(100_000), id: 'b1' }],
        itensTestamento: [],
      });
      definirAtribuicoes([
        { bemId: 'b1', herdeiroId: 'h1', percentual: 100, origem: 'MANUAL' as const },
      ]);

      expect(comp.getSaldoDisponivelBemModal('b1')).toBe(100);
    });

    it('considera atribuicoes TESTAMENTO ao calcular saldo', () => {
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' })],
        bens: [{ ...bemComum(100_000), id: 'b1' }],
        itensTestamento: [],
      });
      definirAtribuicoes([
        { bemId: 'b1', herdeiroId: 'h1', percentual: 70, origem: 'TESTAMENTO' as const, itemTestamentoId: 't1' },
      ]);

      expect(comp.getSaldoDisponivelBemModal('b1')).toBe(30);
    });
  });

  describe('temDivisaoManual (aviso informativo do modal de testamento)', () => {
    it('retorna true quando ha atribuicao MANUAL ou legada sem origem', () => {
      definirAtribuicoes([{ bemId: 'b1', herdeiroId: 'h1', percentual: 50, origem: 'MANUAL' as const }]);
      expect(comp.temDivisaoManual).toBe(true);

      definirAtribuicoes([{ bemId: 'b1', herdeiroId: 'h1', percentual: 50 }]);
      expect(comp.temDivisaoManual).toBe(true);
    });

    it('retorna false quando so ha TESTAMENTO ou nao ha atribuicoes', () => {
      definirAtribuicoes([
        { bemId: 'b1', herdeiroId: 'h1', percentual: 50, origem: 'TESTAMENTO' as const, itemTestamentoId: 't1' },
      ]);
      expect(comp.temDivisaoManual).toBe(false);

      definirAtribuicoes([]);
      expect(comp.temDivisaoManual).toBe(false);
    });
  });

  describe('inicializacao e navegacao', () => {
    it('sem inventario selecionado volta com seguranca para /entrar', () => {
      vi.mocked(espolioService.getAtual).mockReturnValue(null);
      const compSem = criarComponente();
      compSem.ngOnInit();

      expect(compSem.espolio).toBeNull();
      expect(compSem.resultado).toBeNull();
      expect(router.navigate).toHaveBeenCalledWith(['/entrar']);
    });

    it('com inventario selecionado nao redireciona e calcula o resultado pelo dominio', () => {
      expect(router.navigate).not.toHaveBeenCalled();
      expect(comp.espolio).toBe(espolio);
      expect(calcularPartilhaUseCase.executar).toHaveBeenCalledWith(espolio, { incluirSugestao: false });
    });

    it('expoe exatamente as abas Herdeiros, Bens, Quotas, Divisao e ITCMD', () => {
      expect(comp.abas).toEqual([
        { id: 'herdeiros', label: 'Herdeiros' },
        { id: 'bens', label: 'Bens' },
        { id: 'quotas', label: 'Quotas' },
        { id: 'divisao', label: 'Divisão' },
        { id: 'itcmd', label: 'ITCMD' }
      ]);
      expect(comp.abaAtiva).toBe('herdeiros');
    });

    it('selecionarAba alterna entre as abas disponiveis', () => {
      comp.selecionarAba('bens');
      expect(comp.abaAtiva).toBe('bens');
      comp.selecionarAba('herdeiros');
      expect(comp.abaAtiva).toBe('herdeiros');
    });

    it('voltar navega para a Home', () => {
      comp.voltar();
      expect(router.navigate).toHaveBeenCalledWith(['/entrar']);
    });
  });

  describe('exclusao do inventario', () => {
    it('remove e volta para a Home quando o usuario confirma', () => {
      vi.stubGlobal('confirm', vi.fn(() => true));
      comp.deletar();
      expect(espolioService.remover).toHaveBeenCalledWith(espolio.id);
      expect(router.navigate).toHaveBeenCalledWith(['/entrar']);
      vi.unstubAllGlobals();
    });

    it('nao remove nem navega quando o usuario cancela', () => {
      vi.stubGlobal('confirm', vi.fn(() => false));
      comp.deletar();
      expect(espolioService.remover).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
      vi.unstubAllGlobals();
    });
  });

  describe('dados gerais do espolio', () => {
    it('abrirModalEdicao preenche o formulario com os dados atuais e abre o modal', () => {
      comp.espolio = criarEspolio({
        nomeCalculo: 'Calculo X', nomeFalecido: 'Fulano', dataFalecimento: '2024-03-10',
        temConjuge: true, regimeBens: 'comunhao_parcial', estadoItcmd: 'SP'
      });
      comp.abrirModalEdicao();

      expect(comp.modalEdicaoAberto).toBe(true);
      expect(comp.formEdicao.value).toEqual({
        nomeCalculo: 'Calculo X', nomeFalecido: 'Fulano', dataFalecimento: '2024-03-10',
        temConjuge: 'sim', regimeBens: 'comunhao_parcial', estadoItcmd: 'SP'
      });
    });

    it('regime de bens so aparece quando ha conjuge', () => {
      comp.formEdicao.get('temConjuge')!.setValue('nao');
      expect(comp.exibirRegimeBensEdicao).toBe(false);
      comp.formEdicao.get('temConjuge')!.setValue('sim');
      expect(comp.exibirRegimeBensEdicao).toBe(true);
    });

    it('onSubmitEdicao delega ao state service e fecha o modal', () => {
      comp.formEdicao.setValue({
        nomeCalculo: 'Novo nome', nomeFalecido: 'Fulano', dataFalecimento: '2024-03-10',
        temConjuge: 'sim', regimeBens: 'comunhao_universal', estadoItcmd: 'MG'
      });
      comp.modalEdicaoAberto = true;

      comp.onSubmitEdicao();

      expect(espolioService.atualizarEspolio).toHaveBeenCalledWith({
        nomeCalculo: 'Novo nome', nomeFalecido: 'Fulano', dataFalecimento: '2024-03-10',
        temConjuge: true, regimeBens: 'comunhao_universal', estadoItcmd: 'MG'
      });
      expect(comp.modalEdicaoAberto).toBe(false);
    });

    it('onSubmitEdicao limpa o regime quando nao ha conjuge', () => {
      comp.formEdicao.setValue({
        nomeCalculo: 'Novo nome', nomeFalecido: 'Fulano', dataFalecimento: '2024-03-10',
        temConjuge: 'nao', regimeBens: '', estadoItcmd: null
      });

      comp.onSubmitEdicao();

      expect(espolioService.atualizarEspolio).toHaveBeenCalledWith(expect.objectContaining({
        temConjuge: false, regimeBens: null, estadoItcmd: null
      }));
    });

    it('onSubmitEdicao nao persiste com formulario invalido', () => {
      comp.formEdicao.setValue({
        nomeCalculo: '', nomeFalecido: 'Fulano', dataFalecimento: '2024-03-10',
        temConjuge: 'nao', regimeBens: '', estadoItcmd: null
      });
      comp.onSubmitEdicao();
      expect(espolioService.atualizarEspolio).not.toHaveBeenCalled();
    });

    it('clique no overlay fecha o modal; clique no conteudo nao fecha', () => {
      comp.modalEdicaoAberto = true;
      const overlay = document.createElement('div');
      overlay.classList.add('overlay');
      const conteudo = document.createElement('div');
      conteudo.classList.add('modal');

      comp.onOverlayEdicaoClick(eventoComAlvo(conteudo));
      expect(comp.modalEdicaoAberto).toBe(true);
      comp.onOverlayEdicaoClick(eventoComAlvo(overlay));
      expect(comp.modalEdicaoAberto).toBe(false);
    });
  });

  describe('tecla Escape', () => {
    it('fecha os modais abertos na ordem original, um por vez', () => {
      comp.modalEdicaoAberto = true;
      comp.modalHerdeiroAberto = true;
      comp.modalBemAberto = true;
      comp.modalDividaAberto = true;
      comp.modalColacaoAberto = true;
      comp.modalTestamentoAberto = true;

      comp.onEsc(); expect(comp.modalBemAberto).toBe(false);
      comp.onEsc(); expect(comp.modalDividaAberto).toBe(false);
      comp.onEsc(); expect(comp.modalColacaoAberto).toBe(false);
      comp.onEsc(); expect(comp.modalTestamentoAberto).toBe(false);
      comp.onEsc(); expect(comp.modalHerdeiroAberto).toBe(false);
      comp.onEsc(); expect(comp.modalEdicaoAberto).toBe(false);
    });
  });

  describe('exclusao de divida, colacao e testamento via confirmacao', () => {
    beforeEach(() => {
      espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' })],
        dividas: [{ id: 'd1', descricao: 'Emprestimo', valor: 1_000 }],
        colacoes: [{ id: 'c1', herdeiroId: 'h1', descricao: 'Doacao', valor: 500 }],
        itensTestamento: [{ id: 't1', herdeiroId: 'h1', modo: 'valor', valor: 100 }]
      });
      comp.espolio = espolio;
      vi.mocked(espolioService.getAtual).mockReturnValue(espolio);
    });

    it('confirmarExclusao de divida delega removerDivida', () => {
      comp.solicitarRemoverDivida('d1');
      comp.confirmarExclusao();
      expect(espolioService.removerDivida).toHaveBeenCalledWith('d1');
      expect(comp.confirmacaoExclusao).toBeNull();
    });

    it('confirmarExclusao de colacao delega removerColacao', () => {
      comp.solicitarRemoverColacao('c1');
      comp.confirmarExclusao();
      expect(espolioService.removerColacao).toHaveBeenCalledWith('c1');
    });

    it('confirmarExclusao de testamento salva a lista sem o item removido', () => {
      comp.solicitarRemoverItemTestamento('t1');
      comp.confirmarExclusao();
      expect(espolioService.salvarTestamento).toHaveBeenCalledWith([]);
    });

    it('nenhuma remocao ocorre antes da confirmacao', () => {
      comp.solicitarRemoverDivida('d1');
      comp.solicitarRemoverColacao('c1');
      expect(espolioService.removerDivida).not.toHaveBeenCalled();
      expect(espolioService.removerColacao).not.toHaveBeenCalled();
    });
  });

  describe('delegacao de cadastro ao state service', () => {
    it('onSubmitBem adiciona e edita bem pelo state service', () => {
      comp.formBem.setValue({ descricao: 'Casa', tipo: 'Imóvel', valor: 100_000, natureza: 'comum', ufItcmd: 'SP' });
      comp.onSubmitBem();
      expect(espolioService.adicionarBem).toHaveBeenCalledWith('Casa', 'Imóvel', 100_000, 'comum', 'SP');

      comp.editarBem('b1', 'Casa', 'Imóvel', 100_000, 'comum', 'SP');
      comp.formBem.patchValue({ valor: 120_000 });
      comp.onSubmitBem();
      expect(espolioService.atualizarBem).toHaveBeenCalledWith('b1', 'Casa', 'Imóvel', 120_000, 'comum', 'SP');
    });

    it('bem que nao e imovel nao grava UF', () => {
      comp.formBem.setValue({ descricao: 'Carro', tipo: 'Veículo', valor: 50_000, natureza: 'particular', ufItcmd: 'SP' });
      comp.onSubmitBem();
      expect(espolioService.adicionarBem).toHaveBeenCalledWith('Carro', 'Veículo', 50_000, 'particular', null);
    });

    it('onSubmitDivida e onSubmitColacao delegam ao state service', () => {
      comp.formDivida.setValue({ descricao: 'Emprestimo', valor: 1_000 });
      comp.onSubmitDivida();
      expect(espolioService.adicionarDivida).toHaveBeenCalledWith('Emprestimo', 1_000);

      comp.formColacao.setValue({ herdeiroId: 'h1', descricao: 'Doacao', valor: 500 });
      comp.onSubmitColacao();
      expect(espolioService.adicionarColacao).toHaveBeenCalledWith('h1', 'Doacao', 500);
    });

    it('herdeirosElegiveisColacao inclui somente descendentes e conjuge', () => {
      comp.espolio = criarEspolio({
        herdeiros: [filho('Ana', { id: 'h1' }), { ...conjuge('Maria'), id: 'h2' }, tio('Ze', { id: 'h3' })]
      });
      expect(comp.herdeirosElegiveisColacao.map(h => h.id)).toEqual(['h1', 'h2']);
    });
  });

  describe('invalidacao da divisao e responsabilidade do state service', () => {
    const manual: Atribuicao = { bemId: 'b1', herdeiroId: 'h1', percentual: 50, origem: 'MANUAL' };
    const travada: Atribuicao = { bemId: 'b2', herdeiroId: 'h1', percentual: 30, origem: 'TESTAMENTO', itemTestamentoId: 't1' };

    it('mutacoes estruturais da UI delegam ao state service e nunca chamam salvarDivisao', () => {
      espolio.atribuicoes = [manual, travada];
      comp.formHerdeiro.patchValue({ nome: 'Ana', parentesco: 'Filho(a)' });
      comp.onSubmitHerdeiro();
      comp.formBem.setValue({ descricao: 'Casa', tipo: 'Imóvel', valor: 100, natureza: 'comum', ufItcmd: null });
      comp.onSubmitBem();
      comp.formDivida.setValue({ descricao: 'Emprestimo', valor: 10 });
      comp.onSubmitDivida();
      comp.formColacao.setValue({ herdeiroId: 'h1', descricao: 'Doacao', valor: 5 });
      comp.onSubmitColacao();
      comp.formEdicao.setValue({
        nomeCalculo: 'N', nomeFalecido: 'F', dataFalecimento: '2024-01-01',
        temConjuge: 'sim', regimeBens: 'comunhao_parcial', estadoItcmd: null
      });
      comp.onSubmitEdicao();

      expect(espolioService.adicionarHerdeiro).toHaveBeenCalledTimes(1);
      expect(espolioService.adicionarBem).toHaveBeenCalledTimes(1);
      expect(espolioService.adicionarDivida).toHaveBeenCalledTimes(1);
      expect(espolioService.adicionarColacao).toHaveBeenCalledTimes(1);
      expect(espolioService.atualizarEspolio).toHaveBeenCalledTimes(1);
      expect(espolioService.salvarDivisao).not.toHaveBeenCalled();
    });

    it('recarregar apenas relê o estado e recalcula, sem alterar atribuicoes', () => {
      const atualizado = criarEspolio({ herdeiros: [filho('Ana', { id: 'h1' })], atribuicoes: [manual, travada] });
      vi.mocked(espolioService.getAtual).mockReturnValue(atualizado);
      vi.mocked(calcularPartilhaUseCase.executar).mockClear();
      comp.formDivida.setValue({ descricao: 'Emprestimo', valor: 10 });

      comp.onSubmitDivida();

      expect(comp.espolio).toBe(atualizado);
      expect(calcularPartilhaUseCase.executar).toHaveBeenCalledWith(atualizado, { incluirSugestao: false });
      expect(atualizado.atribuicoes).toEqual([manual, travada]);
    });

    it('excluir item de testamento delega uma unica vez a salvarTestamento', () => {
      espolio.itensTestamento = [{ id: 't1', herdeiroId: 'h1', modo: 'valor', valor: 10 }];
      comp.espolio = espolio;

      comp.removerItemTestamento('t1');

      expect(espolioService.salvarTestamento).toHaveBeenCalledTimes(1);
      expect(espolioService.salvarTestamento).toHaveBeenCalledWith([]);
    });
  });

  describe('Divisao (RF08-RF09)', () => {
    const ana = filho('Ana', { id: 'f1' });
    const bruno = filho('Bruno', { id: 'f2' });
    const esposa = { ...conjuge('Esposa'), id: 'c1' };
    const casa = { ...bemComum(400_000, 'b1'), id: 'b1' };
    const testamentoAtrib: Atribuicao = {
      bemId: 'b1', herdeiroId: 'f2', percentual: 10, naturezaConjuge: 'HERANCA', origem: 'TESTAMENTO', itemTestamentoId: 't1'
    };

    function preparar(atribuicoes: Atribuicao[] = []): void {
      espolio = criarEspolio({ herdeiros: [ana, bruno], bens: [casa], atribuicoes });
      vi.mocked(espolioService.getAtual).mockReturnValue(espolio);
      vi.mocked(calcularPartilhaUseCase.executar).mockReturnValue({ resultado: {} as ResultadoCalculo, atribuicoes });
      comp = criarComponente();
      comp.ngOnInit();
    }

    function dragEventCom(payload: unknown): DragEvent {
      const evento: TestDragEvent = {
        preventDefault: vi.fn(),
        dataTransfer: { getData: vi.fn(() => JSON.stringify(payload)) }
      };
      return evento as DragEvent;
    }

    it('inicializacao carrega atribuicoes persistidas sem gravar', () => {
      preparar([testamentoAtrib]);

      expect(divisaoService.getAtribuicoes()).toEqual([testamentoAtrib]);
      expect(espolioService.salvarDivisao).not.toHaveBeenCalled();
    });

    it('clique abre o modal sem mutar e Escape cancela sem persistir', () => {
      preparar();

      comp.abrirModalAtribuicaoPorClique('b1');

      expect(comp.pendingAtribuicao).toMatchObject({ bemId: 'b1', origem: 'clique', maxPercentual: 100 });
      expect(divisaoService.getAtribuicoes()).toEqual([]);

      comp.onEsc();

      expect(comp.pendingAtribuicao).toBeNull();
      expect(espolioService.salvarDivisao).not.toHaveBeenCalled();
    });

    it('confirmar atribuicao manual atualiza o servico e persiste uma unica vez', () => {
      preparar();
      comp.abrirModalAtribuicaoPorClique('b1');
      comp.onDestinatarioChange('f1');
      comp.percentualInput = 40;

      comp.confirmarAtribuicao();

      expect(divisaoService.getAtribuicoes()).toEqual([
        { bemId: 'b1', herdeiroId: 'f1', percentual: 40, naturezaConjuge: 'HERANCA', origem: 'MANUAL' }
      ]);
      expect(espolioService.salvarDivisao).toHaveBeenCalledTimes(1);
      expect(espolioService.salvarDivisao).toHaveBeenCalledWith(divisaoService.getAtribuicoes());
      expect(comp.pendingAtribuicao).toBeNull();
    });

    it('sem destinatario ou com valor invalido nao persiste', () => {
      preparar();
      comp.abrirModalAtribuicaoPorClique('b1');

      comp.confirmarAtribuicao();
      expect(espolioService.salvarDivisao).not.toHaveBeenCalled();

      comp.onDestinatarioChange('f1');
      comp.valorInputInvalido = true;
      comp.confirmarAtribuicao();

      expect(espolioService.salvarDivisao).not.toHaveBeenCalled();
      expect(divisaoService.getAtribuicoes()).toEqual([]);
    });

    it('bem totalmente atribuido nao abre o modal por clique', () => {
      preparar([{ bemId: 'b1', herdeiroId: 'f1', percentual: 100, origem: 'MANUAL' }]);

      comp.abrirModalAtribuicaoPorClique('b1');

      expect(comp.pendingAtribuicao).toBeNull();
    });

    it('limita o percentual ao maximo disponivel considerando o testamento', () => {
      preparar([testamentoAtrib]);
      comp.abrirModalAtribuicaoPorClique('b1');
      comp.onDestinatarioChange('f1');
      comp.percentualInput = 500;

      comp.confirmarAtribuicao();

      expect(divisaoService.getPercentualTotal('b1')).toBe(100);
      expect(divisaoService.getAtribuicoes().find(a => a.origem === 'MANUAL')?.percentual).toBe(90);
    });

    it('drop apenas abre a confirmacao e so muta ao confirmar, preservando a natureza do conjuge', () => {
      espolio = criarEspolio({ temConjuge: true, regimeBens: 'comunhao_parcial', herdeiros: [esposa, ana], bens: [casa] });
      vi.mocked(espolioService.getAtual).mockReturnValue(espolio);
      comp = criarComponente();
      comp.ngOnInit();

      comp.onDropHerdeiro(dragEventCom({ origem: 'disponivel', bemId: 'b1' }), 'c1::MEACAO');

      expect(comp.pendingAtribuicao).toMatchObject({ origem: 'drop', herdeiroId: 'c1', naturezaConjuge: 'MEACAO' });
      expect(divisaoService.getAtribuicoes()).toEqual([]);
      expect(espolioService.salvarDivisao).not.toHaveBeenCalled();

      comp.confirmarAtribuicao();

      expect(divisaoService.getAtribuicoes()).toEqual([
        { bemId: 'b1', herdeiroId: 'c1', percentual: 100, naturezaConjuge: 'MEACAO', origem: 'MANUAL' }
      ]);
      expect(espolioService.salvarDivisao).toHaveBeenCalledTimes(1);
    });

    it('mover atribuicao remove a original somente na confirmacao e preserva a natureza', () => {
      preparar([{ bemId: 'b1', herdeiroId: 'f1', percentual: 30, naturezaConjuge: 'HERANCA', origem: 'MANUAL' }]);

      comp.onDropHerdeiro(
        dragEventCom({ origem: 'atribuicao', bemId: 'b1', entidadeIdOriginal: 'f1', percentualOriginal: 30 }),
        'f2'
      );

      expect(divisaoService.getAtribuicoesDoHerdeiro('f1')).toHaveLength(1);
      expect(espolioService.salvarDivisao).not.toHaveBeenCalled();
      expect(comp.pendingAtribuicao).toMatchObject({ isEditing: true, maxPercentual: 100 });

      comp.confirmarAtribuicao();

      expect(divisaoService.getAtribuicoesDoHerdeiro('f1')).toHaveLength(0);
      expect(divisaoService.getAtribuicoesDoHerdeiro('f2')).toEqual([
        { bemId: 'b1', herdeiroId: 'f2', percentual: 30, naturezaConjuge: 'HERANCA', origem: 'MANUAL' }
      ]);
      expect(espolioService.salvarDivisao).toHaveBeenCalledTimes(1);
    });

    it('edicao soma o percentual atual ao saldo disponivel', () => {
      preparar([{ bemId: 'b1', herdeiroId: 'f1', percentual: 30, naturezaConjuge: 'HERANCA', origem: 'MANUAL' }]);

      comp.abrirEdicaoAtribuicao('b1', 'f1', 30);

      expect(comp.pendingAtribuicao).toMatchObject({ isEditing: true, maxPercentual: 100, entidadeIdOriginal: 'f1' });
      expect(comp.percentualInput).toBe(30);
    });

    it('remover item manual preserva testamento e persiste uma vez', () => {
      preparar([testamentoAtrib, { bemId: 'b1', herdeiroId: 'f1', percentual: 20, naturezaConjuge: 'HERANCA', origem: 'MANUAL' }]);

      comp.removerItemHerdeiro('b1', 'f1', 'HERANCA');
      comp.removerItemHerdeiro('b1', 'f2', 'HERANCA');

      expect(divisaoService.getAtribuicoes()).toEqual([testamentoAtrib]);
      expect(espolioService.salvarDivisao).toHaveBeenCalledTimes(2);
    });

    it('resetar preserva testamento e persiste uma vez', () => {
      preparar([testamentoAtrib, { bemId: 'b1', herdeiroId: 'f1', percentual: 20, origem: 'MANUAL' }]);

      comp.resetarDivisao();

      expect(divisaoService.getAtribuicoes()).toEqual([testamentoAtrib]);
      expect(espolioService.salvarDivisao).toHaveBeenCalledTimes(1);
      expect(espolioService.salvarDivisao).toHaveBeenCalledWith([testamentoAtrib]);
    });

    it('sugerir delega ao use case com sugestao, atualiza o servico e nao grava por fora', () => {
      preparar([testamentoAtrib]);
      const sugeridas: Atribuicao[] = [
        testamentoAtrib,
        { bemId: 'b1', herdeiroId: 'f1', percentual: 45, naturezaConjuge: 'HERANCA', origem: 'MANUAL' },
        { bemId: 'b1', herdeiroId: 'f2', percentual: 45, naturezaConjuge: 'HERANCA', origem: 'MANUAL' }
      ];
      vi.mocked(calcularPartilhaUseCase.executar).mockClear();
      vi.mocked(calcularPartilhaUseCase.executar).mockReturnValue({ resultado: {} as ResultadoCalculo, atribuicoes: sugeridas });

      comp.sugerirDivisao();

      expect(calcularPartilhaUseCase.executar).toHaveBeenCalledTimes(1);
      expect(calcularPartilhaUseCase.executar).toHaveBeenCalledWith(espolio, { incluirSugestao: true });
      expect(divisaoService.getAtribuicoes()).toEqual(sugeridas);
      expect(espolioService.salvarDivisao).not.toHaveBeenCalled();
    });

    describe('snapshot do espolio apos salvar a divisao', () => {
      let atual: Espolio;

      function prepararComSnapshotVivo(atribuicoes: Atribuicao[] = []): void {
        preparar(atribuicoes);
        atual = espolio;
        vi.mocked(espolioService.getAtual).mockImplementation(() => atual);
        vi.mocked(espolioService.salvarDivisao).mockImplementation(novas => {
          atual = { ...atual, atribuicoes: [...novas] };
        });
      }

      it('adicionar atribuicao manual atualiza temDivisaoManual', () => {
        prepararComSnapshotVivo();
        expect(comp.temDivisaoManual).toBe(false);

        comp.abrirModalAtribuicaoPorClique('b1');
        comp.onDestinatarioChange('f1');
        comp.percentualInput = 40;
        comp.confirmarAtribuicao();

        expect(comp.espolio).toBe(atual);
        expect(comp.temDivisaoManual).toBe(true);
      });

      it('remover a ultima atribuicao manual zera temDivisaoManual', () => {
        prepararComSnapshotVivo([{ bemId: 'b1', herdeiroId: 'f1', percentual: 20, naturezaConjuge: 'HERANCA', origem: 'MANUAL' }]);
        expect(comp.temDivisaoManual).toBe(true);

        comp.removerItemHerdeiro('b1', 'f1', 'HERANCA');

        expect(comp.espolio).toBe(atual);
        expect(comp.temDivisaoManual).toBe(false);
      });

      it('resetar a divisao zera temDivisaoManual e preserva testamento', () => {
        prepararComSnapshotVivo([testamentoAtrib, { bemId: 'b1', herdeiroId: 'f1', percentual: 20, origem: 'MANUAL' }]);
        expect(comp.temDivisaoManual).toBe(true);

        comp.resetarDivisao();

        expect(comp.temDivisaoManual).toBe(false);
        expect(comp.espolio?.atribuicoes).toEqual([testamentoAtrib]);
      });
    });

    it('recarga apos mutacao estrutural carrega o snapshot atomico do state service', () => {
      preparar([{ bemId: 'b1', herdeiroId: 'f1', percentual: 20, origem: 'MANUAL' }]);
      comp.abrirModalAtribuicaoPorClique('b1');
      const aposMutacao = criarEspolio({ herdeiros: [ana, bruno], bens: [casa], atribuicoes: [testamentoAtrib] });
      vi.mocked(espolioService.getAtual).mockReturnValue(aposMutacao);
      vi.mocked(calcularPartilhaUseCase.executar).mockReturnValue({ resultado: {} as ResultadoCalculo, atribuicoes: [testamentoAtrib] });
      comp.formDivida.setValue({ descricao: 'Emprestimo', valor: 10 });

      comp.onSubmitDivida();

      expect(comp.pendingAtribuicao).toBeNull();
      expect(divisaoService.getAtribuicoes()).toEqual([testamentoAtrib]);
      expect(espolioService.salvarDivisao).not.toHaveBeenCalled();
    });

    it('bem parcialmente disponivel continua visivel acima de R$ 0,10 e some abaixo', () => {
      preparar([{ bemId: 'b1', herdeiroId: 'f1', percentual: 99.99, origem: 'MANUAL' }]);
      expect(comp.getBensDisponiveis().map(b => b.id)).toEqual(['b1']);

      divisaoService.carregar([{ bemId: 'b1', herdeiroId: 'f1', percentual: 99.999995, origem: 'MANUAL' }]);
      expect(comp.getBensDisponiveis()).toEqual([]);
    });

    it('itens de testamento aparecem com origem TESTAMENTO para a aba travar a edicao', () => {
      preparar([testamentoAtrib]);

      const itens = comp.getItensDaEntidade('f2');

      expect(itens).toHaveLength(1);
      expect(itens[0]).toMatchObject({ origem: 'TESTAMENTO', itemTestamentoId: 't1', percentual: 10 });
    });

    it('torna da meacao do conjuge e separada da torna da heranca', () => {
      espolio = criarEspolio({ temConjuge: true, regimeBens: 'comunhao_parcial', herdeiros: [esposa, ana], bens: [casa] });
      vi.mocked(espolioService.getAtual).mockReturnValue(espolio);
      comp = criarComponente();
      comp.ngOnInit();
      divisaoService.carregar([
        { bemId: 'b1', herdeiroId: 'c1', percentual: 50, naturezaConjuge: 'MEACAO', origem: 'MANUAL' },
        { bemId: 'b1', herdeiroId: 'f1', percentual: 50, naturezaConjuge: 'HERANCA', origem: 'MANUAL' }
      ]);

      expect(comp.getItensDaEntidade('c1::MEACAO')).toHaveLength(1);
      expect(comp.getItensDaEntidade('c1::HERANCA')).toHaveLength(0);
      expect(comp.getValorDevidoEntidade('c1::MEACAO')).toBe(0);
      expect(comp.getTotalRecebidoEntidade('c1::MEACAO')).toBe(200_000);
    });
  });

  describe('Relatorio (RF11)', () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('possui exatamente sete opcoes, todas ativas por padrao, sem observacoes', () => {
      expect(Object.keys(comp.relatorioOpcoes).sort()).toEqual([
        'bensEspolio', 'colacoes', 'dividasEspolio', 'itcmd', 'partilhaPorHerdeiro', 'resumoFinanceiro', 'testamento'
      ]);
      expect(Object.values(comp.relatorioOpcoes).every(v => v)).toBe(true);
      expect(comp.relatorioCompleto).toBe(true);
      expect(comp.mostrarModalRelatorio).toBe(false);
    });

    it('selecao completa marca e desmarca todas as opcoes', () => {
      comp.toggleRelatorioCompleto(false);
      expect(Object.values(comp.relatorioOpcoes).every(v => !v)).toBe(true);
      expect(comp.relatorioCompleto).toBe(false);

      comp.atualizarOpcaoRelatorio('itcmd', true);
      expect(comp.relatorioCompleto).toBe(false);

      comp.toggleRelatorioCompleto(true);
      expect(comp.relatorioCompleto).toBe(true);
    });

    it('o seletor nao altera os dados do inventario', () => {
      const antes = JSON.stringify(espolio);

      comp.abrirRelatorio();
      comp.atualizarOpcaoRelatorio('bensEspolio', false);
      comp.toggleRelatorioCompleto(false);

      expect(JSON.stringify(espolio)).toBe(antes);
      expect(espolioService.salvarDivisao).not.toHaveBeenCalled();
    });

    it('abrir, cancelar, overlay e Escape fecham o modal sem imprimir', () => {
      vi.useFakeTimers();
      const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);

      comp.abrirRelatorio();
      expect(comp.mostrarModalRelatorio).toBe(true);
      comp.fecharModalRelatorio();
      expect(comp.mostrarModalRelatorio).toBe(false);

      comp.abrirRelatorio();
      const overlay = document.createElement('div');
      overlay.classList.add('overlay');
      comp.onOverlayRelatorioClick(eventoComAlvo(overlay));
      expect(comp.mostrarModalRelatorio).toBe(false);

      comp.abrirRelatorio();
      comp.onOverlayRelatorioClick(eventoComAlvo(document.createElement('div')));
      expect(comp.mostrarModalRelatorio).toBe(true);

      comp.onEsc();
      expect(comp.mostrarModalRelatorio).toBe(false);

      vi.runAllTimers();
      expect(print).not.toHaveBeenCalled();
    });

    it('Escape fecha a confirmacao de exclusao antes do modal de relatorio', () => {
      comp.abrirRelatorio();
      comp.confirmacaoExclusao = { tipo: 'bem', id: 'b1', titulo: 't', mensagem: 'm', detalhes: [] };

      comp.onEsc();

      expect(comp.confirmacaoExclusao).toBeNull();
      expect(comp.mostrarModalRelatorio).toBe(true);
    });

    it('confirmar fecha o modal e imprime exatamente uma vez depois do DOM atualizar', () => {
      vi.useFakeTimers();
      const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
      comp.abrirRelatorio();

      comp.confirmarGerarRelatorio();

      expect(comp.mostrarModalRelatorio).toBe(false);
      expect(print).not.toHaveBeenCalled();

      vi.runAllTimers();
      vi.runAllTimers();

      expect(print).toHaveBeenCalledTimes(1);
    });

    it('altera o titulo durante a impressao e o restaura em sucesso', () => {
      vi.useFakeTimers();
      document.title = 'Original';
      comp.espolio = criarEspolio({ nomeCalculo: 'Inventario Silva' });
      let tituloDuranteImpressao = '';
      vi.spyOn(window, 'print').mockImplementation(() => { tituloDuranteImpressao = document.title; });

      comp.confirmarGerarRelatorio();
      vi.runAllTimers();

      expect(tituloDuranteImpressao).toBe('Partilha Legal - Inventario Silva');
      expect(document.title).toBe('Original');
    });

    it('restaura o titulo mesmo se window.print lancar erro', () => {
      vi.useFakeTimers();
      document.title = 'Original';
      vi.spyOn(window, 'print').mockImplementation(() => { throw new Error('falha de impressao'); });

      comp.confirmarGerarRelatorio();

      expect(() => vi.runAllTimers()).toThrow('falha de impressao');
      expect(document.title).toBe('Original');
    });

    it('dadosItcmdRelatorio e nulo sem estado e calculado pelo servico com estado completo', () => {
      comp.resultado = null;
      expect(comp.dadosItcmdRelatorio).toBeNull();
      expect(itcmdPorDivisaoService.calcular).not.toHaveBeenCalled();

      comp.espolio = null;
      comp.resultado = {} as ResultadoCalculo;
      expect(comp.dadosItcmdRelatorio).toBeNull();

      comp.espolio = espolio;
      divisaoService.carregar([{ bemId: 'b1', herdeiroId: 'h1', percentual: 100, origem: 'MANUAL' }]);

      expect(comp.dadosItcmdRelatorio).toBe(itcmdFake);
      expect(itcmdPorDivisaoService.calcular).toHaveBeenCalledWith(espolio, comp.resultado, divisaoService.getAtribuicoes());
    });

    it('a aba ITCMD abre diretamente, sem modal intermediario', () => {
      comp.selecionarAba('itcmd');

      expect(comp.abaAtiva).toBe('itcmd');
    });

    it('divisao manual alterada chega ao calculo de ITCMD sem recarregar', () => {
      espolio = criarEspolio({ herdeiros: [filho('Ana', { id: 'f1' })], bens: [{ ...bemComum(100_000, 'b1'), id: 'b1' }] });
      vi.mocked(espolioService.getAtual).mockReturnValue(espolio);
      comp = criarComponente();
      comp.ngOnInit();
      comp.abrirModalAtribuicaoPorClique('b1');
      comp.onDestinatarioChange('f1');
      comp.percentualInput = 60;
      comp.confirmarAtribuicao();

      void comp.dadosItcmdRelatorio;

      const atribuicoesUsadas = vi.mocked(itcmdPorDivisaoService.calcular).mock.calls.at(-1)?.[2];
      expect(atribuicoesUsadas).toEqual(divisaoService.getAtribuicoes());
      expect(atribuicoesUsadas?.[0]).toMatchObject({ bemId: 'b1', herdeiroId: 'f1', percentual: 60 });
    });
  });

  describe('escopo da etapa', () => {
    it('nao possui recursos de plano, PDF, exportacao, observacoes ou suporte', () => {
      const proibidos = [
        'planoService', 'isPro', 'abrirProBetaModal', 'gerarPdf', 'pdfOpcoes', 'confirmarGerarPdf',
        'exportar', 'dadosItcmdPdf', 'mostrarModalPdf', 'suporteWhatsAppUrl',
        'onAdicionarObservacao', 'solicitarRemoverObservacao', 'origemResetDivisao',
        'observacoesPdf', 'relatorioOpcoesObservacoes'
      ];
      for (const nome of proibidos) {
        expect(Reflect.has(comp, nome), nome).toBe(false);
      }
    });

    it('possui os recursos de Quotas e Divisao da Etapa 5', () => {
      for (const nome of ['divisaoService', 'sugerirDivisao', 'resetarDivisao', 'pendingAtribuicao', 'getValorLiquidoCard',
        'mostrarModalRelatorio', 'relatorioOpcoes', 'abrirRelatorio', 'confirmarGerarRelatorio', 'dadosItcmdRelatorio']) {
        expect(Reflect.has(comp, nome), nome).toBe(true);
      }
    });
  });
});


describe('InventarioComponent - relatorio no template real', () => {
  const ANGULAR_TESTBED_SETUP = Symbol.for('@angular/cli/testbed-setup');
  if (!(globalThis as Record<PropertyKey, unknown>)[ANGULAR_TESTBED_SETUP]) {
    getTestBed().initTestEnvironment(
      [BrowserTestingModule],
      platformBrowserTesting(),
      { errorOnUnknownElements: true, errorOnUnknownProperties: true }
    );
    (globalThis as Record<symbol, boolean>)[ANGULAR_TESTBED_SETUP] = true;
  }

  type LeitorDeArquivos = { readFileSync(arquivo: URL, codificacao: 'utf-8'): string };
  const MODULO_FS = 'node:fs';
  const fileResolver = async (url: string): Promise<string> => {
    try {
      const { readFileSync } = (await import(/* @vite-ignore */ MODULO_FS)) as LeitorDeArquivos;
      return readFileSync(new URL(url, import.meta.url), 'utf-8');
    } catch {
      return '';
    }
  };

  const esposa = { ...conjuge('Esposa'), id: 'c1' };
  const ana = filho('Ana', { id: 'f1' });
  const casa = { ...bemComum(400_000, 'b1'), id: 'b1', descricao: 'Apartamento' };

  async function renderizar(): Promise<{ fixture: ComponentFixture<InventarioComponent>; comp: InventarioComponent }> {
    const dividaItem = { ...divida(10_000), id: 'd1', descricao: 'Emprestimo' };
    const espolioReal = criarEspolio({
      nomeCalculo: 'Inventario Silva',
      temConjuge: true,
      regimeBens: 'comunhao_parcial',
      estadoItcmd: 'SP',
      herdeiros: [esposa, ana],
      bens: [casa],
      dividas: [dividaItem],
      colacoes: [{ ...colacao('f1', 20_000), id: 'col1' }],
      itensTestamento: [{ id: 't1', herdeiroId: 'f1', bemId: null, modo: 'valor', valor: 5_000 }],
      atribuicoes: [
        { bemId: 'b1', herdeiroId: 'c1', percentual: 50, naturezaConjuge: 'MEACAO', origem: 'MANUAL' },
        { bemId: 'b1', herdeiroId: 'f1', percentual: 50, naturezaConjuge: 'HERANCA', origem: 'MANUAL' }
      ]
    });
    // O Vitest nao emite metadados de construtor; informa as dependencias ao JIT do Angular.
    Object.defineProperty(InventarioComponent, 'ctorParameters', {
      configurable: true,
      value: () => [
        { type: FormBuilder }, { type: EspolioStateService }, { type: DivisaoService },
        { type: CalcularPartilhaUseCase }, { type: Router }, { type: ActivatedRoute },
        { type: ItcmdPorDivisaoService }
      ]
    });
    await resolveComponentResources(fileResolver);
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [InventarioComponent],
      providers: [
        { provide: ITCMD_PARAMETROS, useExisting: ItcmdParametrosRepository },
        {
          provide: CalcularPartilhaUseCase,
          useFactory: () => {
            const calculo = inject(CalculoService);
            return {
              executar: (esp: Espolio) => ({ resultado: calculo.calcular(esp), atribuicoes: esp.atribuicoes ?? [] })
            };
          }
        },
        { provide: EspolioStateService, useValue: { getAtual: () => espolioReal, salvarDivisao: vi.fn() } },
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: ActivatedRoute, useValue: createActivatedRouteMock() }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(InventarioComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, comp: fixture.componentInstance };
  }

  function bloco(fixture: ComponentFixture<InventarioComponent>): HTMLElement {
    const el = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.print-only');
    if (!el) throw new Error('.print-only ausente');
    return el;
  }

  function titulos(fixture: ComponentFixture<InventarioComponent>): string[] {
    return Array.from(bloco(fixture).querySelectorAll('.print-secao-titulo')).map(e => (e.textContent ?? '').trim());
  }

  it('renderiza as sete secoes quando todas estao marcadas, com identificacao neutra e sem o aviso removido', async () => {
    const { fixture } = await renderizar();

    expect(titulos(fixture)).toEqual([
      'Resumo Financeiro', 'Bens do Espólio', 'Dívidas do Espólio', 'Colações', 'Testamento',
      'Partilha por Herdeiro', 'ITCMD por Divisão (estimativa)'
    ]);
    const texto = bloco(fixture).textContent ?? '';
    expect(texto).toContain('Partilha Legal');
    expect(texto).not.toContain('Estimativa informativa de ITCMD');
    expect(texto).not.toContain('não substitui orientação jurídica ou fiscal');
  });

  function alternarCheckbox(fixture: ComponentFixture<InventarioComponent>, indice: number, marcado: boolean): void {
    const checks = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>('.modal-relatorio-opcao input[type="checkbox"]');
    checks[indice].checked = marcado;
    checks[indice].dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  it('somente secoes marcadas ficam presentes no bloco de impressao', async () => {
    const { fixture } = await renderizar();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button[aria-label="Gerar relatório"]')?.click();
    fixture.detectChanges();

    alternarCheckbox(fixture, 0, false);
    expect(titulos(fixture)).toEqual([]);

    alternarCheckbox(fixture, 4, true);
    alternarCheckbox(fixture, 7, true);

    expect(titulos(fixture)).toEqual(['Colações', 'ITCMD por Divisão (estimativa)']);
  });

  it('partilha por herdeiro separa Meacao e Heranca do conjuge', async () => {
    const { fixture } = await renderizar();

    const grupos = Array.from(bloco(fixture).querySelectorAll('.print-herdeiro .print-resumo-grupo-titulo'))
      .map(e => (e.textContent ?? '').trim());

    expect(grupos).toEqual(['Meação', 'Herança']);
  });

  it('ITCMD do relatorio exclui a meacao e usa o servico existente', async () => {
    const { fixture, comp } = await renderizar();

    const dados = comp.dadosItcmdRelatorio;
    const nomes = (dados?.herdeiros ?? []).map(h => h.nomeHerdeiro);
    const itcmd = bloco(fixture).querySelector('.print-tabela-itcmd');

    expect(dados?.divisaoCompleta).toBe(true);
    expect(nomes).toContain('Ana');
    expect(itcmd?.textContent).toContain('SP');
    const totalEsposa = dados?.herdeiros.find(h => h.herdeiroId === 'c1')?.totalImposto ?? 0;
    expect(totalEsposa).toBe(0);
  });

  it('modal de selecao usa checkboxes tipados e o botao de relatorio esta no cabecalho', async () => {
    const { fixture, comp } = await renderizar();
    const el = fixture.nativeElement as HTMLElement;

    const botao = el.querySelector<HTMLButtonElement>('button[aria-label="Gerar relatório"]');
    expect(botao?.type).toBe('button');
    botao?.click();
    fixture.detectChanges();

    const checks = el.querySelectorAll<HTMLInputElement>('.modal-relatorio-opcao input[type="checkbox"]');
    expect(checks).toHaveLength(8);
    alternarCheckbox(fixture, 2, false);

    expect(comp.relatorioOpcoes.bensEspolio).toBe(false);
    expect(comp.relatorioCompleto).toBe(false);
    expect(titulos(fixture)).not.toContain('Bens do Espólio');
  });

  it('relatorio nao contem URLs, redes sociais, imagens, contatos nem Observacoes', async () => {
    const { fixture } = await renderizar();
    const el = bloco(fixture);
    const texto = el.textContent ?? '';

    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('svg')).toBeNull();
    expect(texto).not.toMatch(/https?:|www\.|instagram|facebook|whatsapp|@|\+55/i);
    expect(texto).not.toMatch(/Observa/i);
    expect(texto).not.toMatch(/Partilha Certa|Herança\+/);
  });
});
