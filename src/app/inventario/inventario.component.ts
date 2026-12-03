import { Component, ElementRef, HostListener, OnInit, ViewChild } from '@angular/core';
import { CurrencyPipe, DatePipe, DecimalPipe, NgFor } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import type { QuotaHerdeiro, ResultadoCalculo } from '../domain/calculo/calculo.service';
import { coletarIdsRemovidosEmCascata } from '../domain/herdeiro-utils';
import type { Bem, Colacao, Divida, Espolio, Herdeiro, ItemTestamento, NaturezaConjuge, OrigemAtribuicao } from '../domain/entities/espolio.types';
import { BrlCurrencyInputDirective } from '../shared/brl-currency-input.directive';
import { TextLimitDirective } from '../shared/text-limit.directive';
import { TipoLimiteTexto, LIMITE_CARACTERES_TEXTO, criarValidadorTexto, criarValidadorValorMonetario, validarValorMonetario } from '../shared/input-validation';
import { ConfirmDeleteModalComponent } from '../shared/confirm-delete-modal.component';
import { EspolioStateService } from '../application/espolio-state.service';
import { CalcularPartilhaUseCase } from '../application/calcular-partilha/calcular-partilha.use-case';
import { DivisaoService } from '../application/divisao/divisao.service';
import { BensTabComponent } from './tabs/bens-tab.component';
import { DivisaoTabComponent } from './tabs/divisao-tab.component';
import { ItcmdTabComponent } from './tabs/itcmd-tab.component';
import { HerdeirosTabComponent } from './tabs/herdeiros-tab.component';
import { QuotasTabComponent } from './tabs/quotas-tab.component';
import type { DivisaoTabHelpers, DragDivisaoPayload, EntidadeDivisao, ItemHerdeiro, PendingAtribuicao } from './inventario-tab.models';
import { ItcmdPorDivisaoService } from '../domain/itcmd/itcmd-por-divisao.service';
import type { ResultadoItcmdPorDivisao } from '../domain/itcmd/itcmd-por-divisao.service';
import { buildEntidadeIdMeacao, montarEntidades, parseEntidadeId } from '../domain/divisao/conjuge-divisao';
import { getSaldoDisponivelBem } from '../domain/testamento/testamento-bens';

type Aba = 'herdeiros' | 'bens' | 'quotas' | 'divisao' | 'itcmd';

interface OpcoesRelatorio {
  resumoFinanceiro: boolean;
  bensEspolio: boolean;
  dividasEspolio: boolean;
  colacoes: boolean;
  testamento: boolean;
  partilhaPorHerdeiro: boolean;
  itcmd: boolean;
}

type ChaveOpcaoRelatorio = keyof OpcoesRelatorio;

export interface GrupoPartilhaRelatorio {
  entidadeId: string;
  rotulo: string | null;
  itens: ItemHerdeiro[];
}

type ConfirmacaoExclusao =
  | { tipo: 'herdeiro'; id: string; titulo: string; mensagem: string; detalhes: string[] }
  | { tipo: 'bem'; id: string; titulo: string; mensagem: string; detalhes: string[] }
  | { tipo: 'divida'; id: string; titulo: string; mensagem: string; detalhes: string[] }
  | { tipo: 'colacao'; id: string; titulo: string; mensagem: string; detalhes: string[] }
  | { tipo: 'testamento'; itemId: string; titulo: string; mensagem: string; detalhes: string[] };

@Component({
  selector: 'app-inventario',
  standalone: true,
  imports: [
    CurrencyPipe,
    DatePipe,
    DecimalPipe,
    NgFor,
    FormsModule,
    ReactiveFormsModule,
    HerdeirosTabComponent,
    BensTabComponent,
    QuotasTabComponent,
    DivisaoTabComponent,
    ItcmdTabComponent,
    ConfirmDeleteModalComponent,
    BrlCurrencyInputDirective,
    TextLimitDirective
  ],
  templateUrl: './inventario.component.html',
  styleUrls: ['../shared/icon-action-button.css', './inventario-shared.css', './inventario.component.css']
})
export class InventarioComponent implements OnInit {
  @ViewChild('nomeCalculoEdicaoInput') nomeCalculoEdicaoInput!: ElementRef<HTMLInputElement>;
  @ViewChild('nomeHerdeiroInput') nomeHerdeiroInput!: ElementRef<HTMLInputElement>;
  @ViewChild('descricaoBemInput') descricaoBemInput!: ElementRef<HTMLInputElement>;
  @ViewChild('descricaoDividaInput') descricaoDividaInput!: ElementRef<HTMLInputElement>;
  @ViewChild('herdeiroColacaoInput') herdeiroColacaoInput!: ElementRef<HTMLSelectElement>;
  @ViewChild('herdeiroTestamentoInput') herdeiroTestamentoInput!: ElementRef<HTMLSelectElement>;

  espolio: Espolio | null = null;
  abaAtiva: Aba = 'herdeiros';

  // Modal de edicao do espolio
  modalEdicaoAberto = false;
  formEdicao!: FormGroup;

  // Modal de herdeiro
  modalHerdeiroAberto = false;

  // Modais da aba Bens
  modalBemAberto = false;
  modalDividaAberto = false;
  modalColacaoAberto = false;

  // Modal de testamento
  modalTestamentoAberto = false;
  erroTestamentoSaldo: string | null = null;

  readonly regimes = [
    { value: 'comunhao_parcial',       label: 'Comunhão parcial de bens' },
    { value: 'comunhao_universal',     label: 'Comunhão universal de bens' },
    { value: 'separacao_convencional', label: 'Separação convencional de bens' },
    { value: 'separacao_obrigatoria',  label: 'Separação obrigatória de bens' }
  ];

  // Herdeiros
  formHerdeiro!: FormGroup;
  editandoHerdeiroId: string | null = null;
  erroConjuge = false;

  // Bens
  formBem!: FormGroup;
  editandoBemId: string | null = null;

  // Dividas
  formDivida!: FormGroup;
  editandoDividaId: string | null = null;

  // Colacao
  formColacao!: FormGroup;
  editandoColacaoId: string | null = null;

  // Testamento
  formTestamento!: FormGroup;
  editandoTestamentoItemId: string | null = null;

  // Resultado do calculo: alimenta testamento, Quotas e Divisao
  resultado: ResultadoCalculo | null = null;

  // Divisao
  readonly DIVIDAS_ZONA_ID = '__dividas__';
  draggedBemId: string | null = null;
  dropTargetId: string | null = null;
  pendingAtribuicao: PendingAtribuicao | null = null;
  percentualInput = 100;
  valorInput = 0;
  valorInputInvalido = false;

  get entidadesDivisao(): EntidadeDivisao[] {
    return this.resultado?.quotas ? montarEntidades(this.resultado.quotas) : [];
  }

  confirmacaoExclusao: ConfirmacaoExclusao | null = null;

  readonly tipoLimiteTexto = TipoLimiteTexto;
  readonly limiteCaracteresTexto = LIMITE_CARACTERES_TEXTO;
  readonly abas: { id: Aba; label: string }[] = [
    { id: 'herdeiros', label: 'Herdeiros' },
    { id: 'bens',      label: 'Bens' },
    { id: 'quotas',    label: 'Quotas' },
    { id: 'divisao',   label: 'Divisão' },
    { id: 'itcmd',     label: 'ITCMD' }
  ];

