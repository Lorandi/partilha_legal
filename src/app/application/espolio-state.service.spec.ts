import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Atribuicao, Espolio, ItemTestamento } from '../domain/entities/espolio.types';
import { EspolioRepository } from '../infrastructure/espolio-repository';
import { criarEspolio, bemComum, filho, colacao, observacao, reembolso } from '../test-helpers';
import { LIMITE_CARACTERES_TEXTO, TipoLimiteTexto } from '../shared/text-limits';
import { EspolioStateService } from './espolio-state.service';

class MockEspolioRepository {
  uid: string | null = 'user-1';
  private _lista: Espolio[] = [];

  listarLocal  = vi.fn((): Espolio[] => [...this._lista]);
  salvarLocal  = vi.fn((lista: Espolio[]) => { this._lista = lista.map(e => ({ ...e })); });
  limparLocal  = vi.fn(() => { this._lista = []; });
  salvarFirestore  = vi.fn();
  removerFirestore = vi.fn();
  sincronizar  = vi.fn().mockResolvedValue(undefined);
  aguardarOperacoesPendentes = vi.fn().mockResolvedValue(undefined);
}

describe('EspolioStateService', () => {
  let svc: EspolioStateService;
  let repo: InstanceType<typeof MockEspolioRepository>;

  beforeEach(() => {
    repo = new MockEspolioRepository();
    const injector = Injector.create({
      providers: [{ provide: EspolioRepository, useValue: repo }]
    });
    svc = runInInjectionContext(injector, () => new EspolioStateService());
  });

  // ── criar ────────────────────────────────────────────────────────────────────

  it('criar: adiciona espólio com UUID à lista e persiste', () => {
    const e = svc.criar({ nomeCalculo: 'Teste', nomeFalecido: 'João', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    expect(e.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(repo.salvarLocal).toHaveBeenCalled();
    expect(repo.salvarFirestore).toHaveBeenCalledWith(expect.objectContaining({ id: e.id }));
    expect(svc.listar()).toHaveLength(1);
  });

  it('criar: define o novo espólio como atual', () => {
    const e = svc.criar({ nomeCalculo: 'Calc', nomeFalecido: 'X', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    expect(svc.getAtual()?.id).toBe(e.id);
  });

  // ── listar / getAtual / setAtual ─────────────────────────────────────────────

  it('listar: delega para repo', () => {
    const e = criarEspolio();
    repo.salvarLocal([e]);
    expect(svc.listar()).toHaveLength(1);
    expect(repo.listarLocal).toHaveBeenCalled();
  });

  it('getAtual: retorna último espólio quando não há currentId', () => {
    const e1 = criarEspolio();
    const e2 = criarEspolio();
    repo.salvarLocal([e1, e2]);
    expect(svc.getAtual()?.id).toBe(e2.id);
  });

  it('setAtual: altera o espólio corrente', () => {
    const e1 = criarEspolio();
    const e2 = criarEspolio();
    repo.salvarLocal([e1, e2]);
    svc.setAtual(e1.id);
    expect(svc.getAtual()?.id).toBe(e1.id);
  });

  it('getAtual: retorna null quando a lista está vazia', () => {
    expect(svc.getAtual()).toBeNull();
  });

  // ── remover ──────────────────────────────────────────────────────────────────

  it('remover: exclui espólio da lista e chama removerFirestore', () => {
    const e = svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.remover(e.id);
    expect(svc.listar()).toHaveLength(0);
    expect(repo.removerFirestore).toHaveBeenCalledWith(e.id);
  });

  it('remover: limpa currentId quando era o espólio removido', () => {
    const e = svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.remover(e.id);
    expect(svc.getAtual()).toBeNull();
  });

  // ── importar ─────────────────────────────────────────────────────────────────

  it('importar: clona espólio com novo UUID e o define como atual', () => {
    const original = criarEspolio({ nomeCalculo: 'Original' });
    const novo = svc.importar(original);
    expect(novo.id).not.toBe(original.id);
    expect(novo.nomeCalculo).toBe('Original');
    expect(svc.getAtual()?.id).toBe(novo.id);
    expect(repo.salvarFirestore).toHaveBeenCalledWith(expect.objectContaining({ id: novo.id }));
  });

  it('importar: sanitiza testamento de pré-morto e descarta todos os reembolsos', () => {
    const original = criarEspolio({
      nomeCalculo: 'Original',
      herdeiros: [
        { id: 'h1', nome: 'Ana', parentesco: 'Filho(a)', falecido: false, ascendenteId: null, representaId: null, comum: true }
      ],
      itensTestamento: [{ herdeiroId: 'h1', valor: 5_000 }],
      reembolsos: [{ id: 'r1', herdeiroId: 'h1', descricao: 'Despesa', valor: 1_000 }]
    });

    const novo = svc.importar(original);

    // testamento de herdeiro vivo é preservado
    expect(novo.itensTestamento).toEqual([{ herdeiroId: 'h1', valor: 5_000 }]);
    // reembolsos são sempre descartados na importação
    expect(novo.reembolsos).toEqual([]);
    expect(repo.salvarFirestore).toHaveBeenCalledWith(expect.objectContaining({
      id: novo.id,
      reembolsos: []
    }));
  });

  // ── limparCache ───────────────────────────────────────────────────────────────

  it('limparCache: chama limparLocal e reseta currentId', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.limparCache();
    expect(repo.limparLocal).toHaveBeenCalled();
    expect(svc.getAtual()).toBeNull();
  });

  // ── sincronizar ───────────────────────────────────────────────────────────────

  it('sincronizar: delega para repo', async () => {
    await svc.sincronizar('user-1');
    expect(repo.sincronizar).toHaveBeenCalledWith('user-1');
  });

  it('sincronizar: preserva reembolso historico no raw de pre-morto e mantem projecao operacional vazia', async () => {
    const espolioSincronizado = criarEspolio({
      id: 'espolio-sync-premorto',
      userId: 'user-1',
      herdeiros: [
        { id: 'h1', nome: 'Ana', parentesco: 'Filho(a)', falecido: true, ascendenteId: null, representaId: null, comum: true }
      ],
      itensTestamento: [{ herdeiroId: 'h1', valor: 5_000 }],
      reembolsos: [{ id: 'r1', herdeiroId: 'h1', descricao: 'Despesa antiga', valor: 1_000 }]
    });
    repo.sincronizar.mockImplementation(async () => {
      repo.salvarLocal([espolioSincronizado]);
    });

    await svc.sincronizar('user-1');

    const rawAposSync = repo.listarLocal().find(x => x.id === 'espolio-sync-premorto');
    expect(rawAposSync?.reembolsos).toEqual([
      expect.objectContaining({ id: 'r1', herdeiroId: 'h1', valor: 1_000 })
    ]);

    const projetado = svc.listar().find(x => x.id === 'espolio-sync-premorto');
    expect(projetado?.itensTestamento).toEqual([]);
    expect(projetado?.reembolsos).toEqual([]);
  });

  it('listar: sanitiza testamento de pré-morto e projeta reembolsos: [] sem persistir', () => {
    repo.salvarLocal([criarEspolio({
      id: 'espolio-sync',
      userId: 'user-1',
      herdeiros: [
        { id: 'h1', nome: 'Ana', parentesco: 'Filho(a)', falecido: true, ascendenteId: null, representaId: null, comum: true }
      ],
      itensTestamento: [{ herdeiroId: 'h1', valor: 5_000 }],
      reembolsos: [{ id: 'r1', herdeiroId: 'h1', descricao: 'Despesa', valor: 1_000 }]
    })]);
    vi.clearAllMocks();

    const lista = svc.listar();

    expect(lista[0].itensTestamento).toEqual([]);
    expect(lista[0].reembolsos).toEqual([]); // projeção operacional sempre zero
    expect(repo.salvarLocal).not.toHaveBeenCalled();
    expect(repo.salvarFirestore).not.toHaveBeenCalled();
  });

  it('listar: projeta reembolsos: [] mesmo para herdeiro vivo com reembolso histórico', () => {
    repo.salvarLocal([criarEspolio({
      id: 'espolio-historico',
      herdeiros: [
        { id: 'h1', nome: 'Ana', parentesco: 'Filho(a)', falecido: false, ascendenteId: null, representaId: null, comum: true }
      ],
      reembolsos: [{ id: 'r1', herdeiroId: 'h1', descricao: 'Despesa', valor: 1_000 }]
    })]);
    vi.clearAllMocks();

    const lista = svc.listar();

    expect(lista[0].reembolsos).toEqual([]);
    expect(repo.salvarLocal).not.toHaveBeenCalled();
  });

  it('adicionarBem em espólio com reembolso histórico preserva reembolso no cache raw', () => {
    const espolioComReembolso = criarEspolio({
      id: 'e-historico',
      herdeiros: [
        { id: 'h1', nome: 'Ana', parentesco: 'Filho(a)', falecido: false, ascendenteId: null, representaId: null, comum: true }
      ],
      reembolsos: [{ id: 'r1', herdeiroId: 'h1', descricao: 'Despesa', valor: 1_000 }]
    });
    repo.salvarLocal([espolioComReembolso]);
    svc.setAtual('e-historico');
    vi.clearAllMocks();

    svc.adicionarBem('Casa', 'Imóvel', 100_000, 'comum');

    const savedLista: Espolio[] = repo.salvarLocal.mock.calls[0][0];
    const saved = savedLista.find((e: Espolio) => e.id === 'e-historico');
    expect(saved?.reembolsos).toEqual([
      expect.objectContaining({ id: 'r1', valor: 1_000 })
    ]);
  });

  // ── herdeiros ─────────────────────────────────────────────────────────────────

  it('adicionarHerdeiro: adiciona ao espólio atual', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Ana', 'Filho(a)');
    expect(svc.getAtual()?.herdeiros).toHaveLength(1);
    expect(svc.getAtual()?.herdeiros[0].nome).toBe('Ana');
  });

  it('adicionarHerdeiro: não lança quando sem espólio', () => {
    expect(() => svc.adicionarHerdeiro('Ana', 'Filho(a)')).not.toThrow();
  });

  it('atualizarHerdeiro: atualiza campos do herdeiro', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Ana', 'Filho(a)');
    const id = svc.getAtual()!.herdeiros[0].id;
    svc.atualizarHerdeiro(id, 'Ana Clara', 'Neto(a)', true);
    const h = svc.getAtual()!.herdeiros[0];
    expect(h.nome).toBe('Ana Clara');
    expect(h.parentesco).toBe('Neto(a)');
    expect(h.falecido).toBe(true);
  });

  it('atualizarHerdeiro: ao marcar pre-morto remove testamento vinculado', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Ana', 'Filho(a)');
    svc.adicionarHerdeiro('Bruno', 'Filho(a)');
    const [ana, bruno] = svc.getAtual()!.herdeiros;

    svc.salvarTestamento([
      { herdeiroId: ana.id, valor: 5_000 },
      { herdeiroId: bruno.id, valor: 3_000 }
    ]);

    svc.atualizarHerdeiro(ana.id, 'Ana', 'Filho(a)', true, null, null, true);

    expect(svc.getAtual()!.itensTestamento).toEqual([
      expect.objectContaining({ herdeiroId: bruno.id, valor: 3_000 })
    ]);
  });

  it('atualizarHerdeiro: ao marcar pre-morto preserva reembolso histórico do cache raw', () => {
    const e = svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Ana', 'Filho(a)');
    svc.adicionarHerdeiro('Bruno', 'Filho(a)');
    const [ana, bruno] = svc.getAtual()!.herdeiros;
    const rawLista = [{ ...svc.getAtual()!, reembolsos: [
      { id: 'r1', herdeiroId: ana.id, descricao: 'Despesa Ana', valor: 2_000 },
      { id: 'r2', herdeiroId: bruno.id, descricao: 'Despesa Bruno', valor: 1_000 }
    ] }];
    repo.salvarLocal(rawLista);
    svc.setAtual(e.id);
    vi.clearAllMocks();

    svc.atualizarHerdeiro(ana.id, 'Ana', 'Filho(a)', true, null, null, true);

    const savedLista: Espolio[] = repo.salvarLocal.mock.calls[0][0];
    const saved = savedLista.find((x: Espolio) => x.id === e.id);
    expect(saved?.reembolsos).toEqual([
      expect.objectContaining({ herdeiroId: ana.id, valor: 2_000 }),
      expect.objectContaining({ herdeiroId: bruno.id, valor: 1_000 })
    ]);
  });

  it('listar: projeta reembolsos como [] mesmo com reembolso histórico de herdeiro pré-morto no raw', () => {
    const e = svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Ana', 'Filho(a)');
    const [ana] = svc.getAtual()!.herdeiros;
    const rawComReembolso = [{ ...svc.getAtual()!, reembolsos: [
      { id: 'r1', herdeiroId: ana.id, descricao: 'Despesa Ana', valor: 2_000 }
    ] }];
    repo.salvarLocal(rawComReembolso);
    svc.setAtual(e.id);

    svc.atualizarHerdeiro(ana.id, 'Ana', 'Filho(a)', true, null, null, true);

    const projetado = svc.listar().find(x => x.id === e.id);
    expect(projetado?.reembolsos).toEqual([]);
  });

  it('persiste natureza do irmão ao adicionar e atualizar herdeiro', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Carlos', 'Irmão/Irmã', false, null, null, true, 'UNILATERAL');

    const id = svc.getAtual()!.herdeiros[0].id;
    expect(svc.getAtual()!.herdeiros[0].natureza).toBe('UNILATERAL');

    svc.atualizarHerdeiro(id, 'Carlos', 'Irmão/Irmã', false, null, null, true, 'BILATERAL');

    expect(svc.getAtual()!.herdeiros[0].natureza).toBe('BILATERAL');
  });

  it('removerHerdeiro: remove herdeiro pelo id', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Ana', 'Filho(a)');
    const id = svc.getAtual()!.herdeiros[0].id;
    svc.removerHerdeiro(id);
    expect(svc.getAtual()?.herdeiros).toHaveLength(0);
  });

  describe('removerHerdeiro - cascade', () => {
    it('remove colacoes vinculadas ao herdeiro excluido', () => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      svc.adicionarHerdeiro('Ana', 'Filho(a)');
      svc.adicionarHerdeiro('Bruno', 'Filho(a)');

      const [ana, bruno] = svc.getAtual()!.herdeiros;
      svc.adicionarColacao(ana.id, 'Doacao', 3_000);
      svc.adicionarColacao(bruno.id, 'Doacao', 4_000);

      svc.removerHerdeiro(ana.id);

      expect(svc.getAtual()!.colacoes).toEqual([
        expect.objectContaining({ herdeiroId: bruno.id, valor: 4_000 })
      ]);
    });

    it('remove reembolsos históricos vinculados ao herdeiro excluido do cache raw', () => {
      const e = svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      svc.adicionarHerdeiro('Ana', 'Filho(a)');
      svc.adicionarHerdeiro('Bruno', 'Filho(a)');
      const [ana, bruno] = svc.getAtual()!.herdeiros;

      // Seed reembolsos diretamente no cache raw
      const rawLista = [{ ...svc.getAtual()!, reembolsos: [
        { id: 'r1', herdeiroId: ana.id, descricao: 'Despesa Ana', valor: 2_000 },
        { id: 'r2', herdeiroId: bruno.id, descricao: 'Despesa Bruno', valor: 1_000 }
      ] }];
      repo.salvarLocal(rawLista);
      svc.setAtual(e.id);
      vi.clearAllMocks();

      svc.removerHerdeiro(ana.id);

      const savedLista: Espolio[] = repo.salvarLocal.mock.calls[0][0];
      const saved = savedLista.find((x: Espolio) => x.id === e.id);
      expect(saved?.reembolsos).toEqual([
        expect.objectContaining({ herdeiroId: bruno.id, valor: 1_000 })
      ]);
    });

    it('remove itens de testamento vinculados ao herdeiro excluido', () => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      svc.adicionarHerdeiro('Ana', 'Filho(a)');
      svc.adicionarHerdeiro('Bruno', 'Filho(a)');

      const [ana, bruno] = svc.getAtual()!.herdeiros;
      svc.salvarTestamento([
        { herdeiroId: ana.id, valor: 5_000 },
        { herdeiroId: bruno.id, valor: 2_500 }
      ]);

      svc.removerHerdeiro(ana.id);

      expect(svc.getAtual()!.itensTestamento).toEqual([
        expect.objectContaining({ herdeiroId: bruno.id, valor: 2_500 })
      ]);
    });

    it('remove atribuicoes do herdeiro excluido e invalida a divisao manual restante', () => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      svc.adicionarHerdeiro('Ana', 'Filho(a)');
      svc.adicionarHerdeiro('Bruno', 'Filho(a)');
      svc.adicionarBem('Apartamento', 'Imóvel', 100_000, 'particular');

      const [ana, bruno] = svc.getAtual()!.herdeiros;
      const bemId = svc.getAtual()!.bens[0].id;
      svc.salvarDivisao([
        { herdeiroId: ana.id, bemId, percentual: 50 },
        { herdeiroId: bruno.id, bemId, percentual: 50 }
      ]);

      svc.removerHerdeiro(ana.id);

      expect(svc.getAtual()!.atribuicoes).toEqual([]);
    });

    it('remove descendente via ascendenteId ao excluir ascendente (Filho → Neto)', () => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      svc.adicionarHerdeiro('Pai', 'Filho(a)');
      const pai = svc.getAtual()!.herdeiros[0];

      svc.adicionarHerdeiro('Neto', 'Neto(a)');
      const neto = svc.getAtual()!.herdeiros.find(h => h.nome === 'Neto')!;
      svc.atualizarHerdeiro(neto.id, neto.nome, neto.parentesco, neto.falecido, pai.id, neto.representaId, neto.comum);

      svc.removerHerdeiro(pai.id);

      expect(svc.getAtual()!.herdeiros.find(h => h.nome === 'Neto')).toBeUndefined();
    });

    it('remove sobrinho ao excluir irmão vinculado (Irmão → Sobrinho)', () => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      svc.adicionarHerdeiro('Carlos', 'Irmão/Irmã', true);
      const irmao = svc.getAtual()!.herdeiros[0];

      svc.adicionarHerdeiro('Pedro', 'Sobrinho(a)');
      const sobrinho = svc.getAtual()!.herdeiros.find(h => h.nome === 'Pedro')!;
      svc.atualizarHerdeiro(sobrinho.id, sobrinho.nome, sobrinho.parentesco, sobrinho.falecido, irmao.id, null, sobrinho.comum);

      svc.removerHerdeiro(irmao.id);

      expect(svc.getAtual()!.herdeiros.find(h => h.nome === 'Pedro')).toBeUndefined();
    });

    it('remove cadeia transitiva: Irmão → Sobrinho → Outro', () => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      svc.adicionarHerdeiro('Carlos', 'Irmão/Irmã', true);
      const irmao = svc.getAtual()!.herdeiros[0];

      svc.adicionarHerdeiro('Pedro', 'Sobrinho(a)', true);
      const sobrinho = svc.getAtual()!.herdeiros.find(h => h.nome === 'Pedro')!;
      svc.atualizarHerdeiro(sobrinho.id, sobrinho.nome, sobrinho.parentesco, sobrinho.falecido, null, irmao.id, sobrinho.comum);

      svc.adicionarHerdeiro('Maria', 'Outro');
      const outro = svc.getAtual()!.herdeiros.find(h => h.nome === 'Maria')!;
      svc.atualizarHerdeiro(outro.id, outro.nome, outro.parentesco, outro.falecido, null, sobrinho.id, outro.comum);

      svc.removerHerdeiro(irmao.id);

      const restantes = svc.getAtual()!.herdeiros.map(h => h.nome);
      expect(restantes).not.toContain('Pedro');
      expect(restantes).not.toContain('Maria');
    });

    it('remove neto legado vinculado apenas por representaId', () => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      svc.adicionarHerdeiro('Pai', 'Filho(a)', true);
      const pai = svc.getAtual()!.herdeiros[0];

      svc.adicionarHerdeiro('Neto', 'Neto(a)');
      const neto = svc.getAtual()!.herdeiros.find(h => h.nome === 'Neto')!;
      svc.atualizarHerdeiro(neto.id, neto.nome, neto.parentesco, neto.falecido, null, pai.id, neto.comum);

      svc.removerHerdeiro(pai.id);

      expect(svc.getAtual()!.herdeiros.find(h => h.nome === 'Neto')).toBeUndefined();
    });

    it('anula representaId residual em herdeiro sem vínculo sucessório direto', () => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      svc.adicionarHerdeiro('Pai', 'Filho(a)', true);
      const pai = svc.getAtual()!.herdeiros[0];

      svc.adicionarHerdeiro('Bruno', 'Primo(a)');
      const primo = svc.getAtual()!.herdeiros.find(h => h.nome === 'Bruno')!;
      svc.atualizarHerdeiro(primo.id, primo.nome, primo.parentesco, primo.falecido, null, pai.id, primo.comum);

      svc.removerHerdeiro(pai.id);

      const primoAtual = svc.getAtual()!.herdeiros.find(h => h.nome === 'Bruno')!;
      expect(primoAtual).toBeDefined();
      expect(primoAtual.representaId).toBeNull();
    });
  });

  // ── bens ──────────────────────────────────────────────────────────────────────

  it('adicionarBem: adiciona bem ao espólio atual', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarBem('Imóvel', 'Imóvel', 100_000, 'comum');
    expect(svc.getAtual()?.bens).toHaveLength(1);
  });

  it('removerBem: remove bem pelo id', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarBem('Imóvel', 'Imóvel', 100_000, 'comum');
    const id = svc.getAtual()!.bens[0].id;
    svc.removerBem(id);
    expect(svc.getAtual()?.bens).toHaveLength(0);
  });

  it('atualizarBem: atualiza campos do bem', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarBem('Imóvel', 'Imóvel', 100_000, 'comum');
    const id = svc.getAtual()!.bens[0].id;
    svc.atualizarBem(id, 'Casa', 'Imóvel', 200_000, 'particular');
    const bem = svc.getAtual()!.bens[0];
    expect(bem.descricao).toBe('Casa');
    expect(bem.valor).toBe(200_000);
    expect(bem.natureza).toBe('particular');
  });

  it('adicionarBem Imóvel: ufItcmd inicializado com estadoItcmd do espólio', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null, estadoItcmd: 'RS' });
    svc.adicionarBem('Apartamento', 'Imóvel', 200_000, 'particular');
    const bem = svc.getAtual()!.bens[0];
    expect(bem.ufItcmd).toBe('RS');
  });

  it('adicionarBem Imóvel: ufItcmd explícita sobrepõe estadoItcmd do espólio', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null, estadoItcmd: 'RS' });
    svc.adicionarBem('Sítio em SP', 'Imóvel', 500_000, 'particular', 'SP');
    const bem = svc.getAtual()!.bens[0];
    expect(bem.ufItcmd).toBe('SP');
  });

  it('adicionarBem não-Imóvel: ufItcmd permanece null', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null, estadoItcmd: 'RS' });
    svc.adicionarBem('Poupança', 'Dinheiro', 10_000, 'particular');
    const bem = svc.getAtual()!.bens[0];
    expect(bem.ufItcmd).toBeNull();
  });

  it('atualizarBem: tipo não é alterado (imutável após criação)', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarBem('Casa', 'Imóvel', 100_000, 'particular');
    const id = svc.getAtual()!.bens[0].id;
    svc.atualizarBem(id, 'Casa', 'Dinheiro', 100_000, 'particular'); // tenta mudar para Dinheiro
    expect(svc.getAtual()!.bens[0].tipo).toBe('Imóvel'); // tipo original preservado
  });

  it('atualizarBem Imóvel: atualiza ufItcmd quando fornecido', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null, estadoItcmd: 'RS' });
    svc.adicionarBem('Sítio', 'Imóvel', 300_000, 'particular');
    const id = svc.getAtual()!.bens[0].id;
    svc.atualizarBem(id, 'Sítio', 'Imóvel', 300_000, 'particular', 'SP');
    expect(svc.getAtual()!.bens[0].ufItcmd).toBe('SP');
  });

  // ── dívidas ───────────────────────────────────────────────────────────────────

  it('adicionarDivida: adiciona dívida ao espólio atual', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarDivida('Empréstimo', 10_000);
    expect(svc.getAtual()?.dividas).toHaveLength(1);
  });

  it('atualizarDivida: atualiza campos da dívida', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarDivida('Emp', 10_000);
    const id = svc.getAtual()!.dividas[0].id;
    svc.atualizarDivida(id, 'Débitos fiscais', 20_000);
    const d = svc.getAtual()!.dividas[0];
    expect(d.descricao).toBe('Débitos fiscais');
    expect(d.valor).toBe(20_000);
  });

  it('removerDivida: remove dívida pelo id', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarDivida('Emp', 10_000);
    const id = svc.getAtual()!.dividas[0].id;
    svc.removerDivida(id);
    expect(svc.getAtual()?.dividas).toHaveLength(0);
  });

  // ── testamento ────────────────────────────────────────────────────────────────

  it('salvarTestamento: substitui itens do testamento', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Ana', 'Filho(a)');
    const herdeiroId = svc.getAtual()!.herdeiros[0].id;
    const itens: ItemTestamento[] = [{ herdeiroId, valor: 5_000 }];
    svc.salvarTestamento(itens);
    expect(svc.getAtual()?.itensTestamento).toEqual([
      expect.objectContaining({ herdeiroId, valor: 5_000 })
    ]);
  });

  it('salvarTestamento: ignora herdeiro pre-morto', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Ana', 'Filho(a)', true);
    const ana = svc.getAtual()!.herdeiros[0];

    svc.salvarTestamento([{ herdeiroId: ana.id, valor: 5_000 }]);

    expect(svc.getAtual()?.itensTestamento).toEqual([]);
  });

  it('salvarTestamento: descarta item que causaria sobrealocacao testamentaria acima de 100% por bem', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Ana', 'Filho(a)');
    svc.adicionarHerdeiro('Bob', 'Filho(a)');
    svc.adicionarBem('Imóvel', 'Imóvel', 100_000, 'comum');
    const espolio = svc.getAtual()!;
    const bemId = espolio.bens[0].id;
    const anaId = espolio.herdeiros[0].id;
    const bobId = espolio.herdeiros[1].id;

    svc.salvarTestamento([
      { herdeiroId: anaId, bemId, modo: 'percentual', percentualBem: 70, valor: 70_000 },
      { herdeiroId: bobId, bemId, modo: 'percentual', percentualBem: 50, valor: 50_000 },
    ]);

    const itens = svc.getAtual()!.itensTestamento;
    expect(itens).toHaveLength(1);
    expect(itens[0].herdeiroId).toBe(anaId);
  });

  it('salvarTestamento: atribuicao manual existente nao bloqueia o item novo, pois a divisao manual e invalidada', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Ana', 'Filho(a)');
    svc.adicionarHerdeiro('Bob', 'Filho(a)');
    svc.adicionarBem('Imóvel', 'Imóvel', 100_000, 'comum');
    const espolio = svc.getAtual()!;
    const bemId = espolio.bens[0].id;
    const anaId = espolio.herdeiros[0].id;
    const bobId = espolio.herdeiros[1].id;

    svc.salvarDivisao([{ bemId, herdeiroId: bobId, percentual: 70, origem: 'MANUAL' }]);

    svc.salvarTestamento([
      { herdeiroId: anaId, bemId, modo: 'percentual', percentualBem: 50, valor: 50_000 },
    ]);

    const atual = svc.getAtual()!;
    expect(atual.itensTestamento).toHaveLength(1);
    expect(atual.atribuicoes).toEqual([
      expect.objectContaining({ herdeiroId: anaId, bemId, percentual: 50, origem: 'TESTAMENTO' })
    ]);
  });

  it('salvarTestamento: substitui item anterior com mesmo bemId + herdeiroId', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Ana', 'Filho(a)');
    svc.adicionarBem('Imóvel', 'Imóvel', 100_000, 'comum');
    const espolio = svc.getAtual()!;
    const herdeiroId = espolio.herdeiros[0].id;
    const bemId = espolio.bens[0].id;

    svc.salvarTestamento([
      { id: 'it-1', herdeiroId, bemId, modo: 'valor', valor: 30_000 },
    ]);
    svc.salvarTestamento([
      { id: 'it-1', herdeiroId, bemId, modo: 'valor', valor: 30_000 },
      { id: 'it-2', herdeiroId, bemId, modo: 'percentual', percentualBem: 50, valor: 50_000 },
    ]);

    const itens = svc.getAtual()!.itensTestamento;
    expect(itens).toHaveLength(1);
    expect(itens[0].percentualBem).toBe(50);
  });

  it('salvarTestamento: substituicao funciona quando antigo era percentual e novo e valor', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Ana', 'Filho(a)');
    svc.adicionarBem('Imóvel', 'Imóvel', 100_000, 'comum');
    const espolio = svc.getAtual()!;
    const herdeiroId = espolio.herdeiros[0].id;
    const bemId = espolio.bens[0].id;

    svc.salvarTestamento([
      { id: 'it-1', herdeiroId, bemId, modo: 'percentual', percentualBem: 30, valor: 30_000 },
    ]);
    svc.salvarTestamento([
      { id: 'it-1', herdeiroId, bemId, modo: 'percentual', percentualBem: 30, valor: 30_000 },
      { id: 'it-2', herdeiroId, bemId, modo: 'valor', valor: 50_000 },
    ]);

    const itens = svc.getAtual()!.itensTestamento;
    expect(itens).toHaveLength(1);
    expect(itens[0].modo).toBe('valor');
    expect(itens[0].valor).toBe(50_000);
  });

  it('salvarTestamento: substituicao funciona quando antigo era valor e novo e percentual', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Ana', 'Filho(a)');
    svc.adicionarBem('Imóvel', 'Imóvel', 100_000, 'comum');
    const espolio = svc.getAtual()!;
    const herdeiroId = espolio.herdeiros[0].id;
    const bemId = espolio.bens[0].id;

    svc.salvarTestamento([
      { id: 'it-1', herdeiroId, bemId, modo: 'valor', valor: 30_000 },
    ]);
    svc.salvarTestamento([
      { id: 'it-1', herdeiroId, bemId, modo: 'valor', valor: 30_000 },
      { id: 'it-2', herdeiroId, bemId, modo: 'percentual', percentualBem: 50, valor: 50_000 },
    ]);

    const itens = svc.getAtual()!.itensTestamento;
    expect(itens).toHaveLength(1);
    expect(itens[0].modo).toBe('percentual');
    expect(itens[0].percentualBem).toBe(50);
  });

  it('salvarTestamento: sincronizacao deixa apenas uma atribuicao TESTAMENTO para a chave substituida', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Ana', 'Filho(a)');
    svc.adicionarBem('Imóvel', 'Imóvel', 100_000, 'comum');
    const espolio = svc.getAtual()!;
    const herdeiroId = espolio.herdeiros[0].id;
    const bemId = espolio.bens[0].id;

    svc.salvarTestamento([
      { id: 'it-1', herdeiroId, bemId, modo: 'percentual', percentualBem: 30, valor: 30_000 },
    ]);
    svc.salvarTestamento([
      { id: 'it-1', herdeiroId, bemId, modo: 'percentual', percentualBem: 30, valor: 30_000 },
      { id: 'it-2', herdeiroId, bemId, modo: 'percentual', percentualBem: 50, valor: 50_000 },
    ]);

    const atribuicoes = svc.getAtual()!.atribuicoes.filter(a => a.origem === 'TESTAMENTO');
    expect(atribuicoes).toHaveLength(1);
    expect(atribuicoes[0].percentual).toBe(50);
    expect(atribuicoes[0].itemTestamentoId).toBe('it-2');
  });

  it('salvarTestamento: itens para pessoas ou bens diferentes nao sao removidos', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Ana', 'Filho(a)');
    svc.adicionarHerdeiro('Bob', 'Filho(a)');
    svc.adicionarBem('Imóvel', 'Imóvel', 100_000, 'comum');
    svc.adicionarBem('Veículo', 'Veículo', 50_000, 'comum');
    const espolio = svc.getAtual()!;
    const anaId = espolio.herdeiros[0].id;
    const bobId = espolio.herdeiros[1].id;
    const bem1Id = espolio.bens[0].id;
    const bem2Id = espolio.bens[1].id;

    svc.salvarTestamento([
      { id: 'it-1', herdeiroId: anaId, bemId: bem1Id, modo: 'percentual', percentualBem: 30, valor: 30_000 },
    ]);
    svc.salvarTestamento([
      { id: 'it-1', herdeiroId: anaId, bemId: bem1Id, modo: 'percentual', percentualBem: 30, valor: 30_000 },
      { id: 'it-2', herdeiroId: anaId, bemId: bem1Id, modo: 'percentual', percentualBem: 50, valor: 50_000 },
      { id: 'it-3', herdeiroId: bobId, bemId: bem1Id, modo: 'percentual', percentualBem: 20, valor: 20_000 },
      { id: 'it-4', herdeiroId: anaId, bemId: bem2Id, modo: 'percentual', percentualBem: 40, valor: 20_000 },
    ]);

    const itens = svc.getAtual()!.itensTestamento;
    expect(itens).toHaveLength(3);
    const chaves = itens.map(i => `${i.bemId}::${i.herdeiroId}`);
    expect(chaves).toContain(`${bem1Id}::${anaId}`);
    expect(chaves).toContain(`${bem1Id}::${bobId}`);
    expect(chaves).toContain(`${bem2Id}::${anaId}`);
  });

  // ── colações ──────────────────────────────────────────────────────────────────

  it('adicionarColacao: adiciona colação ao espólio', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarColacao('h1', 'Doação', 3_000);
    expect(svc.getAtual()?.colacoes).toHaveLength(1);
  });

  it('atualizarColacao: atualiza campos da colação', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarColacao('h1', 'Doação', 3_000);
    const id = svc.getAtual()!.colacoes![0].id;
    svc.atualizarColacao(id, 'h2', 'Adiantamento', 5_000);
    const c = svc.getAtual()!.colacoes![0];
    expect(c.herdeiroId).toBe('h2');
    expect(c.valor).toBe(5_000);
  });

  it('removerColacao: remove colação pelo id', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarColacao('h1', 'Doação', 3_000);
    const id = svc.getAtual()!.colacoes![0].id;
    svc.removerColacao(id);
    expect(svc.getAtual()?.colacoes).toHaveLength(0);
  });

  // ── reembolsos (desativados) ─────────────────────────────────────────────────

  it('adicionarReembolso: sempre retorna false sem salvar (funcionalidade desativada)', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Ana', 'Filho(a)');
    const herdeiroId = svc.getAtual()!.herdeiros[0].id;
    vi.clearAllMocks();

    const resultado = svc.adicionarReembolso(herdeiroId, 'Despesa', 2_000);

    expect(resultado).toBe(false);
    expect(repo.salvarLocal).not.toHaveBeenCalled();
    expect(svc.getAtual()?.reembolsos).toEqual([]);
  });

  it('adicionarReembolso: retorna false mesmo para herdeiro vivo (desativado globalmente)', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.adicionarHerdeiro('Ana', 'Filho(a)', false);
    const ana = svc.getAtual()!.herdeiros[0];

    const resultado = svc.adicionarReembolso(ana.id, 'Despesa', 2_000);

    expect(resultado).toBe(false);
    expect(svc.getAtual()?.reembolsos).toEqual([]);
  });

  it('atualizarReembolso: sempre retorna false, não modifica (funcionalidade desativada)', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    const e = svc.getAtual()!;
    // Seed reembolso no cache raw
    repo.salvarLocal([{ ...e, reembolsos: [{ id: 'r1', herdeiroId: 'h1', descricao: 'Despesa', valor: 2_000 }] }]);
    vi.clearAllMocks();

    const resultado = svc.atualizarReembolso('r1', 'h1', 'Funeral', 9_000);

    expect(resultado).toBe(false);
    expect(repo.salvarLocal).not.toHaveBeenCalled();
  });

  it('removerReembolso: remove reembolso histórico do cache raw pelo id', () => {
    const e = svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    repo.salvarLocal([{ ...e, reembolsos: [{ id: 'r1', herdeiroId: 'h1', descricao: 'Despesa', valor: 2_000 }] }]);
    svc.setAtual(e.id);
    vi.clearAllMocks();

    svc.removerReembolso('r1');

    const savedLista: Espolio[] = repo.salvarLocal.mock.calls[0][0];
    const saved = savedLista.find((x: Espolio) => x.id === e.id);
    expect(saved?.reembolsos).toEqual([]);
  });

  // ── divisão ───────────────────────────────────────────────────────────────────

  it('salvarDivisao: persiste atribuições no espólio', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    const atribuicoes: Atribuicao[] = [{ herdeiroId: 'h1', bemId: 'b1', percentual: 100 }];
    svc.salvarDivisao(atribuicoes);
    expect(svc.getAtual()?.atribuicoes).toEqual(atribuicoes);
  });

  // ── metadados ─────────────────────────────────────────────────────────────────

  it('registrarAceiteDisclaimer: grava disclaimerAceitoEm com ISO string', () => {
    const e = svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.registrarAceiteDisclaimer(e.id);
    const saved = svc.listar().find(x => x.id === e.id);
    expect(saved?.disclaimerAceitoEm).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('atualizarEspolio: atualiza metadados do espólio atual', () => {
    svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
    svc.atualizarEspolio({ nomeCalculo: 'Novo Cálculo', nomeFalecido: 'Maria', dataFalecimento: '2025-06-01', temConjuge: true, regimeBens: 'comunhao_universal', estadoItcmd: 'SP' });
    const e = svc.getAtual()!;
    expect(e.nomeCalculo).toBe('Novo Cálculo');
    expect(e.temConjuge).toBe(true);
    expect(e.estadoItcmd).toBe('SP');
  });

  // ── validação defensiva ───────────────────────────────────────────────────────

  describe('validacao defensiva: texto fora do limite nao persiste', () => {
    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('criar: nomeCalculo acima de 30 lanca excecao sem persistir', () => {
      expect(() => svc.criar({
        nomeCalculo: 'a'.repeat(31),
        nomeFalecido: 'Y',
        dataFalecimento: '2024-01-01',
        temConjuge: false,
        regimeBens: null
      })).toThrow();
      expect(repo.salvarLocal).not.toHaveBeenCalled();
    });

    it('criar: nomeFalecido acima de 30 lanca excecao sem persistir', () => {
      expect(() => svc.criar({
        nomeCalculo: 'X',
        nomeFalecido: 'b'.repeat(31),
        dataFalecimento: '2024-01-01',
        temConjuge: false,
        regimeBens: null
      })).toThrow();
      expect(repo.salvarLocal).not.toHaveBeenCalled();
    });

    it('adicionarHerdeiro: nome acima de 30 lanca excecao sem persistir', () => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      repo.salvarLocal.mockClear();
      expect(() => svc.adicionarHerdeiro('c'.repeat(31), 'Filho')).toThrow();
      expect(repo.salvarLocal).not.toHaveBeenCalled();
    });

    it('atualizarHerdeiro: nome acima de 30 lanca excecao sem persistir', () => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      svc.adicionarHerdeiro('João', 'Filho');
      const id = svc.getAtual()!.herdeiros[0].id;
      repo.salvarLocal.mockClear();
      expect(() => svc.atualizarHerdeiro(id, 'd'.repeat(31), 'Filho')).toThrow();
      expect(repo.salvarLocal).not.toHaveBeenCalled();
    });

    it('adicionarBem: descricao acima de 30 lanca excecao sem persistir', () => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      repo.salvarLocal.mockClear();
      expect(() => svc.adicionarBem('e'.repeat(31), 'Imóvel', 100, 'comum')).toThrow();
      expect(repo.salvarLocal).not.toHaveBeenCalled();
    });

    it('adicionarDivida: valor negativo lanca excecao sem persistir', () => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      repo.salvarLocal.mockClear();
      expect(() => svc.adicionarDivida('Dívida', -100)).toThrow();
      expect(repo.salvarLocal).not.toHaveBeenCalled();
    });

    it('adicionarDivida: valor acima do teto lanca excecao sem persistir', () => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      repo.salvarLocal.mockClear();
      expect(() => svc.adicionarDivida('Dívida', 1_000_000_000)).toThrow();
      expect(repo.salvarLocal).not.toHaveBeenCalled();
    });

    it('adicionarColacao: descricao acima de 30 lanca excecao sem persistir', () => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      repo.salvarLocal.mockClear();
      expect(() => svc.adicionarColacao('h1', 'f'.repeat(31), 100)).toThrow();
      expect(repo.salvarLocal).not.toHaveBeenCalled();
    });

    it('adicionarColacao: valor zero lanca excecao sem persistir', () => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      repo.salvarLocal.mockClear();
      expect(() => svc.adicionarColacao('h1', 'Doação', 0)).toThrow();
      expect(repo.salvarLocal).not.toHaveBeenCalled();
    });

    it('atualizarEspolio: nomeCalculo acima de 30 lanca excecao sem persistir', () => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      repo.salvarLocal.mockClear();
      expect(() => svc.atualizarEspolio({
        nomeCalculo: 'g'.repeat(31),
        nomeFalecido: 'Y',
        dataFalecimento: '2024-01-01',
        temConjuge: false,
        regimeBens: null,
        estadoItcmd: null
      })).toThrow();
      expect(repo.salvarLocal).not.toHaveBeenCalled();
    });

    it('salvarTestamento: item com valor invalido lanca excecao sem persistir', () => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      repo.salvarLocal.mockClear();
      const itens: ItemTestamento[] = [{ id: '1', herdeiroId: 'h1', bemId: null, modo: 'valor', valor: -500, percentualBem: null }];
      expect(() => svc.salvarTestamento(itens)).toThrow();
      expect(repo.salvarLocal).not.toHaveBeenCalled();
    });
  });

  // ── Observações ────────────────────────────────────────────────────────────────

  describe('CRUD de observacoes', () => {
    const LIMITE_LONGO = LIMITE_CARACTERES_TEXTO[TipoLimiteTexto.TEXTO_LONGO];

    beforeEach(() => {
      svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      repo.salvarLocal.mockClear();
      repo.salvarFirestore.mockClear();
    });

    it('adicionarObservacao: cria item com UUID e persiste', () => {
      svc.adicionarObservacao('Nota do caso');
      const obs = svc.getAtual()?.observacoes ?? [];
      expect(obs).toHaveLength(1);
      expect(obs[0].texto).toBe('Nota do caso');
      expect(obs[0].resolvida).toBe(false);
      expect(obs[0].id).toMatch(/^[0-9a-f-]{36}$/);
      expect(repo.salvarLocal).toHaveBeenCalled();
    });

    it('atualizarObservacao: altera somente o texto do item correto', () => {
      svc.adicionarObservacao('Nota original');
      const id = svc.getAtual()!.observacoes[0].id;
      repo.salvarLocal.mockClear();

      svc.atualizarObservacao(id, 'Nota editada');

      const obs = svc.getAtual()?.observacoes ?? [];
      expect(obs[0].texto).toBe('Nota editada');
      expect(obs[0].resolvida).toBe(false);
      expect(repo.salvarLocal).toHaveBeenCalled();
    });

    it('alternarObservacaoResolvida: altera somente o status do item', () => {
      svc.adicionarObservacao('Nota');
      const id = svc.getAtual()!.observacoes[0].id;
      repo.salvarLocal.mockClear();

      svc.alternarObservacaoResolvida(id, true);

      expect(svc.getAtual()?.observacoes[0].resolvida).toBe(true);
      expect(repo.salvarLocal).toHaveBeenCalled();
    });

    it('removerObservacao: filtra pelo id e persiste', () => {
      svc.adicionarObservacao('A remover');
      svc.adicionarObservacao('A manter');
      const idRemover = svc.getAtual()!.observacoes[1].id;
      repo.salvarLocal.mockClear();

      svc.removerObservacao(idRemover);

      const obs = svc.getAtual()?.observacoes ?? [];
      expect(obs).toHaveLength(1);
      expect(obs[0].texto).toBe('A manter');
      expect(repo.salvarLocal).toHaveBeenCalled();
    });

    it('atualizarObservacao: nao persiste quando id nao existe', () => {
      svc.adicionarObservacao('Nota');
      repo.salvarLocal.mockClear();

      svc.atualizarObservacao('id-inexistente', 'Novo texto');

      expect(repo.salvarLocal).not.toHaveBeenCalled();
    });

    it('alternarObservacaoResolvida: nao persiste quando id nao existe', () => {
      repo.salvarLocal.mockClear();
      svc.alternarObservacaoResolvida('id-inexistente', true);
      expect(repo.salvarLocal).not.toHaveBeenCalled();
    });

    it('removerObservacao: nao persiste quando id nao existe', () => {
      svc.adicionarObservacao('Nota existente');
      repo.salvarLocal.mockClear();

      svc.removerObservacao('id-inexistente');

      expect(repo.salvarLocal).not.toHaveBeenCalled();
      expect(svc.getAtual()?.observacoes).toHaveLength(1);
    });

    it(`adicionarObservacao: texto acima de TEXTO_LONGO (${LIMITE_LONGO}) lanca excecao sem persistir`, () => {
      expect(() => svc.adicionarObservacao('A'.repeat(LIMITE_LONGO + 1))).toThrow();
      expect(repo.salvarLocal).not.toHaveBeenCalled();
    });

    it(`atualizarObservacao: texto acima de TEXTO_LONGO (${LIMITE_LONGO}) lanca excecao sem persistir`, () => {
      svc.adicionarObservacao('Nota original');
      const id = svc.getAtual()!.observacoes[0].id;
      repo.salvarLocal.mockClear();
      expect(() => svc.atualizarObservacao(id, 'A'.repeat(LIMITE_LONGO + 1))).toThrow();
      expect(repo.salvarLocal).not.toHaveBeenCalled();
    });

    it('adicionarObservacao: nao persiste quando texto e whitespace-only', () => {
      svc.adicionarObservacao('   ');
      expect(repo.salvarLocal).not.toHaveBeenCalled();
      expect(svc.getAtual()?.observacoes).toHaveLength(0);
    });

    it('atualizarObservacao: nao persiste quando texto e whitespace-only', () => {
      svc.adicionarObservacao('Nota original');
      const id = svc.getAtual()!.observacoes[0].id;
      repo.salvarLocal.mockClear();

      svc.atualizarObservacao(id, '   ');

      expect(repo.salvarLocal).not.toHaveBeenCalled();
      expect(svc.getAtual()?.observacoes[0].texto).toBe('Nota original');
    });

    it('criar: inicializa observacoes como []', () => {
      expect(svc.getAtual()?.observacoes).toEqual([]);
    });

    it('importar: preserva observacoes do espolio importado', () => {
      const espolioOrigem = criarEspolio({
        observacoes: [observacao('Nota importada')]
      });
      const novo = svc.importar(espolioOrigem);
      expect(novo.observacoes).toHaveLength(1);
      expect(novo.observacoes[0].texto).toBe('Nota importada');
    });
  });

  // ── timestamps (createdAt / modifiedAt) ───────────────────────────────────────

  describe('timestamps createdAt e modifiedAt', () => {
    const ISO_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
    const AGORA = '2025-06-01T10:00:00.000Z';
    const DEPOIS = '2025-06-02T12:00:00.000Z';

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(AGORA));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('criar: preenche createdAt e modifiedAt com o mesmo ISO no momento da criacao', () => {
      const e = svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      expect(e.createdAt).toBe(AGORA);
      expect(e.modifiedAt).toBe(AGORA);
      expect(e.createdAt).toMatch(ISO_REGEX);
    });

    it('edicao normal: preserva createdAt existente e atualiza apenas modifiedAt', () => {
      const e = svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      vi.setSystemTime(new Date(DEPOIS));

      svc.atualizarEspolio({ nomeCalculo: 'Novo', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null, estadoItcmd: null });

      const atualizado = svc.getAtual()!;
      expect(atualizado.createdAt).toBe(AGORA);
      expect(atualizado.modifiedAt).toBe(DEPOIS);
    });

    it('legado: espolio sem createdAt recebe createdAt e modifiedAt iguais na primeira edicao do usuario', () => {
      const legado = criarEspolio({ id: 'legado-1' });
      delete (legado as Partial<typeof legado>).createdAt;
      delete (legado as Partial<typeof legado>).modifiedAt;
      repo.salvarLocal([legado]);
      svc.setAtual('legado-1');

      svc.adicionarBem('Casa', 'Imóvel', 100_000, 'comum');

      const saved = repo.salvarLocal.mock.calls[repo.salvarLocal.mock.calls.length - 1][0] as typeof legado[];
      const e = saved.find((x: typeof legado) => x.id === 'legado-1')!;
      expect(e.createdAt).toBe(AGORA);
      expect(e.modifiedAt).toBe(AGORA);
    });

    it('no-op nao altera timestamp nem persiste: atualizarObservacao com id inexistente', () => {
      const e = svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      vi.setSystemTime(new Date(DEPOIS));
      repo.salvarLocal.mockClear();

      svc.atualizarObservacao('id-inexistente', 'Novo texto');

      expect(repo.salvarLocal).not.toHaveBeenCalled();
      const atual = svc.getAtual()!;
      expect(atual.modifiedAt).toBe(AGORA);
    });

    it('no-op nao altera timestamp nem persiste: atualizarObservacao com texto whitespace-only', () => {
      const e = svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      svc.adicionarObservacao('Nota');
      const id = svc.getAtual()!.observacoes[0].id;
      vi.setSystemTime(new Date(DEPOIS));
      repo.salvarLocal.mockClear();

      svc.atualizarObservacao(id, '   ');

      expect(repo.salvarLocal).not.toHaveBeenCalled();
      const atual = svc.getAtual()!;
      expect(atual.modifiedAt).toBe(AGORA);
    });

    it('mutacao estrutural adicionarBem atualiza modifiedAt', () => {
      const e = svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      vi.setSystemTime(new Date(DEPOIS));

      svc.adicionarBem('Casa', 'Imóvel', 100_000, 'comum');

      const saved = repo.salvarLocal.mock.calls[repo.salvarLocal.mock.calls.length - 1][0] as typeof e[];
      const salvo = saved.find((x: typeof e) => x.id === e.id)!;
      expect(salvo.createdAt).toBe(AGORA);
      expect(salvo.modifiedAt).toBe(DEPOIS);
    });

    it('mutacao nao estrutural salvarDivisao atualiza modifiedAt', () => {
      const e = svc.criar({ nomeCalculo: 'X', nomeFalecido: 'Y', dataFalecimento: '2024-01-01', temConjuge: false, regimeBens: null });
      vi.setSystemTime(new Date(DEPOIS));

      svc.salvarDivisao([{ herdeiroId: 'h1', bemId: 'b1', percentual: 100 }]);

      const saved = repo.salvarLocal.mock.calls[repo.salvarLocal.mock.calls.length - 1][0] as typeof e[];
      const salvo = saved.find((x: typeof e) => x.id === e.id)!;
      expect(salvo.createdAt).toBe(AGORA);
      expect(salvo.modifiedAt).toBe(DEPOIS);
    });

    it('importar: preserva timestamps do payload quando ja existirem', () => {
      const criado = '2024-03-01T08:00:00.000Z';
      const modificado = '2024-04-01T09:00:00.000Z';
      const original = criarEspolio({ createdAt: criado, modifiedAt: modificado });

      const novo = svc.importar(original);

      expect(novo.createdAt).toBe(criado);
      expect(novo.modifiedAt).toBe(modificado);
    });

    it('importar: inicializa ambos timestamps quando payload nao tiver nenhum', () => {
      const original = criarEspolio();
      delete (original as Partial<typeof original>).createdAt;
      delete (original as Partial<typeof original>).modifiedAt;

      const novo = svc.importar(original);

      expect(novo.createdAt).toBe(AGORA);
      expect(novo.modifiedAt).toBe(AGORA);
    });

    it('importar: inicializa ambos timestamps quando payload tiver apenas createdAt', () => {
      const original = criarEspolio({ createdAt: '2024-01-01T00:00:00.000Z' });
      delete (original as Partial<typeof original>).modifiedAt;

      const novo = svc.importar(original);

      expect(novo.createdAt).toBe(AGORA);
      expect(novo.modifiedAt).toBe(AGORA);
    });

    it('importar: inicializa ambos timestamps quando payload tiver apenas modifiedAt', () => {
      const original = criarEspolio({ modifiedAt: '2024-06-01T00:00:00.000Z' });
      delete (original as Partial<typeof original>).createdAt;

      const novo = svc.importar(original);

      expect(novo.createdAt).toBe(AGORA);
      expect(novo.modifiedAt).toBe(AGORA);
    });
  });
  // ── Invalidação atômica da divisão manual ────────────────────────────────────

  describe('invalidacao atomica da divisao manual', () => {
    const ANA = 'h-ana';
    const BOB = 'h-bob';
    const manualLegado: Atribuicao = { bemId: 'b2', herdeiroId: BOB, percentual: 50 };
    const manualExplicita: Atribuicao = { bemId: 'b2', herdeiroId: ANA, percentual: 50, origem: 'MANUAL' };
    const testamentaria: Atribuicao = {
      bemId: 'b1', herdeiroId: ANA, percentual: 20, naturezaConjuge: 'HERANCA', origem: 'TESTAMENTO', itemTestamentoId: 't1'
    };
    const itemT1: ItemTestamento = { id: 't1', herdeiroId: ANA, bemId: 'b1', modo: 'percentual', percentualBem: 20, valor: 20_000 };

    let snapshots: Espolio[];

    function semear(overrides: Partial<Espolio> = {}): void {
      const e = criarEspolio({
        id: 'e-atomico',
        herdeiros: [filho('Ana', { id: ANA }), filho('Bob', { id: BOB })],
        bens: [{ ...bemComum(100_000), id: 'b1' }, { ...bemComum(60_000), id: 'b2' }],
        dividas: [{ id: 'd1', descricao: 'Divida', valor: 1_000 }],
        colacoes: [{ id: 'c1', herdeiroId: ANA, descricao: 'Doacao', valor: 500 }],
        itensTestamento: [{ ...itemT1 }],
        atribuicoes: [{ ...manualLegado }, { ...manualExplicita }, { ...testamentaria }],
        ...overrides
      });
      repo.salvarLocal([e]);
      svc.setAtual('e-atomico');
      repo.salvarLocal.mockClear();
      repo.salvarFirestore.mockClear();
      snapshots = [];
      repo.salvarFirestore.mockImplementation((esp: Espolio) => { snapshots.push(structuredClone(esp)); });
    }

    const mutacoes: Array<[string, () => void, boolean]> = [
      ['adicionarHerdeiro', () => svc.adicionarHerdeiro('Carla', 'Filho(a)'), true],
      ['atualizarHerdeiro', () => svc.atualizarHerdeiro(ANA, 'Ana Maria', 'Filho(a)'), true],
      ['removerHerdeiro', () => svc.removerHerdeiro(BOB), true],
      ['adicionarBem', () => svc.adicionarBem('Casa', 'Imóvel', 10_000, 'comum'), true],
      ['atualizarBem', () => svc.atualizarBem('b2', 'Casa 2', 'Imóvel', 70_000, 'comum'), true],
      ['removerBem', () => svc.removerBem('b2'), true],
      ['adicionarDivida', () => svc.adicionarDivida('Nova', 100), true],
      ['atualizarDivida', () => svc.atualizarDivida('d1', 'Divida', 2_000), true],
      ['removerDivida', () => svc.removerDivida('d1'), true],
      ['adicionarColacao', () => svc.adicionarColacao(BOB, 'Doacao', 100), true],
      ['atualizarColacao', () => svc.atualizarColacao('c1', ANA, 'Doacao', 900), true],
      ['removerColacao', () => svc.removerColacao('c1'), true],
      ['salvarTestamento (mesma lista)', () => svc.salvarTestamento([{ ...itemT1 }]), true],
    ];

    it.each(mutacoes)('%s: persiste uma unica vez o estado final sem atribuicoes manuais', (_nome, mutar) => {
      semear();

      mutar();

      expect(repo.salvarLocal).toHaveBeenCalledTimes(1);
      expect(repo.salvarFirestore).toHaveBeenCalledTimes(1);
      const persistido = snapshots[0].atribuicoes ?? [];
      expect(persistido.filter(a => (a.origem ?? 'MANUAL') !== 'TESTAMENTO')).toEqual([]);
      expect(persistido).toEqual([expect.objectContaining({ origem: 'TESTAMENTO', itemTestamentoId: 't1', bemId: 'b1', herdeiroId: ANA })]);
      const local = repo.listarLocal()[0].atribuicoes ?? [];
      expect(local).toEqual(persistido);
    });

    it('atualizarEspolio: edicao somente de nome, falecido, data e UF preserva a divisao manual', () => {
      semear();

      svc.atualizarEspolio({
        nomeCalculo: 'Novo nome', nomeFalecido: 'Outro', dataFalecimento: '2023-05-05',
        temConjuge: false, regimeBens: null, estadoItcmd: 'SP'
      });

      expect(repo.salvarLocal).toHaveBeenCalledTimes(1);
      expect(repo.salvarFirestore).toHaveBeenCalledTimes(1);
      expect(snapshots[0].atribuicoes).toEqual([manualLegado, manualExplicita, testamentaria]);
      expect(snapshots[0].nomeCalculo).toBe('Novo nome');
    });

    it('atualizarEspolio: mudar temConjuge invalida manuais e preserva testamentarias em uma unica persistencia', () => {
      semear();

      svc.atualizarEspolio({
        nomeCalculo: 'Teste', nomeFalecido: 'João Silva', dataFalecimento: '2024-01-01',
        temConjuge: true, regimeBens: 'comunhao_parcial', estadoItcmd: null
      });

      expect(repo.salvarLocal).toHaveBeenCalledTimes(1);
      expect(repo.salvarFirestore).toHaveBeenCalledTimes(1);
      expect(snapshots[0].atribuicoes).toEqual([testamentaria]);
    });

    it('atualizarEspolio: mudar somente regimeBens invalida manuais', () => {
      semear({ temConjuge: true, regimeBens: 'comunhao_parcial' });

      svc.atualizarEspolio({
        nomeCalculo: 'Teste', nomeFalecido: 'João Silva', dataFalecimento: '2024-01-01',
        temConjuge: true, regimeBens: 'separacao_convencional', estadoItcmd: null
      });

      expect(repo.salvarFirestore).toHaveBeenCalledTimes(1);
      expect(snapshots[0].atribuicoes).toEqual([testamentaria]);
    });

    it('salvarTestamento: item novo invalida manuais e reconstroi testamentarias antes de persistir', () => {
      semear();

      svc.salvarTestamento([
        { ...itemT1 },
        { id: 't2', herdeiroId: BOB, bemId: 'b2', modo: 'percentual', percentualBem: 40, valor: 24_000 }
      ]);

      expect(repo.salvarLocal).toHaveBeenCalledTimes(1);
      expect(repo.salvarFirestore).toHaveBeenCalledTimes(1);
      expect(snapshots[0].atribuicoes).toEqual([
        expect.objectContaining({ origem: 'TESTAMENTO', itemTestamentoId: 't1', percentual: 20 }),
        expect.objectContaining({ origem: 'TESTAMENTO', itemTestamentoId: 't2', bemId: 'b2', herdeiroId: BOB, percentual: 40 })
      ]);
    });

    it('salvarTestamento: remover o ultimo item invalida manuais e elimina testamentarias', () => {
      semear();

      svc.salvarTestamento([]);

      expect(repo.salvarLocal).toHaveBeenCalledTimes(1);
      expect(repo.salvarFirestore).toHaveBeenCalledTimes(1);
      expect(snapshots[0].itensTestamento).toEqual([]);
      expect(snapshots[0].atribuicoes).toEqual([]);
    });

    it('salvarTestamento: nao rejeita novo testamento por causa de atribuicao manual que sera removida', () => {
      semear({ atribuicoes: [{ bemId: 'b1', herdeiroId: BOB, percentual: 90, origem: 'MANUAL' }], itensTestamento: [] });

      svc.salvarTestamento([{ id: 't9', herdeiroId: ANA, bemId: 'b1', modo: 'percentual', percentualBem: 50, valor: 50_000 }]);

      expect(snapshots[0].itensTestamento).toHaveLength(1);
      expect(snapshots[0].atribuicoes).toEqual([expect.objectContaining({ origem: 'TESTAMENTO', itemTestamentoId: 't9', percentual: 50 })]);
    });

    it('removerHerdeiro: remove entidades do herdeiro e entrega estado consistente ao Firestore', () => {
      semear({
        colacoes: [{ id: 'c1', herdeiroId: BOB, descricao: 'Doacao', valor: 500 }],
        itensTestamento: [{ ...itemT1 }, { id: 't2', herdeiroId: BOB, bemId: 'b2', modo: 'percentual', percentualBem: 10, valor: 6_000 }]
      });

      svc.removerHerdeiro(BOB);

      expect(repo.salvarFirestore).toHaveBeenCalledTimes(1);
      expect(snapshots[0].herdeiros.map(h => h.id)).toEqual([ANA]);
      expect(snapshots[0].colacoes).toEqual([]);
      expect(snapshots[0].itensTestamento.map(i => i.id)).toEqual(['t1']);
      expect(snapshots[0].atribuicoes).toEqual([testamentaria]);
    });
  });

  // ── Espera de persistência pendente ──────────────────────────────────────────

  describe('aguardarPersistenciaPendente', () => {
    it('delega exatamente uma vez ao repository e permanece pendente ate ele resolver', async () => {
      let resolver!: () => void;
      repo.aguardarOperacoesPendentes.mockReturnValueOnce(new Promise<void>(res => { resolver = res; }));
      let concluida = false;

      const promessa = svc.aguardarPersistenciaPendente().then(() => { concluida = true; });
      await Promise.resolve();
      await Promise.resolve();

      expect(repo.aguardarOperacoesPendentes).toHaveBeenCalledTimes(1);
      expect(concluida).toBe(false);

      resolver();
      await promessa;
      expect(concluida).toBe(true);
    });

    it('propaga a rejeicao do repository', async () => {
      repo.aguardarOperacoesPendentes.mockRejectedValueOnce(new Error('falha'));

      await expect(svc.aguardarPersistenciaPendente()).rejects.toThrow('falha');
    });
  });
});
