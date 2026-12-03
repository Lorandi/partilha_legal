import { Injectable, inject } from '@angular/core';
import type { Atribuicao, Espolio, ItemTestamento } from '../domain/entities/espolio.types';
import { TipoLimiteTexto, validarTextoPorLimite, validarValorMonetario } from '../shared/input-validation';
import { projetarEspolioOperacional, sanitizarObservacoes, sanitizarVinculosDeHerdeirosVivos } from '../domain/entities/espolio-sanitization';
import { coletarIdsRemovidosEmCascata, herdeiroEstaVivo } from '../domain/herdeiro-utils';
import {
  calcularPercentualItemTestamento,
  calcularValorItemTestamento,
  listarAtribuicoesTestamentarias,
  consolidarItensTestamentoPorBemPessoa,
} from '../domain/testamento/testamento-bens';
import { EspolioRepository } from '../infrastructure/espolio-repository';

@Injectable({ providedIn: 'root' })
export class EspolioStateService {

  private repo = inject(EspolioRepository);

  private currentId: string | null = null;

  private espolioAtual(lista: Espolio[]): Espolio | null {
    if (this.currentId) return lista.find(e => e.id === this.currentId) ?? null;
    return lista.length > 0 ? lista[lista.length - 1] : null;
  }

  private salvar(lista: Espolio[], espolio?: Espolio): void {
    this.repo.salvarLocal(lista);
    if (espolio) this.repo.salvarFirestore(espolio);
  }

  /**
   * Descarta toda a divisão manual (inclusive legado sem `origem`) e preserva somente as
   * atribuições testamentárias. Deve ser chamado antes da única persistência da mutação.
   */
  private invalidarDivisaoManual(espolio: Espolio): void {
    espolio.atribuicoes = (espolio.atribuicoes ?? [])
      .filter(atribuicao => (atribuicao.origem ?? 'MANUAL') === 'TESTAMENTO');
  }

  private agora(): string {
    return new Date().toISOString();
  }

  private aplicarTimestampMutacao(espolio: Espolio): void {
    const ts = this.agora();
    if (!espolio.createdAt) espolio.createdAt = ts;
    espolio.modifiedAt = ts;
  }

  // Retorna dados brutos do cache com sanitização de vínculos mortos.
  // Usado internamente por mutações para preservar reembolsos históricos ao salvar.
  private listarRaw(): Espolio[] {
    const lista = this.repo.listarLocal();
    for (const espolio of lista) {
      sanitizarVinculosDeHerdeirosVivos(espolio);
      sanitizarObservacoes(espolio);
    }
    return lista;
  }

  // ── Sincronização ─────────────────────────────────────────────────────────────

  async sincronizar(uid: string): Promise<void> {
    await this.repo.sincronizar(uid);
    this.listar();
  }

  /** Resolve quando todas as gravações/exclusões remotas já solicitadas terminarem. */
  aguardarPersistenciaPendente(): Promise<void> {
    return this.repo.aguardarOperacoesPendentes();
  }

  limparCache(): void {
    this.repo.limparLocal();
    this.currentId = null;
  }

  // ── CRUD ──────────────────────────────────────────────────────────────────────

  criar(dados: Omit<Espolio, 'id' | 'userId' | 'herdeiros' | 'bens' | 'dividas' | 'itensTestamento' | 'colacoes' | 'reembolsos' | 'atribuicoes' | 'observacoes' | 'estadoItcmd'> & { estadoItcmd?: string | null }): Espolio {
    validarTextoPorLimite(dados.nomeCalculo, TipoLimiteTexto.TEXTO_CURTO);
    validarTextoPorLimite(dados.nomeFalecido, TipoLimiteTexto.TEXTO_CURTO);
    const agora = this.agora();
    const espolio: Espolio = {
      id: crypto.randomUUID(),
      userId: this.repo.uid ?? undefined,
      herdeiros: [],
      bens: [],
      dividas: [],
      itensTestamento: [],
      colacoes: [],
      reembolsos: [],
      atribuicoes: [],
      observacoes: [],
      ...dados,
      estadoItcmd: dados.estadoItcmd ?? null,
      createdAt: agora,
      modifiedAt: agora,
    };
    const lista = this.listarRaw();
    lista.push(espolio);
    this.salvar(lista, espolio);
    this.currentId = espolio.id;
    return espolio;
  }

  // Retorna projeção operacional: reembolsos sempre [] para domínio e UI.
  listar(): Espolio[] {
    return this.listarRaw().map(projetarEspolioOperacional);
  }

  getAtual(): Espolio | null {
    return this.espolioAtual(this.listar());
  }

  setAtual(id: string): void {
    this.currentId = id;
  }