  readonly divisaoTabHelpers: DivisaoTabHelpers = {
    getBensDisponiveis: () => this.getBensDisponiveis(),
    getBemPorId: (bemId: string) => this.getBemPorId(bemId),
    getItensDaEntidade: (entidadeId: string) => this.getItensDaEntidade(entidadeId),
    getTotalRecebidoEntidade: (entidadeId: string) => this.getTotalRecebidoEntidade(entidadeId),
    getTornaDividas: () => this.getTornaDividas(),
    getValorDevidoEntidade: (entidadeId: string) => this.getValorDevidoEntidade(entidadeId),
    getValorTestamentoEntidade: (entidadeId: string) => this.getValorTestamentoEntidade(entidadeId),
    getMeacaoEntidade: (entidadeId: string) => this.getMeacaoEntidade(entidadeId),
    getValorLegitimaEntidade: (entidadeId: string) => this.getValorLegitimaEntidade(entidadeId),
    getTornaEntidade: (entidadeId: string) => this.getTornaEntidade(entidadeId),
    getPercentualDisponivel: (bemId: string) => this.divisaoService.getPercentualDisponivel(bemId),
    getPercentualTotal: (bemId: string) => this.divisaoService.getPercentualTotal(bemId)
  };

  readonly parentescos = [
    'Cônjuge/Companheiro(a)', 'Filho(a)', 'Pai', 'Mãe',
    'Irmão/Irmã', 'Neto(a)', 'Sobrinho(a)', 'Tio(a)', 'Primo(a)', 'Avô/Avó', 'Outro'
  ];

  readonly tiposBem = ['Imóvel', 'Veículo', 'Dinheiro', 'Investimento', 'Outro'];

  readonly ufs = [
    'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA',
    'MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN',
    'RS','RO','RR','SC','SP','SE','TO'
  ];

  readonly naturezas: { value: 'comum' | 'particular'; label: string }[] = [
    { value: 'comum',      label: 'Comum' },
    { value: 'particular', label: 'Particular' }
  ];


  constructor(
    private fb: FormBuilder,
    private espolioService: EspolioStateService,
    public divisaoService: DivisaoService,
    private calcularPartilhaUseCase: CalcularPartilhaUseCase,
    private router: Router,
    private route: ActivatedRoute,
    private itcmdPorDivisaoService: ItcmdPorDivisaoService
  ) {}

  ngOnInit(): void {
    this.espolio = this.espolioService.getAtual();
    if (this.espolio) {
      const { resultado, atribuicoes } = this.calcularPartilhaUseCase.executar(
        this.espolio,
        { incluirSugestao: false }
      );
      this.resultado = resultado;
      this.divisaoService.carregar(atribuicoes);
    } else {
      void this.router.navigate(['/entrar']);
    }

    this.formEdicao = this.fb.group({
      nomeCalculo:      ['', [Validators.required, criarValidadorTexto(TipoLimiteTexto.TEXTO_CURTO)]],
      nomeFalecido:     ['', [Validators.required, criarValidadorTexto(TipoLimiteTexto.TEXTO_CURTO)]],
      dataFalecimento:  ['', Validators.required],
      temConjuge:       ['', Validators.required],
      regimeBens:   [''],
      estadoItcmd:  [null]
    });

    this.formEdicao.get('temConjuge')!.valueChanges.subscribe((valor: string) => {
      const ctrl = this.formEdicao.get('regimeBens')!;
      if (valor === 'sim') {
        ctrl.setValidators(Validators.required);
      } else {
        ctrl.clearValidators();
        ctrl.reset('');
      }
      ctrl.updateValueAndValidity();
    });

    if (this.espolio && this.route.snapshot.queryParamMap.get('editar') === 'dados') {
      this.abrirModalEdicao();
    }

    this.formHerdeiro = this.fb.group({
      nome: ['', [Validators.required, Validators.maxLength(30), criarValidadorTexto(TipoLimiteTexto.TEXTO_CURTO)]],
      parentesco: ['', Validators.required],
      ascendenteId: [null],
      representaId: [null],
      comum: [true],
      falecido: [false],
      natureza: [null as 'BILATERAL' | 'UNILATERAL' | null]
    });

    this.formHerdeiro.get('parentesco')!.valueChanges.subscribe((valor: string | null) => {
      const ascendenteCtrl = this.formHerdeiro.get('ascendenteId')!;
      const representaCtrl = this.formHerdeiro.get('representaId')!;
      const falecidoCtrl = this.formHerdeiro.get('falecido')!;
      const naturezaCtrl = this.formHerdeiro.get('natureza')!;

      if (valor === 'Neto(a)' || valor === 'Sobrinho(a)') {
        ascendenteCtrl.setValidators(Validators.required);
        representaCtrl.clearValidators();
        representaCtrl.reset(null, { emitEvent: false });
      } else if (valor === 'Outro') {
        representaCtrl.clearValidators();
        ascendenteCtrl.clearValidators();
        ascendenteCtrl.reset(null, { emitEvent: false });
      } else {
        ascendenteCtrl.clearValidators();
        representaCtrl.clearValidators();
        ascendenteCtrl.reset(null, { emitEvent: false });
        representaCtrl.reset(null, { emitEvent: false });
      }

      if (valor === 'Cônjuge/Companheiro(a)') {
        falecidoCtrl.setValue(false, { emitEvent: false });
      }

      if (valor === 'Irmão/Irmã') {
        naturezaCtrl.setValue(naturezaCtrl.value ?? 'BILATERAL', { emitEvent: false });
      } else {
        naturezaCtrl.setValue(null, { emitEvent: false });
      }

      this.sincronizarControleRepresenta(valor);
      ascendenteCtrl.updateValueAndValidity({ emitEvent: false });
      representaCtrl.updateValueAndValidity({ emitEvent: false });
    });

    this.sincronizarControleRepresenta(this.formHerdeiro.get('parentesco')!.value);

    this.formBem = this.fb.group({
      descricao: ['', [Validators.required, criarValidadorTexto(TipoLimiteTexto.TEXTO_CURTO)]],
      tipo: ['', Validators.required],
      valor: [null, [Validators.required, Validators.min(0.01), criarValidadorValorMonetario()]],
      natureza: ['', Validators.required],
      ufItcmd: [null]
    });

    this.formDivida = this.fb.group({
      descricao: ['', [Validators.required, criarValidadorTexto(TipoLimiteTexto.TEXTO_CURTO)]],
      valor: [null, [Validators.required, Validators.min(0.01), criarValidadorValorMonetario()]]
    });

    this.formColacao = this.fb.group({
      herdeiroId: ['', Validators.required],
      descricao:  ['', [Validators.required, Validators.maxLength(30), criarValidadorTexto(TipoLimiteTexto.TEXTO_CURTO)]],
      valor:      [null, [Validators.required, Validators.min(0.01), criarValidadorValorMonetario()]]
    });

    this.formTestamento = this.fb.group({
      herdeiroId: ['', Validators.required],
      bemId: [''],
      modo: ['valor', Validators.required],
      percentualBem: [null],
      valor: [null, [Validators.required, Validators.min(0.01), criarValidadorValorMonetario()]]
    });
  }

  // Modal de edicao do espolio

  get exibirRegimeBensEdicao(): boolean {
    return this.formEdicao.get('temConjuge')?.value === 'sim';
  }

  selecionarAba(aba: Aba): void {
    this.abaAtiva = aba;
  }


  voltar(): void {
    this.router.navigate(['/entrar']);
  }

  deletar(): void {
    if (!this.espolio) return;
    if (!confirm(`Excluir "${this.espolio.nomeCalculo}"? Esta ação não pode ser desfeita.`)) return;
    this.espolioService.remover(this.espolio.id);
    this.router.navigate(['/entrar']);
  }

