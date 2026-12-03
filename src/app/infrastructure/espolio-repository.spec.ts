import { Injector, runInInjectionContext } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarEspolio } from '../test-helpers';

const {
  setDoc,
  deleteDoc,
  getDocs,
  collection,
  doc,
  query,
  where
} = vi.hoisted(() => ({
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
  getDocs: vi.fn(),
  collection: vi.fn(),
  doc: vi.fn(),
  query: vi.fn(),
  where: vi.fn()
}));

vi.mock('@angular/fire/firestore', () => ({
  Firestore: class Firestore {},
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  query,
  where
}));

vi.mock('@angular/fire/auth', () => ({
  Auth: class Auth {}
}));

import { Auth } from '@angular/fire/auth';
import { Firestore } from '@angular/fire/firestore';
import { EspolioRepository } from './espolio-repository';

describe('EspolioRepository', () => {
  let repository: EspolioRepository;
  const auth = { currentUser: { uid: 'user-1' } };
  const firestore = { app: 'firestore' };
  const storage = new Map<string, string>();

  beforeEach(() => {
    vi.clearAllMocks();
    storage.clear();
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((key: string) => storage.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => {
        storage.set(key, value);
      }),
      removeItem: vi.fn((key: string) => {
        storage.delete(key);
      }),
      clear: vi.fn(() => {
        storage.clear();
      })
    });

    collection.mockReturnValue('collection-ref');
    where.mockReturnValue('where-user');
    query.mockReturnValue('query-ref');
    doc.mockImplementation((_firestoreArg, _path, id) => `doc:${id}`);
    setDoc.mockResolvedValue(undefined);
    deleteDoc.mockResolvedValue(undefined);
    getDocs.mockResolvedValue({ docs: [] });

    const injector = Injector.create({
      providers: [
        { provide: Auth, useValue: auth },
        { provide: Firestore, useValue: firestore }
      ]
    });

    repository = runInInjectionContext(injector, () => new EspolioRepository());
  });

  it('salva e lê cache local isolado por usuário', () => {
    const espolio = criarEspolio({ userId: 'user-1' });

    repository.salvarLocal([espolio], 'user-1');
    repository.salvarLocal([criarEspolio({ userId: 'user-2' })], 'user-2');

    expect(repository.listarLocal('user-1')).toEqual([espolio]);
    expect(repository.listarLocal('user-2')).toHaveLength(1);
    expect(repository.listarLocal('user-2')[0].id).not.toBe(espolio.id);
  });

  it('nao le nem migra chaves de cache do sistema anterior', () => {
    const espolioSemUsuario = criarEspolio();
    const espolioDoUsuario = criarEspolio({ userId: 'user-1' });
    localStorage.setItem('heranca_espolios', JSON.stringify([espolioSemUsuario]));
    localStorage.setItem('heranca_espolios_v2:user-1', JSON.stringify([espolioDoUsuario]));
    localStorage.setItem('heranca_espolios_v2:anon', JSON.stringify([espolioSemUsuario]));

    expect(repository.listarLocal('user-1')).toEqual([]);
    expect(repository.listarLocal(null)).toEqual([]);
    expect(localStorage.getItem('partilha_legal_espolios_v1:user-1')).toBeNull();
    expect(localStorage.getItem('partilha_legal_espolios_v1:anon')).toBeNull();
  });

  it('usa o namespace partilha_legal_espolios_v1 por usuario e para rascunho anonimo', () => {
    const espolioDoUsuario = criarEspolio({ userId: 'user-1' });
    const rascunho = criarEspolio();

    repository.salvarLocal([espolioDoUsuario], 'user-1');
    repository.salvarLocal([rascunho], null);

    expect(localStorage.getItem('partilha_legal_espolios_v1:user-1')).not.toBeNull();
    expect(localStorage.getItem('partilha_legal_espolios_v1:anon')).not.toBeNull();
    expect(localStorage.getItem('partilha_legal_espolios_v1')).toBeNull();
  });

  it('sincroniza dados do usuário usando a chave local da conta autenticada', async () => {
    const rascunhoLocal = criarEspolio({ userId: undefined });
    const remoto = criarEspolio({ userId: 'user-1' });
    localStorage.setItem('partilha_legal_espolios_v1:user-1', JSON.stringify([rascunhoLocal]));
    getDocs.mockResolvedValue({
      docs: [{ data: () => remoto }]
    });

    await repository.sincronizar('user-1');

    expect(setDoc).toHaveBeenCalledWith(`doc:${rascunhoLocal.id}`, expect.objectContaining({ userId: 'user-1' }));
    expect(getDocs).toHaveBeenCalledWith('query-ref');
    expect(JSON.parse(localStorage.getItem('partilha_legal_espolios_v1:user-1') ?? '[]')).toEqual([remoto]);
  });

  it('preserva e publica inventario local quando o Firestore retorna uma lista vazia', async () => {
    const local = criarEspolio({ id: 'local-1', userId: 'user-1' });
    localStorage.setItem('partilha_legal_espolios_v1:user-1', JSON.stringify([local]));
    getDocs.mockResolvedValue({ docs: [] });

    await repository.sincronizar('user-1');

    expect(setDoc).toHaveBeenCalledWith('doc:local-1', expect.objectContaining({ id: 'local-1', userId: 'user-1' }));
    expect(JSON.parse(localStorage.getItem('partilha_legal_espolios_v1:user-1') ?? '[]')).toEqual([local]);
  });

  it('sanitiza apenas testamento no rascunho local e preserva reembolsos historicos', async () => {
    const rascunhoLocal = criarEspolio({
      userId: undefined,
      herdeiros: [
        { id: 'h1', nome: 'Ana', parentesco: 'Filho(a)', falecido: true, ascendenteId: null, representaId: null, comum: true }
      ],
      itensTestamento: [{ herdeiroId: 'h1', valor: 5_000 }],
      reembolsos: [{ id: 'r1', herdeiroId: 'h1', descricao: 'Despesa', valor: 1_000 }]
    });
    localStorage.setItem('partilha_legal_espolios_v1:user-1', JSON.stringify([rascunhoLocal]));

    await repository.sincronizar('user-1');

    expect(setDoc).toHaveBeenCalledWith(`doc:${rascunhoLocal.id}`, expect.objectContaining({
      userId: 'user-1',
      itensTestamento: [],
      reembolsos: [{ id: 'r1', herdeiroId: 'h1', descricao: 'Despesa', valor: 1_000 }]
    }));
  });

  it('sanitiza apenas testamento remoto invalido antes de salvar no cache local', async () => {
    const remoto = criarEspolio({
      id: 'remote-1',
      userId: 'user-1',
      herdeiros: [
        { id: 'h1', nome: 'Ana', parentesco: 'Filho(a)', falecido: true, ascendenteId: null, representaId: null, comum: true }
      ],
      itensTestamento: [{ herdeiroId: 'h1', valor: 5_000 }],
      reembolsos: [{ id: 'r1', herdeiroId: 'h1', descricao: 'Despesa', valor: 1_000 }]
    });
    getDocs.mockResolvedValue({
      docs: [{ data: () => remoto }]
    });

    await repository.sincronizar('user-1');

    expect(setDoc).toHaveBeenCalledWith('doc:remote-1', expect.objectContaining({
      id: 'remote-1',
      itensTestamento: [],
      reembolsos: [{ id: 'r1', herdeiroId: 'h1', descricao: 'Despesa', valor: 1_000 }]
    }));
    expect(JSON.parse(localStorage.getItem('partilha_legal_espolios_v1:user-1') ?? '[]')).toEqual([
      expect.objectContaining({
        id: 'remote-1',
        itensTestamento: [],
        reembolsos: [{ id: 'r1', herdeiroId: 'h1', descricao: 'Despesa', valor: 1_000 }]
      })
    ]);
  });

  it('inicializa observacoes como [] em listarLocal quando campo ausente no cache', () => {
    const espolioSemObservacoes = criarEspolio({ userId: 'user-1' });
    const raw = { ...espolioSemObservacoes } as Record<string, unknown>;
    delete raw['observacoes'];
    localStorage.setItem('partilha_legal_espolios_v1:user-1', JSON.stringify([raw]));

    const lista = repository.listarLocal('user-1');

    expect(lista[0].observacoes).toEqual([]);
  });

  it('sanitiza observacoes do remoto e persiste no Firestore quando estrutura estiver invalida', async () => {
    const remoto = criarEspolio({ id: 'remote-obs', userId: 'user-1' });
    const raw = { ...remoto } as Record<string, unknown>;
    delete raw['observacoes'];
    getDocs.mockResolvedValue({
      docs: [{ data: () => raw }]
    });

    await repository.sincronizar('user-1');

    expect(setDoc).toHaveBeenCalledWith('doc:remote-obs', expect.objectContaining({
      id: 'remote-obs',
      observacoes: []
    }));
  });

  describe('fila de operacoes Firestore por inventario', () => {
    interface Deferred { promise: Promise<void>; resolve: () => void; reject: (erro: Error) => void; }

    function criarDeferred(): Deferred {
      let resolve!: () => void;
      let reject!: (erro: Error) => void;
      const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
      return { promise, resolve, reject };
    }

    async function drenar(): Promise<void> {
      for (let i = 0; i < 10; i++) await Promise.resolve();
    }

    it('nao inicia a segunda gravacao do mesmo ID antes de a primeira resolver, e usa o snapshot mais recente', async () => {
      const primeira = criarDeferred();
      setDoc.mockReturnValueOnce(primeira.promise);
      const espolio = criarEspolio({ id: 'e1', nomeCalculo: 'v1' });

      repository.salvarFirestore(espolio);
      repository.salvarFirestore({ ...espolio, nomeCalculo: 'v2' });
      await drenar();

      expect(setDoc).toHaveBeenCalledTimes(1);
      expect(setDoc.mock.calls[0][1]).toEqual(expect.objectContaining({ nomeCalculo: 'v1' }));

      primeira.resolve();
      await drenar();

      expect(setDoc).toHaveBeenCalledTimes(2);
      expect(setDoc.mock.calls[1][1]).toEqual(expect.objectContaining({ nomeCalculo: 'v2' }));
    });

    it('executa a proxima gravacao mesmo quando a anterior rejeita e registra o erro', async () => {
      const erroSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const primeira = criarDeferred();
      setDoc.mockReturnValueOnce(primeira.promise);
      const espolio = criarEspolio({ id: 'e1', nomeCalculo: 'v1' });

      repository.salvarFirestore(espolio);
      repository.salvarFirestore({ ...espolio, nomeCalculo: 'v2' });
      primeira.reject(new Error('falha de rede'));
      await drenar();

      expect(setDoc).toHaveBeenCalledTimes(2);
      expect(setDoc.mock.calls[1][1]).toEqual(expect.objectContaining({ nomeCalculo: 'v2' }));
      expect(erroSpy).toHaveBeenCalled();
      erroSpy.mockRestore();
    });

    it('permite gravacoes de IDs diferentes em paralelo', async () => {
      const a = criarDeferred();
      const b = criarDeferred();
      setDoc.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);

      repository.salvarFirestore(criarEspolio({ id: 'ea' }));
      repository.salvarFirestore(criarEspolio({ id: 'eb' }));
      await drenar();

      expect(setDoc).toHaveBeenCalledTimes(2);
      expect(setDoc.mock.calls.map(c => c[0])).toEqual(['doc:ea', 'doc:eb']);
      a.resolve();
      b.resolve();
      await drenar();
    });

    it('exclusao solicitada apos gravacao pendente so executa depois dela e nenhuma gravacao a recria', async () => {
      const gravacao = criarDeferred();
      const ordem: string[] = [];
      setDoc.mockImplementation(() => { ordem.push('setDoc'); return gravacao.promise; });
      deleteDoc.mockImplementation(() => { ordem.push('deleteDoc'); return Promise.resolve(); });

      repository.salvarFirestore(criarEspolio({ id: 'e1' }));
      repository.removerFirestore('e1');
      await drenar();

      expect(deleteDoc).not.toHaveBeenCalled();

      gravacao.resolve();
      await drenar();

      expect(deleteDoc).toHaveBeenCalledTimes(1);
      expect(deleteDoc).toHaveBeenCalledWith('doc:e1');
      expect(ordem).toEqual(['setDoc', 'deleteDoc']);
    });

    it('gravacao solicitada depois da exclusao segue a ordem pedida e a exclusao nao e desfeita por gravacao anterior', async () => {
      const ordem: string[] = [];
      const primeira = criarDeferred();
      setDoc.mockImplementationOnce(() => { ordem.push('setDoc-1'); return primeira.promise; });
      deleteDoc.mockImplementation(() => { ordem.push('deleteDoc'); return Promise.resolve(); });

      repository.salvarFirestore(criarEspolio({ id: 'e1', nomeCalculo: 'antigo' }));
      repository.removerFirestore('e1');
      await drenar();
      primeira.resolve();
      await drenar();

      expect(ordem).toEqual(['setDoc-1', 'deleteDoc']);
      expect(setDoc).toHaveBeenCalledTimes(1);
    });

    it('isola o payload enfileirado de alteracoes posteriores no objeto original', async () => {
      const primeira = criarDeferred();
      setDoc.mockReturnValueOnce(primeira.promise);
      const espolio = criarEspolio({ id: 'e1', nomeCalculo: 'original' });

      repository.salvarFirestore(espolio);
      repository.salvarFirestore(espolio);
      espolio.nomeCalculo = 'mutado depois';
      espolio.herdeiros.push({ id: 'x', nome: 'X', parentesco: 'Filho(a)', falecido: false, ascendenteId: null, representaId: null });
      primeira.resolve();
      await drenar();

      expect(setDoc).toHaveBeenCalledTimes(2);
      expect(setDoc.mock.calls[1][1]).toEqual(expect.objectContaining({ nomeCalculo: 'original', herdeiros: [] }));
    });

    it('nao envia campos undefined no snapshot enfileirado', async () => {
      repository.salvarFirestore(criarEspolio({ id: 'e1', userId: undefined }));
      await drenar();

      expect(Object.keys(setDoc.mock.calls[0][1])).not.toContain('userId');
    });

    it('continua aceitando novas operacoes do mesmo ID depois que a fila esvazia', async () => {
      repository.salvarFirestore(criarEspolio({ id: 'e1', nomeCalculo: 'a' }));
      await drenar();
      repository.salvarFirestore(criarEspolio({ id: 'e1', nomeCalculo: 'b' }));
      await drenar();

      expect(setDoc).toHaveBeenCalledTimes(2);
    });
  });

  describe('espera de operacoes pendentes e sincronizacao integrada a fila', () => {
    interface Deferred { promise: Promise<void>; resolve: () => void; reject: (erro: Error) => void; }

    function criarDeferred(): Deferred {
      let resolve!: () => void;
      let reject!: (erro: Error) => void;
      const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
      return { promise, resolve, reject };
    }

    async function drenar(): Promise<void> {
      for (let i = 0; i < 50; i++) await Promise.resolve();
    }

    function observar(promise: Promise<unknown>): { concluida: () => boolean } {
      let feito = false;
      promise.then(() => { feito = true; }, () => { feito = true; });
      return { concluida: () => feito };
    }

    it('aguardarOperacoesPendentes nao resolve enquanto uma operacao esta bloqueada e resolve ao terminar', async () => {
      const gravacao = criarDeferred();
      setDoc.mockReturnValueOnce(gravacao.promise);
      repository.salvarFirestore(criarEspolio({ id: 'e1' }));

      const espera = observar(repository.aguardarOperacoesPendentes());
      await drenar();
      expect(espera.concluida()).toBe(false);

      gravacao.resolve();
      await drenar();
      expect(espera.concluida()).toBe(true);
    });

    it('aguardarOperacoesPendentes resolve imediatamente sem operacoes e espera todas as filas atuais', async () => {
      await repository.aguardarOperacoesPendentes();

      const a = criarDeferred();
      const b = criarDeferred();
      setDoc.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
      repository.salvarFirestore(criarEspolio({ id: 'ea' }));
      repository.salvarFirestore(criarEspolio({ id: 'eb' }));

      const espera = observar(repository.aguardarOperacoesPendentes());
      a.resolve();
      await drenar();
      expect(espera.concluida()).toBe(false);

      b.resolve();
      await drenar();
      expect(espera.concluida()).toBe(true);
    });

    it('aguardarOperacoesPendentes tambem espera operacao adicionada durante a espera', async () => {
      const primeira = criarDeferred();
      const segunda = criarDeferred();
      setDoc.mockReturnValueOnce(primeira.promise).mockReturnValueOnce(segunda.promise);
      repository.salvarFirestore(criarEspolio({ id: 'e1', nomeCalculo: 'v1' }));

      const espera = observar(repository.aguardarOperacoesPendentes());
      repository.salvarFirestore(criarEspolio({ id: 'e1', nomeCalculo: 'v2' }));
      repository.salvarFirestore(criarEspolio({ id: 'e2' }));
      setDoc.mockResolvedValue(undefined);

      primeira.resolve();
      await drenar();
      expect(setDoc).toHaveBeenCalledTimes(3);
      expect(espera.concluida()).toBe(false);

      segunda.resolve();
      await drenar();
      expect(espera.concluida()).toBe(true);
    });

    it('aguardarOperacoesPendentes rejeita quando a gravacao falha e a nova tentativa tambem falha', async () => {
      const erroSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      setDoc.mockRejectedValue(new Error('sem rede'));
      repository.salvarFirestore(criarEspolio({ id: 'e1' }));

      await expect(repository.aguardarOperacoesPendentes()).rejects.toThrow('ainda não persistidas');
      expect(setDoc).toHaveBeenCalledTimes(2);
      await expect(repository.aguardarOperacoesPendentes()).rejects.toThrow();
      erroSpy.mockRestore();
    });

    it('aguardarOperacoesPendentes reexecuta a gravacao que falhou e resolve quando a nova tentativa tem sucesso', async () => {
      const erroSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      setDoc.mockRejectedValueOnce(new Error('sem rede')).mockResolvedValue(undefined);
      repository.salvarFirestore(criarEspolio({ id: 'e1', nomeCalculo: 'alteracao' }));

      await expect(repository.aguardarOperacoesPendentes()).resolves.toBeUndefined();

      expect(setDoc).toHaveBeenCalledTimes(2);
      expect(setDoc.mock.calls[1][1]).toEqual(expect.objectContaining({ nomeCalculo: 'alteracao' }));
      await expect(repository.aguardarOperacoesPendentes()).resolves.toBeUndefined();
      expect(setDoc).toHaveBeenCalledTimes(2);
      erroSpy.mockRestore();
    });

    it('uma gravacao posterior bem-sucedida do mesmo inventario limpa a falha sem reexecutar a antiga', async () => {
      const erroSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      setDoc.mockRejectedValueOnce(new Error('sem rede')).mockResolvedValue(undefined);
      repository.salvarFirestore(criarEspolio({ id: 'e1', nomeCalculo: 'antiga' }));
      repository.salvarFirestore(criarEspolio({ id: 'e1', nomeCalculo: 'recente' }));

      await expect(repository.aguardarOperacoesPendentes()).resolves.toBeUndefined();

      expect(setDoc).toHaveBeenCalledTimes(2);
      expect(setDoc.mock.calls.map(c => (c[1] as { nomeCalculo: string }).nomeCalculo)).toEqual(['antiga', 'recente']);
      erroSpy.mockRestore();
    });

    it('falha em um inventario nao impede a espera de resolver quando outro inventario esta ok, mas a rejeicao persiste ate sucesso', async () => {
      const erroSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      setDoc.mockImplementation((ref: string) => ref === 'doc:ruim' ? Promise.reject(new Error('negado')) : Promise.resolve());
      repository.salvarFirestore(criarEspolio({ id: 'ok' }));
      repository.salvarFirestore(criarEspolio({ id: 'ruim' }));

      await expect(repository.aguardarOperacoesPendentes()).rejects.toThrow();

      setDoc.mockResolvedValue(undefined);
      await expect(repository.aguardarOperacoesPendentes()).resolves.toBeUndefined();
      erroSpy.mockRestore();
    });

    it('exclusao que falha tambem impede a espera de confirmar sucesso', async () => {
      const erroSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      deleteDoc.mockRejectedValue(new Error('negado'));
      repository.removerFirestore('e1');

      await expect(repository.aguardarOperacoesPendentes()).rejects.toThrow();
      erroSpy.mockRestore();
    });

    it('sincronizar rejeita sem buscar dados remotos nem substituir o cache quando gravacao anterior continua falhando', async () => {
      const erroSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const local = criarEspolio({ id: 'e1', userId: 'user-1', nomeCalculo: 'alteracao local' });
      const original = JSON.stringify([local]);
      localStorage.setItem('partilha_legal_espolios_v1:user-1', original);
      setDoc.mockRejectedValue(new Error('sem rede'));
      repository.salvarFirestore(local);

      await expect(repository.sincronizar('user-1')).rejects.toThrow();

      expect(getDocs).not.toHaveBeenCalled();
      expect(localStorage.getItem('partilha_legal_espolios_v1:user-1')).toBe(original);
      erroSpy.mockRestore();
    });

    it('sincronizar prossegue quando a nova tentativa da gravacao anterior tem sucesso', async () => {
      const erroSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      setDoc.mockRejectedValueOnce(new Error('sem rede')).mockResolvedValue(undefined);
      repository.salvarFirestore(criarEspolio({ id: 'e1', userId: 'user-1' }));

      await expect(repository.sincronizar('user-1')).resolves.toBeUndefined();

      expect(setDoc).toHaveBeenCalledTimes(2);
      expect(getDocs).toHaveBeenCalledTimes(1);
      erroSpy.mockRestore();
    });

    it('sincronizar nao busca dados remotos antes de uma gravacao anterior terminar', async () => {
      const gravacao = criarDeferred();
      setDoc.mockReturnValueOnce(gravacao.promise);
      repository.salvarFirestore(criarEspolio({ id: 'e1' }));

      const sync = observar(repository.sincronizar('user-1'));
      await drenar();
      expect(getDocs).not.toHaveBeenCalled();

      gravacao.resolve();
      await drenar();
      expect(getDocs).toHaveBeenCalledTimes(1);
      expect(sync.concluida()).toBe(true);
    });

    it('promocao de rascunho sem userId usa a fila do mesmo ID', async () => {
      const rascunho = criarEspolio({ id: 'r1', userId: undefined, nomeCalculo: 'rascunho' });
      localStorage.setItem('partilha_legal_espolios_v1:user-1', JSON.stringify([rascunho]));
      const promocao = criarDeferred();
      setDoc.mockReturnValueOnce(promocao.promise);

      const sync = observar(repository.sincronizar('user-1'));
      await drenar();
      expect(setDoc).toHaveBeenCalledTimes(1);

      repository.salvarFirestore(criarEspolio({ id: 'r1', userId: 'user-1', nomeCalculo: 'edicao posterior' }));
      await drenar();
      expect(setDoc).toHaveBeenCalledTimes(1);
      expect(getDocs).not.toHaveBeenCalled();

      promocao.resolve();
      await drenar();
      expect(setDoc).toHaveBeenCalledTimes(2);
      expect(setDoc.mock.calls[1][1]).toEqual(expect.objectContaining({ nomeCalculo: 'edicao posterior' }));
      expect(sync.concluida()).toBe(true);
    });

    it('sanitizacao de documento remoto usa a fila do mesmo ID', async () => {
      const remoto = criarEspolio({ id: 'rem-1', userId: 'user-1' });
      const raw = { ...remoto } as Record<string, unknown>;
      delete raw['observacoes'];
      getDocs.mockResolvedValue({ docs: [{ data: () => raw }] });
      const sanitizacao = criarDeferred();
      setDoc.mockReturnValueOnce(sanitizacao.promise);

      const sync = observar(repository.sincronizar('user-1'));
      await drenar();
      expect(setDoc).toHaveBeenCalledTimes(1);

      repository.salvarFirestore(criarEspolio({ id: 'rem-1', userId: 'user-1', nomeCalculo: 'edicao posterior' }));
      await drenar();
      expect(setDoc).toHaveBeenCalledTimes(1);
      expect(sync.concluida()).toBe(false);

      sanitizacao.resolve();
      await drenar();
      expect(setDoc).toHaveBeenCalledTimes(2);
      expect(setDoc.mock.calls[1][1]).toEqual(expect.objectContaining({ nomeCalculo: 'edicao posterior' }));
      expect(sync.concluida()).toBe(true);
    });

    it('falha na promocao de rascunho rejeita sincronizar e preserva o cache local', async () => {
      const rascunho = criarEspolio({ id: 'r1', userId: undefined, nomeCalculo: 'local' });
      const original = JSON.stringify([rascunho]);
      localStorage.setItem('partilha_legal_espolios_v1:user-1', original);
      const erroSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      setDoc.mockRejectedValueOnce(new Error('sem rede'));
      getDocs.mockResolvedValue({ docs: [] });

      await expect(repository.sincronizar('user-1')).rejects.toThrow('sem rede');

      expect(getDocs).not.toHaveBeenCalled();
      expect(localStorage.getItem('partilha_legal_espolios_v1:user-1')).toBe(original);
      erroSpy.mockRestore();
    });

    it('falha na sanitizacao remota rejeita sincronizar e nao substitui o cache local', async () => {
      const local = criarEspolio({ id: 'local-1', userId: 'user-1', nomeCalculo: 'alteracao local' });
      const original = JSON.stringify([local]);
      localStorage.setItem('partilha_legal_espolios_v1:user-1', original);
      const remoto = criarEspolio({ id: 'rem-1', userId: 'user-1' });
      const raw = { ...remoto } as Record<string, unknown>;
      delete raw['observacoes'];
      getDocs.mockResolvedValue({ docs: [{ data: () => raw }] });
      const erroSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      setDoc.mockRejectedValueOnce(new Error('sem rede'));

      await expect(repository.sincronizar('user-1')).rejects.toThrow('sem rede');

      expect(localStorage.getItem('partilha_legal_espolios_v1:user-1')).toBe(original);
      erroSpy.mockRestore();
    });

    it('fila continua utilizavel depois que a sincronizacao falha', async () => {
      const erroSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      localStorage.setItem('partilha_legal_espolios_v1:user-1', JSON.stringify([criarEspolio({ id: 'r1', userId: undefined })]));
      setDoc.mockRejectedValueOnce(new Error('sem rede'));
      await expect(repository.sincronizar('user-1')).rejects.toThrow('sem rede');

      repository.salvarFirestore(criarEspolio({ id: 'r1', userId: 'user-1' }));
      await repository.aguardarOperacoesPendentes();

      expect(setDoc).toHaveBeenCalledTimes(2);
      erroSpy.mockRestore();
    });
  });
});