  remover(id: string): void {
    const lista = this.listarRaw().filter(e => e.id !== id);
    this.repo.salvarLocal(lista);
    if (this.currentId === id) this.currentId = null;
    this.repo.removerFirestore(id);
  }

  importar(espolio: Espolio): Espolio {
    const lista = this.listarRaw();
    const agora = this.agora();
    const novo: Espolio = {
      ...espolio,
      id: crypto.randomUUID(),
      userId: this.repo.uid ?? undefined,
      reembolsos: [],
      itensTestamento: espolio.itensTestamento ?? [],
      colacoes: espolio.colacoes ?? [],
      atribuicoes: espolio.atribuicoes ?? [],
      createdAt: espolio.createdAt && espolio.modifiedAt ? espolio.createdAt : agora,
      modifiedAt: espolio.createdAt && espolio.modifiedAt ? espolio.modifiedAt : agora,
    };
    sanitizarVinculosDeHerdeirosVivos(novo);
    sanitizarObservacoes(novo);
    lista.push(novo);
    this.salvar(lista, novo);
    this.currentId = novo.id;
    return novo;
  }

  // ── Herdeiros ─────────────────────────────────────────────────────────────────

  adicionarHerdeiro(
    nome: string,
    parentesco: string,
    falecido?: boolean,
    ascendenteId?: string | null,
    representaId?: string | null,
    comum?: boolean,
    natureza?: 'BILATERAL' | 'UNILATERAL'
  ): void {
    validarTextoPorLimite(nome, TipoLimiteTexto.TEXTO_CURTO);
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    espolio.herdeiros.push({
      id: crypto.randomUUID(),
      nome,
      parentesco,
      falecido: falecido ?? false,
      ascendenteId: ascendenteId ?? null,
      representaId: representaId ?? null,
      comum: comum ?? true,
      natureza: natureza
    });
    this.invalidarDivisaoManual(espolio);
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  atualizarHerdeiro(
    id: string,
    nome: string,
    parentesco: string,
    falecido?: boolean,
    ascendenteId?: string | null,
    representaId?: string | null,
    comum?: boolean,
    natureza?: 'BILATERAL' | 'UNILATERAL'
  ): void {
    validarTextoPorLimite(nome, TipoLimiteTexto.TEXTO_CURTO);
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    const herdeiro = espolio.herdeiros.find(h => h.id === id);
    if (!herdeiro) return;
    herdeiro.nome = nome;
    herdeiro.parentesco = parentesco;
    if (falecido !== undefined) herdeiro.falecido = falecido;
    if (ascendenteId !== undefined) herdeiro.ascendenteId = ascendenteId;
    if (representaId !== undefined) herdeiro.representaId = representaId;
    if (comum !== undefined) herdeiro.comum = comum;
    herdeiro.natureza = natureza;
    sanitizarVinculosDeHerdeirosVivos(espolio);
    this.invalidarDivisaoManual(espolio);
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  removerHerdeiro(id: string): void {
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    const idsToRemove = coletarIdsRemovidosEmCascata(id, espolio.herdeiros);

    espolio.herdeiros = espolio.herdeiros.filter(h => !idsToRemove.has(h.id));

    for (const herdeiro of espolio.herdeiros) {
      if (herdeiro.representaId != null && idsToRemove.has(herdeiro.representaId)) {
        herdeiro.representaId = null;
      }
    }

    espolio.atribuicoes   = (espolio.atribuicoes   ?? []).filter(a    => !idsToRemove.has(a.herdeiroId));
    espolio.colacoes      = (espolio.colacoes      ?? []).filter(c    => !idsToRemove.has(c.herdeiroId));
    espolio.reembolsos    = (espolio.reembolsos    ?? []).filter(r    => !idsToRemove.has(r.herdeiroId));
    espolio.itensTestamento = (espolio.itensTestamento ?? []).filter(item => !idsToRemove.has(item.herdeiroId));

    // Remove atribuições TESTAMENTO cujos herdeiros foram removidos (já feito acima por herdeiroId)
    // Sincroniza travadas restantes para refletir testamentos ainda ativos
    this.invalidarDivisaoManual(espolio);
    this._sincronizarAtribuicoesTestamentarias(espolio);

    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  // ── Bens ──────────────────────────────────────────────────────────────────────

  adicionarBem(descricao: string, tipo: string, valor: number, natureza: 'comum' | 'particular', ufItcmd?: string | null): void {
    validarTextoPorLimite(descricao, TipoLimiteTexto.TEXTO_CURTO);
    validarValorMonetario(valor);
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    const ufFinal = tipo === 'Imóvel' ? (ufItcmd ?? espolio.estadoItcmd ?? null) : null;
    espolio.bens.push({ id: crypto.randomUUID(), descricao, tipo, valor, natureza, ufItcmd: ufFinal });
    this.invalidarDivisaoManual(espolio);
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  removerBem(id: string): void {
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    espolio.bens = espolio.bens.filter(b => b.id !== id);
    // Remove itens de testamento vinculados ao bem removido
    espolio.itensTestamento = (espolio.itensTestamento ?? []).filter(item => item.bemId !== id);
    // Remove todas as atribuições do bem removido (manual e testamento)
    espolio.atribuicoes = (espolio.atribuicoes ?? []).filter(a => a.bemId !== id);
    this.invalidarDivisaoManual(espolio);
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  atualizarBem(id: string, descricao: string, _tipo: string, valor: number, natureza: 'comum' | 'particular', ufItcmd?: string | null): void {
    validarTextoPorLimite(descricao, TipoLimiteTexto.TEXTO_CURTO);
    validarValorMonetario(valor);
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    const bem = espolio.bens.find(b => b.id === id);
    if (!bem) return;
    bem.descricao = descricao;
    // tipo é imutável após criação — ignorar _tipo
    bem.valor = valor;
    bem.natureza = natureza;
    if (bem.tipo === 'Imóvel' && ufItcmd !== undefined) bem.ufItcmd = ufItcmd;

    // Recalcula valor dos itens percentuais vinculados ao bem
    for (const item of espolio.itensTestamento ?? []) {
      if (item.bemId === id && item.modo === 'percentual') {
        item.valor = calcularValorItemTestamento(item, espolio.bens);
      }
    }

    this.invalidarDivisaoManual(espolio);
    this._sincronizarAtribuicoesTestamentarias(espolio);
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  // ── Dívidas ───────────────────────────────────────────────────────────────────

  adicionarDivida(descricao: string, valor: number): void {
    validarTextoPorLimite(descricao, TipoLimiteTexto.TEXTO_CURTO);
    validarValorMonetario(valor);
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    if (!espolio.dividas) espolio.dividas = [];
    espolio.dividas.push({ id: crypto.randomUUID(), descricao, valor });
    this.invalidarDivisaoManual(espolio);
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  atualizarDivida(id: string, descricao: string, valor: number): void {
    validarTextoPorLimite(descricao, TipoLimiteTexto.TEXTO_CURTO);
    validarValorMonetario(valor);
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    if (!espolio.dividas) espolio.dividas = [];
    const divida = espolio.dividas.find(d => d.id === id);
    if (!divida) return;
    divida.descricao = descricao;
    divida.valor = valor;
    this.invalidarDivisaoManual(espolio);
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  removerDivida(id: string): void {
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    espolio.dividas = (espolio.dividas ?? []).filter(d => d.id !== id);
    this.invalidarDivisaoManual(espolio);
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  // ── Testamento ────────────────────────────────────────────────────────────────

  salvarTestamento(itens: ItemTestamento[]): void {
    for (const item of itens) {
      if (item.valor != null) {
        validarValorMonetario(item.valor);
      }
    }
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;

    const bemIds = new Set(espolio.bens.map(b => b.id));

    // Filtra herdeiros mortos; preserva legados (sem bemId); remove se bemId inválido
    const itensFiltrados = itens
      .filter(item => herdeiroEstaVivo(espolio, item.herdeiroId))
      .filter(item => !item.bemId || bemIds.has(item.bemId))
      .map(item => ({
        ...item,
        id: item.id || crypto.randomUUID(),
        valor: calcularValorItemTestamento(item, espolio.bens),
      }));

    const itensConsolidados = consolidarItensTestamentoPorBemPessoa(itensFiltrados);

    // Defesa: impede que itens testamentários excedam 100% de um mesmo bem.
    // As atribuições manuais não entram na conta: serão invalidadas nesta mesma operação.
    const acumuladoPorBem = new Map<string, number>();
    const itensSemSobrealocacao = itensConsolidados.filter(item => {
      if (!item.bemId) return true;
      const pct = calcularPercentualItemTestamento(item, espolio.bens);
      const atual = acumuladoPorBem.get(item.bemId) ?? 0;
      if (atual + pct > 100 + 1e-9) return false;
      acumuladoPorBem.set(item.bemId, atual + pct);
      return true;
    });

    espolio.itensTestamento = itensSemSobrealocacao;
    this.invalidarDivisaoManual(espolio);
    this._sincronizarAtribuicoesTestamentarias(espolio);
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  /** Sincroniza atribuições TESTAMENTO sem apagar atribuições manuais. */
  private _sincronizarAtribuicoesTestamentarias(espolio: Espolio): void {
    const manuais = (espolio.atribuicoes ?? []).filter(a => (a.origem ?? 'MANUAL') !== 'TESTAMENTO');
    const testamentarias = listarAtribuicoesTestamentarias(espolio);
    espolio.atribuicoes = [...manuais, ...testamentarias];
  }

  // ── Colações ──────────────────────────────────────────────────────────────────

  adicionarColacao(herdeiroId: string, descricao: string, valor: number): void {
    validarTextoPorLimite(descricao, TipoLimiteTexto.TEXTO_CURTO);
    validarValorMonetario(valor);
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    if (!espolio.colacoes) espolio.colacoes = [];
    espolio.colacoes.push({ id: crypto.randomUUID(), herdeiroId, descricao, valor });
    this.invalidarDivisaoManual(espolio);
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  atualizarColacao(id: string, herdeiroId: string, descricao: string, valor: number): void {
    validarTextoPorLimite(descricao, TipoLimiteTexto.TEXTO_CURTO);
    validarValorMonetario(valor);
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    if (!espolio.colacoes) espolio.colacoes = [];
    const colacao = espolio.colacoes.find(c => c.id === id);
    if (!colacao) return;
    colacao.herdeiroId = herdeiroId;
    colacao.descricao = descricao;
    colacao.valor = valor;
    this.invalidarDivisaoManual(espolio);
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  removerColacao(id: string): void {
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    espolio.colacoes = (espolio.colacoes ?? []).filter(c => c.id !== id);
    this.invalidarDivisaoManual(espolio);
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  // ── Reembolsos (desativados) ──────────────────────────────────────────────────

  adicionarReembolso(_herdeiroId: string, _descricao: string, _valor: number): boolean {
    return false;
  }

  atualizarReembolso(_id: string, _herdeiroId: string, _descricao: string, _valor: number): boolean {
    return false;
  }

  removerReembolso(id: string): void {
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    espolio.reembolsos = (espolio.reembolsos ?? []).filter(r => r.id !== id);
    this.salvar(lista, espolio);
  }

  // ── Divisão ───────────────────────────────────────────────────────────────────

  salvarDivisao(atribuicoes: Atribuicao[]): void {
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    espolio.atribuicoes = atribuicoes;
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  // ── Observações ───────────────────────────────────────────────────────────────

  adicionarObservacao(texto: string): void {
    if (texto.trim().length === 0) return;
    validarTextoPorLimite(texto, TipoLimiteTexto.TEXTO_LONGO);
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    if (!espolio.observacoes) espolio.observacoes = [];
    espolio.observacoes.unshift({ id: crypto.randomUUID(), texto: texto.trim(), resolvida: false });
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  atualizarObservacao(id: string, texto: string): void {
    if (texto.trim().length === 0) return;
    validarTextoPorLimite(texto, TipoLimiteTexto.TEXTO_LONGO);
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    const obs = (espolio.observacoes ?? []).find(o => o.id === id);
    if (!obs) return;
    obs.texto = texto.trim();
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  alternarObservacaoResolvida(id: string, resolvida: boolean): void {
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    const obs = (espolio.observacoes ?? []).find(o => o.id === id);
    if (!obs) return;
    obs.resolvida = resolvida;
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  removerObservacao(id: string): void {
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    const existe = (espolio.observacoes ?? []).some(o => o.id === id);
    if (!existe) return;
    espolio.observacoes = (espolio.observacoes ?? []).filter(o => o.id !== id);
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  // ── Metadados ─────────────────────────────────────────────────────────────────

  registrarAceiteDisclaimer(id: string): void {
    const lista = this.listarRaw();
    const espolio = lista.find(e => e.id === id);
    if (!espolio) return;
    espolio.disclaimerAceitoEm = new Date().toISOString();
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }

  atualizarEspolio(dados: Pick<Espolio, 'nomeCalculo' | 'nomeFalecido' | 'dataFalecimento' | 'temConjuge' | 'regimeBens' | 'estadoItcmd'>): void {
    validarTextoPorLimite(dados.nomeCalculo, TipoLimiteTexto.TEXTO_CURTO);
    validarTextoPorLimite(dados.nomeFalecido, TipoLimiteTexto.TEXTO_CURTO);
    const lista = this.listarRaw();
    const espolio = this.espolioAtual(lista);
    if (!espolio) return;
    const estruturalAlterado = espolio.temConjuge !== dados.temConjuge
                            || (espolio.regimeBens ?? null) !== (dados.regimeBens ?? null);
    espolio.nomeCalculo  = dados.nomeCalculo;
    espolio.nomeFalecido = dados.nomeFalecido;
    espolio.dataFalecimento = dados.dataFalecimento;
    espolio.temConjuge   = dados.temConjuge;
    espolio.regimeBens   = dados.regimeBens;
    espolio.estadoItcmd  = dados.estadoItcmd;
    if (estruturalAlterado) this.invalidarDivisaoManual(espolio);
    this.aplicarTimestampMutacao(espolio);
    this.salvar(lista, espolio);
  }
}