  abrirModalEdicao(): void {
    if (!this.espolio) return;
    const temConjuge = this.espolio.temConjuge ? 'sim' : 'nao';
    this.formEdicao.get('temConjuge')!.setValue(temConjuge, { emitEvent: true });
    this.formEdicao.patchValue({
      nomeCalculo:     this.espolio.nomeCalculo,
      nomeFalecido:    this.espolio.nomeFalecido,
      dataFalecimento: this.espolio.dataFalecimento,
      regimeBens:  this.espolio.regimeBens ?? '',
      estadoItcmd: this.espolio.estadoItcmd ?? null
    });
    this.modalEdicaoAberto = true;
    setTimeout(() => this.nomeCalculoEdicaoInput?.nativeElement.focus(), 0);
  }

  fecharModalEdicao(): void {
    this.modalEdicaoAberto = false;
  }

  onOverlayEdicaoClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('overlay')) {
      this.fecharModalEdicao();
    }
  }

  onSubmitEdicao(): void {
    if (this.formEdicao.invalid) return;
    const { nomeCalculo, nomeFalecido, dataFalecimento, temConjuge, regimeBens, estadoItcmd } = this.formEdicao.value;
    const novoTemConjuge = temConjuge === 'sim';
    const novoRegime     = novoTemConjuge ? regimeBens : null;

    this.espolioService.atualizarEspolio({
      nomeCalculo,
      nomeFalecido,
      dataFalecimento,
      temConjuge: novoTemConjuge,
      regimeBens:  novoRegime,
      estadoItcmd: estadoItcmd ?? null
    });

    this.fecharModalEdicao();
    this.recarregar();
  }

  @HostListener('document:keydown.escape')
  onEsc(): void {
    if (this.confirmacaoExclusao)   { this.cancelarExclusao();            return; }
    if (this.pendingAtribuicao)      { this.cancelarAtribuicao();          return; }
    if (this.mostrarModalRelatorio)  { this.fecharModalRelatorio();        return; }
    if (this.modalBemAberto)         { this.fecharModalBem();              return; }
    if (this.modalDividaAberto)      { this.fecharModalDivida();           return; }
    if (this.modalColacaoAberto)     { this.fecharModalColacao();          return; }
    if (this.modalTestamentoAberto)  { this.fecharModalTestamento();       return; }
    if (this.modalHerdeiroAberto)    { this.fecharModalHerdeiro();         return; }
    if (this.modalEdicaoAberto)      { this.fecharModalEdicao(); }
  }

  private _tooltipCardAtual: HTMLElement | null = null;

  ajustarTooltipResumo(event: MouseEvent): void {
    const card = (event.target as Element).closest<HTMLElement>('.resumo-item');
    // So calcula ao entrar num card diferente do atual
    if (!card || card === this._tooltipCardAtual) return;
    this._tooltipCardAtual = card;

    const tooltip = card.querySelector<HTMLElement>('.resumo-tooltip');
    if (!tooltip) return;

    // Resetar antes de medir para nao herdar valor de hover anterior
    card.style.setProperty('--tooltip-dy', '0px');

    tooltip.style.visibility = 'hidden';
    tooltip.style.display = 'flex';
    const top = tooltip.getBoundingClientRect().top;
    tooltip.style.display = '';
    tooltip.style.visibility = '';

    const overflow = top < 0 ? -top : 0;
    card.style.setProperty('--tooltip-dy', `${overflow}px`);
  }

  resetTooltipResumo(event: MouseEvent): void {
    const card = (event.target as Element).closest<HTMLElement>('.resumo-item');
    if (card && card === this._tooltipCardAtual && !card.contains(event.relatedTarget as Element)) {
      this._tooltipCardAtual = null;
    }
  }


  // Divisao

  getBensDisponiveis(): Bem[] {
    return this.espolio?.bens.filter(b => {
      const pct = this.divisaoService.getPercentualDisponivel(b.id);
      return b.valor * pct / 100 > 0.10;
    }) ?? [];
  }

  getBemPorId(bemId: string): Bem | undefined {
    return this.espolio?.bens.find(b => b.id === bemId);
  }

  getItensDoHerdeiro(herdeiroId: string): ItemHerdeiro[] {
    return this.mapAtribuicoesParaItens(this.divisaoService.getAtribuicoesDoHerdeiro(herdeiroId));
  }

  private mapAtribuicoesParaItens(atribuicoes: { bemId: string; percentual: number; origem?: string; itemTestamentoId?: string }[]): ItemHerdeiro[] {
    const result: ItemHerdeiro[] = [];
    for (const a of atribuicoes) {
      const bem = this.espolio?.bens.find(b => b.id === a.bemId);
      if (!bem) continue;
      result.push({
        bem,
        percentual: a.percentual,
        valorParcela: bem.valor * a.percentual / 100,
        origem: (a.origem as OrigemAtribuicao | undefined) ?? 'MANUAL',
        itemTestamentoId: a.itemTestamentoId
      });
    }
    return result;
  }

  getItensDaEntidade(entidadeId: string): ItemHerdeiro[] {
    const { herdeiroId, naturezaConjuge } = parseEntidadeId(entidadeId);
    return this.mapAtribuicoesParaItens(this.divisaoService.getAtribuicoesDoHerdeiro(herdeiroId, naturezaConjuge));
  }

  getTotalRecebidoEntidade(entidadeId: string): number {
    return this.getItensDaEntidade(entidadeId).reduce((acc, i) => acc + i.valorParcela, 0);
  }

  getValorDevidoEntidade(entidadeId: string): number {
    const { herdeiroId, naturezaConjuge } = parseEntidadeId(entidadeId);
    return naturezaConjuge === 'MEACAO' ? 0 : this.getValorDevido(herdeiroId);
  }

  getValorTestamentoEntidade(entidadeId: string): number {
    const { herdeiroId, naturezaConjuge } = parseEntidadeId(entidadeId);
    return naturezaConjuge === 'MEACAO' ? 0 : this.getValorTestamento(herdeiroId);
  }

  getMeacaoEntidade(entidadeId: string): number {
    const { herdeiroId, naturezaConjuge } = parseEntidadeId(entidadeId);
    return naturezaConjuge === 'MEACAO' ? this.getMeacao(herdeiroId) : 0;
  }

  getValorLegitimaEntidade(entidadeId: string): number {
    const { herdeiroId, naturezaConjuge } = parseEntidadeId(entidadeId);
    return naturezaConjuge === 'MEACAO' ? 0 : this.getValorLegitima(herdeiroId);
  }

  getTornaEntidade(entidadeId: string): number {
    const { herdeiroId, naturezaConjuge } = parseEntidadeId(entidadeId);
    if (naturezaConjuge === 'MEACAO') {
      return this.getTotalRecebidoEntidade(entidadeId) - this.getMeacao(herdeiroId);
    }
    if (naturezaConjuge === 'HERANCA') {
      const tornaTotalConjuge = this.getTorna(herdeiroId);
      const tornaMeacao = this.getTotalRecebidoEntidade(buildEntidadeIdMeacao(herdeiroId)) - this.getMeacao(herdeiroId);
      return tornaTotalConjuge - tornaMeacao;
    }
    return this.getTorna(herdeiroId);
  }

  getTotalRecebido(herdeiroId: string): number {
    return this.getItensDoHerdeiro(herdeiroId).reduce((acc, i) => acc + i.valorParcela, 0);
  }

  getValorEsperado(herdeiroId: string): number {
    const quota = this.resultado?.quotas.find(q => q.herdeiro.id === herdeiroId);
    if (!quota) return 0;
    return this.getValorLiquidoCard(quota);
  }

  getTornaDividas(): number {
    return this.getTotalRecebido(this.DIVIDAS_ZONA_ID) - (this.resultado?.totalDividas ?? 0);
  }

  getCotaDivida(herdeiroId: string): number {
    return this.resultado?.quotas.find(q => q.herdeiro.id === herdeiroId)?.cotaDivida ?? 0;
  }

  getValorDevido(herdeiroId: string): number {
    return this.resultado?.quotas.find(q => q.herdeiro.id === herdeiroId)?.valorDevido ?? 0;
  }

  getValorTestamento(herdeiroId: string): number {
    return this.resultado?.quotas.find(q => q.herdeiro.id === herdeiroId)?.valorTestamento ?? 0;
  }

  getMeacao(herdeiroId: string): number {
    const quota = this.resultado?.quotas.find(q => q.herdeiro.id === herdeiroId);
    if (!quota) return 0;
    return quota.meacaoBruta ?? quota.meacao ?? 0;
  }

  getValorLegitima(herdeiroId: string): number {
    const quota = this.resultado?.quotas.find(q => q.herdeiro.id === herdeiroId);
    if (!quota) return 0;

    // Legitima exibida no tooltip deve ser bruta (antes das dividas).
    if (quota.herdeiro.parentesco === 'Cônjuge/Companheiro(a)') {
      if (quota.herancaBrutaConjuge !== undefined) return Math.max(0, quota.herancaBrutaConjuge);
      if (quota.valorHeranca !== undefined) return Math.max(0, quota.valorHeranca);
      const meacaoBruta = quota.meacaoBruta ?? quota.meacao ?? 0;
      return Math.max(0, quota.valorBruto - meacaoBruta);
    }

    return Math.max(0, quota.valorBruto);
  }

  getTorna(herdeiroId: string): number {
    return this.getTotalRecebido(herdeiroId)
      - this.getValorEsperado(herdeiroId)
      + this.getValorDevido(herdeiroId);
  }

  onDragStart(event: DragEvent, payload: DragDivisaoPayload): void {
    this.draggedBemId = payload.bemId;
    event.dataTransfer!.setData('text/plain', JSON.stringify(payload));
    event.dataTransfer!.effectAllowed = 'move';
  }

  private lerDragPayload(event: DragEvent): DragDivisaoPayload | null {
    const raw = event.dataTransfer?.getData('text/plain');
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.bemId === 'string' && typeof parsed.origem === 'string') {
        return parsed as DragDivisaoPayload;
      }
    } catch {
      if (typeof raw === 'string' && raw.length > 0) {
        return { origem: 'disponivel', bemId: raw };
      }
    }
    return null;
  }

  onDragEnd(): void {
    this.draggedBemId = null;
    this.dropTargetId = null;
  }

  onDragOver(event: DragEvent, targetId: string): void {
    event.preventDefault();
    event.dataTransfer!.dropEffect = 'move';
    this.dropTargetId = targetId;
  }

  onDragLeave(event: DragEvent, targetId: string): void {
    const rel = event.relatedTarget as HTMLElement | null;
    if (!rel || !(event.currentTarget as HTMLElement).contains(rel)) {
      if (this.dropTargetId === targetId) this.dropTargetId = null;
    }
  }

  abrirModalAtribuicaoPorClique(bemId: string): void {
    const maxPercentual = this.divisaoService.getPercentualDisponivel(bemId);
    if (maxPercentual <= 0) return;
    const bem = this.getBemPorId(bemId);
    this.pendingAtribuicao = { bemId, origem: 'clique', entidadeId: null, herdeiroId: null, maxPercentual };
    this.percentualInput = maxPercentual;
    this.valorInput = bem ? parseFloat((bem.valor * maxPercentual / 100).toFixed(2)) : 0;
    this.valorInputInvalido = false;
  }

  abrirEdicaoAtribuicao(bemId: string, entidadeId: string, percentualAtual: number): void {
    const { herdeiroId, naturezaConjuge } = parseEntidadeId(entidadeId);
    const disponivel = this.divisaoService.getPercentualDisponivel(bemId);
    const maxPercentual = parseFloat((percentualAtual + disponivel).toFixed(10));
    const bem = this.getBemPorId(bemId);
    this.pendingAtribuicao = {
      bemId,
      origem: 'clique',
      entidadeId,
      herdeiroId,
      naturezaConjuge,
      maxPercentual,
      isEditing: true,
      entidadeIdOriginal: entidadeId
    };
    this.percentualInput = percentualAtual;
    this.valorInput = bem ? parseFloat((bem.valor * percentualAtual / 100).toFixed(2)) : 0;
    this.valorInputInvalido = false;
  }

  onDestinatarioChange(entidadeId: string): void {
    if (!this.pendingAtribuicao) return;
    const { herdeiroId, naturezaConjuge } = parseEntidadeId(entidadeId);
    this.pendingAtribuicao = { ...this.pendingAtribuicao, entidadeId, herdeiroId, naturezaConjuge };
  }

  onDropHerdeiro(event: DragEvent, entidadeId: string): void {
    event.preventDefault();
    this.dropTargetId = null;
    const payload = this.lerDragPayload(event);
    if (!payload) return;

    const bem = this.getBemPorId(payload.bemId);
    if (!bem) return;

    const { herdeiroId, naturezaConjuge } = parseEntidadeId(entidadeId);
    if (!herdeiroId) return;

    if (payload.origem === 'disponivel') {
      const maxPercentual = this.divisaoService.getPercentualDisponivel(payload.bemId);
      if (maxPercentual <= 0) return;
      this.pendingAtribuicao = {
        bemId: payload.bemId,
        origem: 'drop',
        entidadeId,
        herdeiroId,
        naturezaConjuge,
        maxPercentual
      };
      this.percentualInput = maxPercentual;
      this.valorInput = parseFloat((bem.valor * maxPercentual / 100).toFixed(2));
    } else if (payload.origem === 'atribuicao') {
      const percentualOriginal = payload.percentualOriginal ?? 0;
      const disponivel = this.divisaoService.getPercentualDisponivel(payload.bemId);
      const maxPercentual = parseFloat((percentualOriginal + disponivel).toFixed(10));
      if (maxPercentual <= 0) return;
      this.pendingAtribuicao = {
        bemId: payload.bemId,
        origem: 'drop',
        entidadeId,
        herdeiroId,
        naturezaConjuge,
        maxPercentual,
        isEditing: true,
        entidadeIdOriginal: payload.entidadeIdOriginal ?? null
      };
      this.percentualInput = percentualOriginal;
      this.valorInput = parseFloat((bem.valor * percentualOriginal / 100).toFixed(2));
    }

    this.valorInputInvalido = false;
    this.draggedBemId = null;
  }

  confirmarAtribuicao(): void {
    if (!this.pendingAtribuicao) return;
    if (this.valorInputInvalido) return;
    const { bemId, herdeiroId, maxPercentual, naturezaConjuge, isEditing, entidadeIdOriginal } = this.pendingAtribuicao;
    if (!herdeiroId) return;
    if (isEditing && entidadeIdOriginal) {
      const { herdeiroId: hOrig, naturezaConjuge: natOrig } = parseEntidadeId(entidadeIdOriginal);
      if (hOrig) this.divisaoService.removerAtribuicao(bemId, hOrig, natOrig);
    }
    const p = Math.min(Math.max(this.percentualInput, 0.00001), maxPercentual);
    this.divisaoService.atribuir(bemId, herdeiroId, parseFloat(p.toFixed(10)), naturezaConjuge);
    this.pendingAtribuicao = null;
    this.percentualInput = 100;
    this.salvarDivisao();
  }

  onPercentualChange(): void {
    const bem = this.getBemPorId(this.pendingAtribuicao?.bemId ?? '');
    if (!bem) return;
    this.valorInput = parseFloat((bem.valor * this.percentualInput / 100).toFixed(2));
    this.valorInputInvalido = false;
  }

  onValorChange(): void {
    const bem = this.getBemPorId(this.pendingAtribuicao?.bemId ?? '');
    if (!bem || bem.valor === 0) return;
    this.percentualInput = parseFloat((this.valorInput / bem.valor * 100).toFixed(10));
    try {
      validarValorMonetario(this.valorInput);
      this.valorInputInvalido = false;
    } catch {
      this.valorInputInvalido = true;
    }
  }

  cancelarAtribuicao(): void {
    this.pendingAtribuicao = null;
    this.percentualInput = 100;
    this.valorInput = 0;
    this.valorInputInvalido = false;
  }

  removerItemHerdeiro(bemId: string, herdeiroId: string, naturezaConjuge?: NaturezaConjuge): void {
    this.divisaoService.removerAtribuicao(bemId, herdeiroId, naturezaConjuge);
    this.salvarDivisao();
  }

  sugerirDivisao(): void {
    this.divisaoService.resetar();
    this.pendingAtribuicao = null;
    this.percentualInput = 100;
    this.valorInput = 0;

    if (!this.espolio) return;

    const { resultado, atribuicoes } = this.calcularPartilhaUseCase.executar(this.espolio, { incluirSugestao: true });
    this.resultado = resultado;
    this.divisaoService.carregar(atribuicoes);
    this.espolio = this.espolioService.getAtual() ?? this.espolio;
  }

  resetarDivisao(): void {
    this.divisaoService.resetar();
    this.pendingAtribuicao = null;
    this.percentualInput = 100;
    this.valorInput = 0;
    this.salvarDivisao();
  }


  // Valor liquido exibido no card (apos dividas e devolucao por colacao), usado apenas para display
  getValorLiquidoCard(q: QuotaHerdeiro): number {
    return Math.max(0, q.valor + q.valorTestamento - q.valorDevido);
  }

  // Relatorio (impressao nativa do navegador)

  mostrarModalRelatorio = false;

  relatorioOpcoes: Record<ChaveOpcaoRelatorio, boolean> = {
    resumoFinanceiro:    true,
    bensEspolio:         true,
    dividasEspolio:      true,
    colacoes:            true,
    testamento:          true,
    partilhaPorHerdeiro: true,
    itcmd:               true,
  };

  get relatorioCompleto(): boolean {
    return Object.values(this.relatorioOpcoes).every(v => v);
  }

  toggleRelatorioCompleto(checked: boolean): void {
    for (const chave of Object.keys(this.relatorioOpcoes) as ChaveOpcaoRelatorio[]) {
      this.relatorioOpcoes[chave] = checked;
    }
  }

  atualizarOpcaoRelatorio(chave: ChaveOpcaoRelatorio, checked: boolean): void {
    this.relatorioOpcoes[chave] = checked;
  }

  aoAlterarOpcaoRelatorio(chave: ChaveOpcaoRelatorio, evento: Event): void {
    this.atualizarOpcaoRelatorio(chave, this.lerChecked(evento));
  }

  aoAlterarRelatorioCompleto(evento: Event): void {
    this.toggleRelatorioCompleto(this.lerChecked(evento));
  }

  private lerChecked(evento: Event): boolean {
    const alvo = evento.target;
    return alvo instanceof HTMLInputElement && alvo.checked;
  }

  abrirRelatorio(): void {
    this.mostrarModalRelatorio = true;
  }

  fecharModalRelatorio(): void {
    this.mostrarModalRelatorio = false;
  }

  onOverlayRelatorioClick(event: MouseEvent): void {
    if ((event.target as Element).classList.contains('overlay')) this.fecharModalRelatorio();
  }

  confirmarGerarRelatorio(): void {
    this.mostrarModalRelatorio = false;
    setTimeout(() => {
      const tituloOriginal = document.title;
      document.title = `Partilha Legal - ${this.espolio?.nomeCalculo ?? ''}`;
      try {
        window.print();
      } finally {
        document.title = tituloOriginal;
      }
    });
  }

  get dadosItcmdRelatorio(): ResultadoItcmdPorDivisao | null {
    if (!this.espolio || !this.resultado) return null;
    return this.itcmdPorDivisaoService.calcular(
      this.espolio,
      this.resultado,
      this.divisaoService.getAtribuicoes()
    );
  }

  getGruposPartilhaRelatorio(herdeiroId: string): GrupoPartilhaRelatorio[] {
    return this.entidadesDivisao
      .filter(e => e.herdeiroId === herdeiroId)
      .map(e => ({
        entidadeId: e.entidadeId,
        rotulo: e.tipoEntidade === 'CONJUGE_MEACAO' ? 'Meação' : e.tipoEntidade === 'CONJUGE_HERANCA' ? 'Herança' : null,
        itens: this.getItensDaEntidade(e.entidadeId)
      }));
  }

  readonly nomeRegimeMap: Record<string, string> = {
    comunhao_parcial:       'Comunhão parcial de bens',
    comunhao_universal:     'Comunhão universal de bens',
    separacao_convencional: 'Separação convencional de bens',
    separacao_obrigatoria:  'Separação obrigatória de bens'
  };

  get nomeRegime(): string {
    return this.nomeRegimeMap[this.espolio?.regimeBens ?? ''] ?? '';
  }

  get nomeConjuge(): string {
    return this.espolio?.herdeiros.find(h => h.parentesco === 'Cônjuge/Companheiro(a)')?.nome ?? '';
  }

  // Herdeiros

  get modoEdicaoHerdeiro(): boolean { return this.editandoHerdeiroId !== null; }

  abrirModalHerdeiro(): void {
    this.editandoHerdeiroId = null;
    this.erroConjuge = false;
    this.formHerdeiro.reset({ comum: true, falecido: false, natureza: null });
    this.modalHerdeiroAberto = true;
    setTimeout(() => this.nomeHerdeiroInput?.nativeElement.focus(), 0);
  }

  fecharModalHerdeiro(): void {
    this.modalHerdeiroAberto = false;
    this.editandoHerdeiroId = null;
    this.erroConjuge = false;
    this.formHerdeiro.reset({ comum: true, falecido: false, natureza: null });
  }

  onOverlayHerdeiroClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('overlay')) {
      this.fecharModalHerdeiro();
    }
  }

  get herdeirosFalecidos(): Herdeiro[] {
    return this.espolio?.herdeiros.filter(
      h => h.parentesco !== 'Cônjuge/Companheiro(a)' && (h.falecido ?? false) && h.id !== this.editandoHerdeiroId
    ) ?? [];
  }

  get ascendentesNeto(): Herdeiro[] {
    return this.espolio?.herdeiros.filter(
      h => h.parentesco === 'Filho(a)' && h.id !== this.editandoHerdeiroId
    ) ?? [];
  }

  get ascendentesSobrinho(): Herdeiro[] {
    return this.espolio?.herdeiros.filter(
      h => h.parentesco === 'Irmão/Irmã' && h.id !== this.editandoHerdeiroId
    ) ?? [];
  }

  get opcoesVinculoOutro(): Herdeiro[] {
    return this.espolio?.herdeiros.filter(
      h => h.id !== this.editandoHerdeiroId
    ) ?? [];
  }

  get exibirPreMorto(): boolean {
    const p = this.formHerdeiro.get('parentesco')?.value;
    return !!p && p !== 'Cônjuge/Companheiro(a)';
  }

  get exibirAscendente(): boolean {
    const p = this.formHerdeiro.get('parentesco')?.value;
    return p === 'Neto(a)' || p === 'Sobrinho(a)';
  }

  get labelAscendente(): string {
    return 'Filho(a) de';
  }

  get opcoesAscendente(): Herdeiro[] {
    const p = this.formHerdeiro.get('parentesco')?.value;
    if (p === 'Neto(a)') return this.ascendentesNeto;
    if (p === 'Sobrinho(a)') return this.ascendentesSobrinho;
    return [];
  }

  get hintAscendente(): string {
    const ascendenteId = this.formHerdeiro.get('ascendenteId')?.value;
    const ascendente = this.espolio?.herdeiros.find(h => h.id === ascendenteId);
    if (!ascendente) return '';
    return ascendente.falecido
      ? 'A representação será aplicada automaticamente porque o ascendente está pré-morto.'
      : 'Sem representação automática enquanto o ascendente estiver vivo.';
  }

  get exibirRepresenta(): boolean {
    return this.formHerdeiro.get('parentesco')?.value === 'Outro';
  }

  get exibirNaturezaIrmao(): boolean {
    return this.formHerdeiro.get('parentesco')?.value === 'Irmão/Irmã';
  }

  onSubmitHerdeiro(): void {
    if (this.formHerdeiro.invalid) return;
    const { nome, parentesco, ascendenteId, representaId, comum, falecido, natureza } = this.formHerdeiro.value;
    const commonFlag: boolean = parentesco === 'Filho(a)' ? (comum ?? true) : true;
    const falecidoFlag = parentesco === 'Cônjuge/Companheiro(a)' ? false : (falecido ?? false);
    const naturezaPersistida = parentesco === 'Irmão/Irmã' ? (natureza ?? 'BILATERAL') : undefined;
    const ascendente = this.espolio?.herdeiros.find(h => h.id === ascendenteId) ?? null;
    const ascendentePersistido = parentesco === 'Neto(a)' || parentesco === 'Sobrinho(a)'
      ? (ascendenteId ?? null)
      : null;
    const representa = parentesco === 'Outro'
      ? (representaId ?? null)
      : (ascendente?.falecido ? ascendente.id : null);

    if (this.modoEdicaoHerdeiro) {
      const jaTemConjuge = this.espolio?.herdeiros.some(
        h => h.parentesco === 'Cônjuge/Companheiro(a)' && h.id !== this.editandoHerdeiroId
      );
      if (parentesco === 'Cônjuge/Companheiro(a)' && jaTemConjuge) { this.erroConjuge = true; return; }
      this.erroConjuge = false;
      this.espolioService.atualizarHerdeiro(
        this.editandoHerdeiroId!, nome, parentesco,
        falecidoFlag,
        ascendentePersistido,
        representa,
        commonFlag,
        naturezaPersistida
      );
      this.cancelarEdicaoHerdeiro();
    } else {
      const jaTemConjuge = this.espolio?.herdeiros.some(h => h.parentesco === 'Cônjuge/Companheiro(a)');
      if (parentesco === 'Cônjuge/Companheiro(a)' && jaTemConjuge) { this.erroConjuge = true; return; }
      this.erroConjuge = false;
      this.espolioService.adicionarHerdeiro(
        nome, parentesco, falecidoFlag,
        ascendentePersistido,
        representa,
        commonFlag,
        naturezaPersistida
      );
      this.fecharModalHerdeiro();
    }
    this.recarregar();
  }

  editarHerdeiro(h: Herdeiro): void {
    this.editandoHerdeiroId = h.id;
    this.erroConjuge = false;
    this.formHerdeiro.patchValue({
      nome: h.nome,
      parentesco: h.parentesco,
      ascendenteId: h.ascendenteId ?? (h.parentesco === 'Neto(a)' || h.parentesco === 'Sobrinho(a)' ? (h.representaId ?? null) : null),
      representaId: h.representaId ?? null,
      comum: h.comum ?? true,
      falecido: h.falecido ?? false,
      natureza: h.parentesco === 'Irmão/Irmã' ? (h.natureza ?? 'BILATERAL') : null
    });
    this.modalHerdeiroAberto = true;
    setTimeout(() => this.nomeHerdeiroInput?.nativeElement.focus(), 0);
  }

  // Confirmacao de exclusao

  solicitarRemoverHerdeiro(id: string): void {
    const herdeiro = this.espolio?.herdeiros.find(h => h.id === id);
    if (!herdeiro) return;

    const todosHerdeiros = this.espolio?.herdeiros ?? [];
    const idsToRemove = coletarIdsRemovidosEmCascata(id, todosHerdeiros);
    const colacoes = (this.espolio?.colacoes ?? []).filter(colacao => idsToRemove.has(colacao.herdeiroId));
    const itensTestamento = (this.espolio?.itensTestamento ?? []).filter(item => idsToRemove.has(item.herdeiroId));
    const descendentes = todosHerdeiros.filter(h => h.id !== id && idsToRemove.has(h.id));
    const detalhes: string[] = [];

    if (descendentes.length) {
      const nomes = descendentes.map(h => h.nome).join(', ');
      detalhes.push(`${descendentes.length} herdeiro${descendentes.length > 1 ? 's' : ''} vinculado${descendentes.length > 1 ? 's' : ''} (${nomes}) ${descendentes.length > 1 ? 'serão' : 'será'} removido${descendentes.length > 1 ? 's' : ''} também`);
    }
    if (colacoes.length) {
      detalhes.push(`${colacoes.length} colação${colacoes.length > 1 ? 'ões' : ''} vinculada${colacoes.length > 1 ? 's' : ''} ${colacoes.length > 1 ? 'serão' : 'será'} removida${colacoes.length > 1 ? 's' : ''}`);
    }
    if (itensTestamento.length) {
      detalhes.push(`Item${itensTestamento.length > 1 ? 's' : ''} de testamento vinculado${itensTestamento.length > 1 ? 's' : ''} ${itensTestamento.length > 1 ? 'serão' : 'será'} removido${itensTestamento.length > 1 ? 's' : ''}`);
    }

    this.confirmacaoExclusao = {
      tipo: 'herdeiro',
      id,
      titulo: 'Excluir herdeiro',
      mensagem: `Excluir "${herdeiro.nome}"? Esta ação não pode ser desfeita.`,
      detalhes
    };
  }

  solicitarRemoverBem(id: string): void {
    const bem = this.espolio?.bens.find(item => item.id === id);
    if (!bem) return;

    this.confirmacaoExclusao = {
      tipo: 'bem',
      id,
      titulo: 'Excluir bem',
      mensagem: `Excluir "${bem.descricao}"? Esta ação não pode ser desfeita.`,
      detalhes: []
    };
  }

  solicitarRemoverDivida(id: string): void {
    const divida = (this.espolio?.dividas ?? []).find(item => item.id === id);
    if (!divida) return;

    this.confirmacaoExclusao = {
      tipo: 'divida',
      id,
      titulo: 'Excluir dívida',
      mensagem: `Excluir "${divida.descricao}"? Esta ação não pode ser desfeita.`,
      detalhes: []
    };
  }

  solicitarRemoverColacao(id: string): void {
    const colacao = (this.espolio?.colacoes ?? []).find(item => item.id === id);
    if (!colacao) return;

    this.confirmacaoExclusao = {
      tipo: 'colacao',
      id,
      titulo: 'Excluir colação',
      mensagem: `Excluir a colação "${colacao.descricao}"? Esta ação não pode ser desfeita.`,
      detalhes: []
    };
  }

  solicitarRemoverItemTestamento(itemId: string): void {
    const item = (this.espolio?.itensTestamento ?? []).find(i => (i.id ?? i.herdeiroId) === itemId);
    if (!item) return;

    const herdeiro = this.espolio?.herdeiros.find(h => h.id === item.herdeiroId);
    const bem = item.bemId ? this.espolio?.bens.find(b => b.id === item.bemId) : null;
    const descricaoBem = bem ? ` (bem: ${bem.descricao})` : '';

    this.confirmacaoExclusao = {
      tipo: 'testamento',
      itemId,
      titulo: 'Excluir item de testamento',
      mensagem: `Excluir o item de testamento de "${herdeiro?.nome ?? item.herdeiroId}"${descricaoBem}? Esta ação não pode ser desfeita.`,
      detalhes: []
    };
  }

  confirmarExclusao(): void {
    const confirmacao = this.confirmacaoExclusao;
    if (!confirmacao) return;

    this.confirmacaoExclusao = null;

    switch (confirmacao.tipo) {
      case 'herdeiro':
        this.removerHerdeiro(confirmacao.id);
        break;
      case 'bem':
        this.removerBem(confirmacao.id);
        break;
      case 'divida':
        this.removerDivida(confirmacao.id);
        break;
      case 'colacao':
        this.removerColacao(confirmacao.id);
        break;
      case 'testamento':
        this.removerItemTestamento(confirmacao.itemId);
        break;
    }
  }

  cancelarExclusao(): void {
    this.confirmacaoExclusao = null;
  }

  removerHerdeiro(id: string): void {
    this.espolioService.removerHerdeiro(id);
    if (this.editandoHerdeiroId === id) this.cancelarEdicaoHerdeiro();
    this.recarregar();
  }

  cancelarEdicaoHerdeiro(): void {
    this.fecharModalHerdeiro();
  }

  // Bens

  get modoEdicaoBem(): boolean { return this.editandoBemId !== null; }

  abrirModalBem(): void {
    this.editandoBemId = null;
    this.formBem.reset();
    this.modalBemAberto = true;
    setTimeout(() => this.descricaoBemInput?.nativeElement.focus(), 0);
  }

  fecharModalBem(): void {
    this.modalBemAberto = false;
    this.editandoBemId = null;
    this.formBem.reset();
  }

  onOverlayBemClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('overlay')) this.fecharModalBem();
  }

  onSubmitBem(): void {
    if (this.formBem.invalid) return;
    const { descricao, tipo, valor, natureza, ufItcmd } = this.formBem.value;

    if (this.modoEdicaoBem) {
      this.espolioService.atualizarBem(this.editandoBemId!, descricao, tipo, Number(valor), natureza, ufItcmd ?? null);
    } else {
      this.espolioService.adicionarBem(descricao, tipo, Number(valor), natureza, tipo === 'Imóvel' ? (ufItcmd ?? null) : null);
    }
    this.fecharModalBem();
    this.recarregar();
  }

  editarBem(id: string, descricao: string, tipo: string, valor: number, natureza: 'comum' | 'particular', ufItcmd?: string | null): void {
    this.editandoBemId = id;
    this.formBem.patchValue({ descricao, tipo, valor, natureza, ufItcmd: ufItcmd ?? null });
    this.modalBemAberto = true;
    setTimeout(() => this.descricaoBemInput?.nativeElement.focus(), 0);
  }

  removerBem(id: string): void {
    this.espolioService.removerBem(id);
    if (this.editandoBemId === id) this.fecharModalBem();
    this.recarregar();
  }

  // Dividas

  get modoEdicaoDivida(): boolean { return this.editandoDividaId !== null; }

  abrirModalDivida(): void {
    this.editandoDividaId = null;
    this.formDivida.reset();
    this.modalDividaAberto = true;
    setTimeout(() => this.descricaoDividaInput?.nativeElement.focus(), 0);
  }

  fecharModalDivida(): void {
    this.modalDividaAberto = false;
    this.editandoDividaId = null;
    this.formDivida.reset();
  }

  onOverlayDividaClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('overlay')) this.fecharModalDivida();
  }

  onSubmitDivida(): void {
    if (this.formDivida.invalid) return;
    const { descricao, valor } = this.formDivida.value;

    if (this.modoEdicaoDivida) {
      this.espolioService.atualizarDivida(this.editandoDividaId!, descricao, Number(valor));
    } else {
      this.espolioService.adicionarDivida(descricao, Number(valor));
    }
    this.fecharModalDivida();
    this.recarregar();
  }

  editarDivida(d: Divida): void {
    this.editandoDividaId = d.id;
    this.formDivida.patchValue({ descricao: d.descricao, valor: d.valor });
    this.modalDividaAberto = true;
    setTimeout(() => this.descricaoDividaInput?.nativeElement.focus(), 0);
  }

  removerDivida(id: string): void {
    this.espolioService.removerDivida(id);
    if (this.editandoDividaId === id) this.fecharModalDivida();
    this.recarregar();
  }

  // Colacao

  // Parentescos elegiveis para colacao: descendentes e conjuge (herdeiros necessarios)
  private readonly parentescosNecessarios = ['Filho(a)', 'Neto(a)', 'Cônjuge/Companheiro(a)'];

  get herdeirosElegiveisColacao() {
    return (this.espolio?.herdeiros ?? []).filter(
      h => this.parentescosNecessarios.includes(h.parentesco)
    );
  }

  get modoEdicaoColacao(): boolean { return this.editandoColacaoId !== null; }

  abrirModalColacao(): void {
    this.editandoColacaoId = null;
    this.formColacao.reset();
    this.modalColacaoAberto = true;
    setTimeout(() => this.herdeiroColacaoInput?.nativeElement.focus(), 0);
  }

  fecharModalColacao(): void {
    this.modalColacaoAberto = false;
    this.editandoColacaoId = null;
    this.formColacao.reset();
  }

  onOverlayColacaoClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('overlay')) this.fecharModalColacao();
  }

  onSubmitColacao(): void {
    if (this.formColacao.invalid) return;
    const { herdeiroId, descricao, valor } = this.formColacao.value;

    if (this.modoEdicaoColacao) {
      this.espolioService.atualizarColacao(this.editandoColacaoId!, herdeiroId, descricao, Number(valor));
    } else {
      this.espolioService.adicionarColacao(herdeiroId, descricao, Number(valor));
    }
    this.fecharModalColacao();
    this.recarregar();
  }

  editarColacao(c: Colacao): void {
    this.editandoColacaoId = c.id;
    this.formColacao.patchValue({ herdeiroId: c.herdeiroId, descricao: c.descricao, valor: c.valor });
    this.modalColacaoAberto = true;
    setTimeout(() => this.herdeiroColacaoInput?.nativeElement.focus(), 0);
  }

  removerColacao(id: string): void {
    this.espolioService.removerColacao(id);
    if (this.editandoColacaoId === id) this.fecharModalColacao();
    this.recarregar();
  }

  // Testamento

  get itensTestamento(): ItemTestamento[] {
    return this.espolio?.itensTestamento ?? [];
  }

  get herdeirosVivos(): Herdeiro[] {
    return (this.espolio?.herdeiros ?? []).filter(h => !(h.falecido ?? false));
  }

  get herdeirosDisponiveisTestamento() {
    return this.herdeirosVivos;
  }

  getNomeHerdeiro(id: string): string {
    return this.espolio?.herdeiros.find(h => h.id === id)?.nome ?? '—';
  }

  getNomeBem(bemId: string | null | undefined): string {
    if (!bemId) return '—';
    return this.espolio?.bens.find(b => b.id === bemId)?.descricao ?? '—';
  }

  onTestamentoBemChange(): void {
    this.formTestamento.patchValue({ percentualBem: null, valor: null, modo: 'valor' });
    this.erroTestamentoSaldo = null;
  }

  onTestamentoPercentualBemChange(): void {
    const pct = Number(this.formTestamento.get('percentualBem')?.value) || 0;
    const bemValor = this.getSelectedBemValorModal();
    const val = bemValor > 0 ? parseFloat((bemValor * pct / 100).toFixed(2)) : 0;
    this.formTestamento.patchValue({ modo: 'percentual', valor: val > 0 ? val : null }, { emitEvent: false });
    this.erroTestamentoSaldo = null;
  }

  onTestamentoValorChange(): void {
    const val = Number(this.formTestamento.get('valor')?.value) || 0;
    const bemValor = this.getSelectedBemValorModal();
    const pct = bemValor > 0 ? parseFloat((val / bemValor * 100).toFixed(6)) : 0;
    this.formTestamento.patchValue({ modo: 'valor', percentualBem: pct > 0 ? pct : null }, { emitEvent: false });
    this.erroTestamentoSaldo = null;
  }


  get modoEdicaoTestamento(): boolean { return this.editandoTestamentoItemId !== null; }

  get saldoRemanescenteTestamento(): number {
    const pd = this.resultado?.parteDisponivel ?? 0;
    const distribuido = this.resultado?.testamentoDistribuido ?? 0;
    let saldo = pd - distribuido;
    if (this.modoEdicaoTestamento) {
      const item = this.itensTestamento.find(
        i => (i.id ?? i.herdeiroId) === this.editandoTestamentoItemId
      );
      saldo += item?.valor ?? 0;
    }
    return saldo;
  }

  abrirModalTestamento(): void {
    this.editandoTestamentoItemId = null;
    this.formTestamento.reset({ modo: 'valor' });
    this.modalTestamentoAberto = true;
    setTimeout(() => this.herdeiroTestamentoInput?.nativeElement.focus(), 0);
  }

  fecharModalTestamento(): void {
    this.modalTestamentoAberto = false;
    this.editandoTestamentoItemId = null;
    this.formTestamento.reset({ modo: 'valor' });
    this.erroTestamentoSaldo = null;
  }

  onOverlayTestamentoClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('overlay')) this.fecharModalTestamento();
  }

  onSubmitTestamento(): void {
    if (this.formTestamento.invalid) return;
    const { herdeiroId, bemId, modo, percentualBem, valor } = this.formTestamento.value;
    const valorNum = Number(valor);
    const pctRaw = Number(percentualBem);
    const temBemVinculado = !!bemId;
    const pctBem = temBemVinculado && Number.isFinite(pctRaw) && pctRaw > 0
      ? parseFloat(pctRaw.toFixed(6))
      : null;

    if (temBemVinculado && pctBem != null) {
      const saldo = this.getSaldoDisponivelBemModal(bemId);
      if (pctBem > saldo + 1e-9) {
        this.erroTestamentoSaldo = `Percentual informado (${pctBem.toFixed(2)}%) excede o saldo disponível do bem (${saldo.toFixed(2)}%).`;
        return;
      }
    }
    this.erroTestamentoSaldo = null;

    if (this.modoEdicaoTestamento) {
      const original = this.itensTestamento.find(i => (i.id ?? i.herdeiroId) === this.editandoTestamentoItemId)!;
      const editado: ItemTestamento = {
        ...original,
        herdeiroId: original.herdeiroId,
        bemId: original.bemId ?? null,
        modo,
        percentualBem: pctBem,
        valor: valorNum,
      };
      const chave = editado.bemId ? `${editado.bemId}::${editado.herdeiroId}` : null;
      const novos = this.itensTestamento
        .filter(i => {
          if ((i.id ?? i.herdeiroId) === this.editandoTestamentoItemId) return false;
          if (chave && i.bemId) return `${i.bemId}::${i.herdeiroId}` !== chave;
          return true;
        })
        .concat(editado);
      this.espolioService.salvarTestamento(novos);
    } else {
      const novo: ItemTestamento = { herdeiroId, bemId: bemId || null, modo, percentualBem: pctBem, valor: valorNum };
      const chave = temBemVinculado ? `${bemId}::${herdeiroId}` : null;
      const semDuplicado = chave
        ? this.itensTestamento.filter(i => !(i.bemId && `${i.bemId}::${i.herdeiroId}` === chave))
        : this.itensTestamento;
      this.espolioService.salvarTestamento([...semDuplicado, novo]);
    }
    this.fecharModalTestamento();
    this.recarregar();
  }

  editarItemTestamento(item: ItemTestamento): void {
    this.editandoTestamentoItemId = item.id ?? item.herdeiroId;
    this.formTestamento.patchValue({
      herdeiroId: item.herdeiroId,
      bemId: item.bemId ?? '',
      modo: item.modo ?? 'valor',
      percentualBem: item.percentualBem ?? null,
      valor: item.valor,
    });
    this.modalTestamentoAberto = true;
  }

  removerItemTestamento(itemId: string): void {
    if (this.editandoTestamentoItemId === itemId) this.fecharModalTestamento();
    const novos = this.itensTestamento.filter(i => (i.id ?? i.herdeiroId) !== itemId);
    this.espolioService.salvarTestamento(novos);
    this.recarregar();
  }

  getSelectedBemValorModal(): number {
    const bemId = this.formTestamento?.get('bemId')?.value;
    if (!bemId) return 0;
    return this.espolio?.bens.find(b => b.id === bemId)?.valor ?? 0;
  }

  getSaldoDisponivelBemModal(bemId: string): number {
    if (!this.espolio || !bemId) return 100;
    const apenasTestamento = (this.espolio.atribuicoes ?? [])
      .filter(a => (a.origem ?? 'MANUAL') === 'TESTAMENTO');
    let ignorarId = this.editandoTestamentoItemId ?? undefined;
    if (!ignorarId) {
      const herdeiroId = this.formTestamento.get('herdeiroId')?.value;
      const substituido = apenasTestamento.find(a => a.bemId === bemId && a.herdeiroId === herdeiroId);
      if (substituido?.itemTestamentoId) ignorarId = substituido.itemTestamentoId;
    }
    return getSaldoDisponivelBem(apenasTestamento, bemId, ignorarId);
  }

  /** Informativo: o state service invalida toda a divisão manual ao salvar o testamento. */
  get temDivisaoManual(): boolean {
    return (this.espolio?.atribuicoes ?? []).some(a => (a.origem ?? 'MANUAL') === 'MANUAL');
  }

  // Utilitarios

  /** Apenas relê o estado atual e recalcula o resultado; a invalidação da divisão é do state service. */
  private recarregar(): void {
    this.cancelarAtribuicao();
    this.draggedBemId = null;
    this.dropTargetId = null;
    this.espolio = this.espolioService.getAtual();
    if (this.espolio) {
      const { resultado, atribuicoes } = this.calcularPartilhaUseCase.executar(
        this.espolio,
        { incluirSugestao: false }
      );
      this.resultado = resultado;
      this.divisaoService.carregar(atribuicoes);
    }
  }

  private salvarDivisao(): void {
    this.espolioService.salvarDivisao(this.divisaoService.getAtribuicoes());
    this.espolio = this.espolioService.getAtual() ?? this.espolio;
  }

  formatarData(data: string): string {
    const [ano, mes, dia] = data.split('-');
    return `${dia}/${mes}/${ano}`;
  }

  private sincronizarControleRepresenta(parentesco: string | null): void {
    const representaCtrl = this.formHerdeiro.get('representaId');
    if (!representaCtrl) return;

    if (parentesco === 'Outro') {
      representaCtrl.enable({ emitEvent: false });
      return;
    }

    representaCtrl.disable({ emitEvent: false });
  }
}
