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
});
