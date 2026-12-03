import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { Firestore } from '@angular/fire/firestore';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ItcmdParametrosRepository } from '../../infrastructure/itcmd-parametros.repository';
import { FirebaseFirestoreAdapter } from '../../infrastructure/firebase-firestore.adapter';
import type { ItcmdParametroFirestore } from './itcmd-parametros.port';

const UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];

function snapFake(documentos: Map<string, ItcmdParametroFirestore>) {
  return {
    forEach(cb: (d: { id: string; data(): ItcmdParametroFirestore }) => void) {
      for (const [id, doc] of documentos) cb({ id, data: () => doc });
    }
  };
}

function buildFullSnapshot(): Map<string, ItcmdParametroFirestore> {
  const m = new Map<string, ItcmdParametroFirestore>();
  for (const uf of UFS) m.set(uf, { uf, tipo: 'flat', aliquotaFlat: 4, faixas: [], indexador: null });

  m.set('SP', { uf: 'SP', tipo: 'flat', aliquotaFlat: 4, faixas: [], indexador: null });
  m.set('GO', {
    uf: 'GO', tipo: 'progressivo gradual', aliquotaFlat: null,
    faixas: [{ limite: 25_000, aliquota: 2 }, { limite: 200_000, aliquota: 4 }, { limite: null, aliquota: 8 }],
    indexador: null
  });
  m.set('RS', {
    uf: 'RS', tipo: 'progressivo gradual', aliquotaFlat: null,
    faixas: [{ limite: 2_000, aliquota: 0 }, { limite: 10_000, aliquota: 3 }, { limite: null, aliquota: 6 }],
    indexador: { nome: 'UPF-RS', valor: 28.3264, vigencia: 'abril/2026', status: 'oficial', fonte: 'seed' }
  });
  m.set('SE', {
    uf: 'SE', tipo: 'progressivo gradual', aliquotaFlat: null,
    faixas: [{ limite: 500, aliquota: 0 }, { limite: null, aliquota: 8 }],
    indexador: {
      nome: 'UFP/SE', valor: 76.06, vigencia: 'outubro/2025',
      status: 'ultimo-conhecido', fonte: 'seed',
      observacao: 'Último valor divulgado (out/2025).'
    }
  });
  return m;
}

describe('RegraItcmdResumo — derivação a partir de payload carregado', () => {
  let repo: ItcmdParametrosRepository;

  beforeEach(async () => {
    vi.stubGlobal('localStorage', {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
      removeItem: vi.fn(),
      clear: vi.fn()
    });

    const snap = snapFake(buildFullSnapshot());
    const adapter = {
      collection: vi.fn().mockReturnValue({}),
      getDocs: vi.fn().mockResolvedValue(snap)
    };
    const injector = Injector.create({
      providers: [
        { provide: Firestore, useValue: {} },
        { provide: FirebaseFirestoreAdapter, useValue: adapter }
      ]
    });
    repo = runInInjectionContext(injector, () => new ItcmdParametrosRepository());
    await repo.carregar();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('listarResumo retorna 27 UFs em ordem alfabética', () => {
    const resumo = repo.listarResumo();
    expect(resumo).toHaveLength(27);
    const ufs = resumo.map(r => r.uf);
    expect(ufs).toEqual([...ufs].sort());
  });

  it('SP aparece como flat 4% sem indexador', () => {
    const sp = repo.listarResumo().find(r => r.uf === 'SP')!;
    expect(sp.tipo).toBe('flat');
    expect(sp.aliquotaFlat).toBe(4);
    expect(sp.faixas).toHaveLength(0);
    expect(sp.indexador).toBeNull();
    expect(sp.valorIndexador).toBeNull();
    expect(sp.statusIndexador).toBeNull();
  });

  it('RS aparece como progressivo gradual com indexador UPF-RS', () => {
    const rs = repo.listarResumo().find(r => r.uf === 'RS')!;
    expect(rs.tipo).toBe('progressivo gradual');
    expect(rs.aliquotaFlat).toBeNull();
    expect(rs.faixas.length).toBeGreaterThan(0);
    expect(rs.indexador).toBe('UPF-RS');
    expect(rs.valorIndexador).toBe(28.3264);
    expect(rs.statusIndexador).toBe('oficial');
  });

  it('SE aparece com indexador UFP/SE, status ultimo-conhecido e observação', () => {
    const se = repo.listarResumo().find(r => r.uf === 'SE')!;
    expect(se.indexador).toBe('UFP/SE');
    expect(se.valorIndexador).toBe(76.06);
    expect(se.statusIndexador).toBe('ultimo-conhecido');
    expect(se.observacaoIndexador).toBeTruthy();
  });

  it('GO aparece como progressivo gradual sem indexador', () => {
    const go = repo.listarResumo().find(r => r.uf === 'GO')!;
    expect(go.tipo).toBe('progressivo gradual');
    expect(go.indexador).toBeNull();
    expect(go.valorIndexador).toBeNull();
    expect(go.statusIndexador).toBeNull();
    expect(go.vigenciaIndexador).toBeNull();
    expect(go.faixas).toHaveLength(3);
  });
});
