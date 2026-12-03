import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { Firestore } from '@angular/fire/firestore';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ItcmdParametrosRepository } from './itcmd-parametros.repository';
import { FirebaseFirestoreAdapter } from './firebase-firestore.adapter';
import type { ItcmdParametroFirestore } from '../domain/itcmd/itcmd-parametros.port';

const UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];

function docFlat(uf: string): ItcmdParametroFirestore {
  return { uf, tipo: 'flat', aliquotaFlat: 4, faixas: [], indexador: null };
}

function buildValidMap(): Map<string, ItcmdParametroFirestore> {
  return new Map(UFS.map(uf => [uf, docFlat(uf)]));
}

function snapFake(documentos: Map<string, ItcmdParametroFirestore>) {
  return {
    forEach(cb: (d: { id: string; data(): ItcmdParametroFirestore }) => void) {
      for (const [id, doc] of documentos) cb({ id, data: () => doc });
    }
  };
}

function criarServico(
  adapter: Pick<FirebaseFirestoreAdapter, 'collection' | 'getDocs'>
): ItcmdParametrosRepository {
  const injector = Injector.create({
    providers: [
      { provide: Firestore, useValue: {} },
      { provide: FirebaseFirestoreAdapter, useValue: adapter },
    ]
  });
  return runInInjectionContext(injector, () => new ItcmdParametrosRepository());
}

describe('ItcmdParametrosRepository', () => {
  let storage: Map<string, string>;

  beforeEach(() => {
    storage = new Map();
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((k: string) => storage.get(k) ?? null),
      setItem: vi.fn((k: string, v: string) => { storage.set(k, v); }),
      removeItem: vi.fn((k: string) => { storage.delete(k); }),
      clear: vi.fn(() => { storage.clear(); })
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('carrega snapshot válido com 27 UFs e fica marcado como carregado', async () => {
    const adapter = {
      collection: vi.fn().mockReturnValue({}),
      getDocs: vi.fn().mockResolvedValue(snapFake(buildValidMap()))
    };
    const svc = criarServico(adapter);

    await svc.carregar();

    expect(svc.estaCarregado()).toBe(true);
  });

  it('retorna a regra correta por UF após carga', async () => {
    const documentos = buildValidMap();
    documentos.set('RS', {
      uf: 'RS', tipo: 'progressivo gradual', aliquotaFlat: null, faixas: [
        { limite: 2000, aliquota: 0 },
        { limite: null, aliquota: 3 }
      ], indexador: { nome: 'UPF-RS', valor: 28.3264, vigencia: 'abril/2026', status: 'oficial', fonte: 'seed' }
    });
    const adapter = {
      collection: vi.fn().mockReturnValue({}),
      getDocs: vi.fn().mockResolvedValue(snapFake(documentos))
    };
    const svc = criarServico(adapter);
    await svc.carregar();

    const regra = svc.obterRegra('RS');
    expect(regra?.tipo).toBe('progressivo gradual');
    expect(regra?.valorIndexador).toBe(28.3264);
    expect(regra?.faixas).toHaveLength(2);
  });

  it('retorna null para UF inexistente', async () => {
    const adapter = {
      collection: vi.fn().mockReturnValue({}),
      getDocs: vi.fn().mockResolvedValue(snapFake(buildValidMap()))
    };
    const svc = criarServico(adapter);
    await svc.carregar();

    expect(svc.obterRegra('XX')).toBeNull();
    expect(svc.obterRegra(null)).toBeNull();
    expect(svc.obterRegra(undefined)).toBeNull();
  });

  it('rejeita snapshot com UF faltante', async () => {
    const documentos = buildValidMap();
    documentos.delete('SP');
    const adapter = {
      collection: vi.fn().mockReturnValue({}),
      getDocs: vi.fn().mockResolvedValue(snapFake(documentos))
    };
    const svc = criarServico(adapter);

    await expect(svc.carregar()).rejects.toThrow('SP');
  });

  it('rejeita snapshot com UF fora do conjunto canonico de 27 UFs', async () => {
    const documentos = buildValidMap();
    documentos.set('XX', { uf: 'XX', tipo: 'flat', aliquotaFlat: 4, faixas: [], indexador: null });
    const adapter = {
      collection: vi.fn().mockReturnValue({}),
      getDocs: vi.fn().mockResolvedValue(snapFake(documentos))
    };
    const svc = criarServico(adapter);
    await expect(svc.carregar()).rejects.toThrow(/XX|canônico/i);
  });

  it('rejeita snapshot com id do documento divergindo do campo uf interno', async () => {
    const documentos = buildValidMap();
    documentos.set('SP', { ...docFlat('RJ') }); // id='SP', doc.uf='RJ'
    documentos.set('RJ', { ...docFlat('SP') }); // id='RJ', doc.uf='SP'
    const adapter = {
      collection: vi.fn().mockReturnValue({}),
      getDocs: vi.fn().mockResolvedValue(snapFake(documentos))
    };
    const svc = criarServico(adapter);
    await expect(svc.carregar()).rejects.toThrow(/diverge|SP|RJ/i);
  });

  it('rejeita documento com tipo fora do contrato canonico', async () => {
    const documentos = buildValidMap();
    documentos.set('SP', { uf: 'SP', tipo: 'foo' as never, aliquotaFlat: null, faixas: [], indexador: null });
    const adapter = {
      collection: vi.fn().mockReturnValue({}),
      getDocs: vi.fn().mockResolvedValue(snapFake(documentos))
    };
    const svc = criarServico(adapter);
    await expect(svc.carregar()).rejects.toThrow(/contrato canônico/i);
  });

  it('rejeita documento flat sem aliquotaFlat', async () => {
    const documentos = buildValidMap();
    documentos.set('SP', { uf: 'SP', tipo: 'flat', aliquotaFlat: null, faixas: [], indexador: null });
    const adapter = {
      collection: vi.fn().mockReturnValue({}),
      getDocs: vi.fn().mockResolvedValue(snapFake(documentos))
    };
    const svc = criarServico(adapter);

    await expect(svc.carregar()).rejects.toThrow("tipo 'flat' exige aliquotaFlat");
  });

  it('preserva observacao do indexador ultimo-conhecido no resumo', async () => {
    const documentos = buildValidMap();
    documentos.set('SE', {
      uf: 'SE', tipo: 'progressivo gradual', aliquotaFlat: null,
      faixas: [{ limite: 500, aliquota: 0 }, { limite: null, aliquota: 8 }],
      indexador: {
        nome: 'UFP/SE', valor: 76.06, vigencia: 'outubro/2025',
        status: 'ultimo-conhecido', fonte: 'seed',
        observacao: 'Último valor divulgado (out/2025).'
      }
    });
    const adapter = {
      collection: vi.fn().mockReturnValue({}),
      getDocs: vi.fn().mockResolvedValue(snapFake(documentos))
    };
    const svc = criarServico(adapter);
    await svc.carregar();

    const resumo = svc.listarResumo().find(r => r.uf === 'SE')!;
    expect(resumo.statusIndexador).toBe('ultimo-conhecido');
    expect(resumo.observacaoIndexador).toBe('Último valor divulgado (out/2025).');
  });

  it('faz fallback para cache local quando Firestore falhar', async () => {
    const documentos = buildValidMap();
    const obj: Record<string, ItcmdParametroFirestore> = {};
    for (const [uf, doc] of documentos) obj[uf] = doc;
    storage.set('itcmd_parametros_cache_v1', JSON.stringify(obj));

    const adapter = {
      collection: vi.fn().mockReturnValue({}),
      getDocs: vi.fn().mockRejectedValue(new Error('Firestore offline'))
    };
    const svc = criarServico(adapter);

    await expect(svc.carregar()).resolves.toBeUndefined();
    expect(svc.estaCarregado()).toBe(true);
  });

  it('lança erro quando Firestore falha e não há cache local', async () => {
    const adapter = {
      collection: vi.fn().mockReturnValue({}),
      getDocs: vi.fn().mockRejectedValue(new Error('Firestore offline'))
    };
    const svc = criarServico(adapter);

    await expect(svc.carregar()).rejects.toThrow('Parâmetros de ITCMD não disponíveis');
  });

  it('listarResumo retorna 27 UFs ordenadas', async () => {
    const adapter = {
      collection: vi.fn().mockReturnValue({}),
      getDocs: vi.fn().mockResolvedValue(snapFake(buildValidMap()))
    };
    const svc = criarServico(adapter);
    await svc.carregar();

    const resumo = svc.listarResumo();
    expect(resumo).toHaveLength(27);
    expect(resumo[0].uf).toBe('AC');
    expect(resumo[resumo.length - 1].uf).toBe('TO');
  });

  it('salva e recupera cache local após carga bem-sucedida', async () => {
    const adapter = {
      collection: vi.fn().mockReturnValue({}),
      getDocs: vi.fn().mockResolvedValue(snapFake(buildValidMap()))
    };
    const svc = criarServico(adapter);
    await svc.carregar();

    expect(storage.get('itcmd_parametros_cache_v1')).toBeTruthy();
    const cached = JSON.parse(storage.get('itcmd_parametros_cache_v1')!);
    expect(Object.keys(cached)).toHaveLength(27);
  });

  describe('validarDocumentos — invariantes numéricas e estruturais', () => {
    function docProgressivoValido(uf: string): ItcmdParametroFirestore {
      return {
        uf, tipo: 'progressivo gradual', aliquotaFlat: null,
        faixas: [{ limite: 1000, aliquota: 1 }, { limite: null, aliquota: 3 }],
        indexador: null
      };
    }

    function buildComUF(uf: string, doc: ItcmdParametroFirestore): Map<string, ItcmdParametroFirestore> {
      const m = buildValidMap();
      m.set(uf, doc);
      return m;
    }

    it('rejeita aliquotaFlat negativa', async () => {
      const svc = criarServico({
        collection: vi.fn().mockReturnValue({}),
        getDocs: vi.fn().mockResolvedValue(snapFake(buildComUF('SP', { uf: 'SP', tipo: 'flat', aliquotaFlat: -5, faixas: [], indexador: null })))
      });
      await expect(svc.carregar()).rejects.toThrow(/aliquotaFlat/i);
    });

    it('rejeita aliquotaFlat não finita (NaN)', async () => {
      const svc = criarServico({
        collection: vi.fn().mockReturnValue({}),
        getDocs: vi.fn().mockResolvedValue(snapFake(buildComUF('SP', { uf: 'SP', tipo: 'flat', aliquotaFlat: NaN, faixas: [], indexador: null })))
      });
      await expect(svc.carregar()).rejects.toThrow(/aliquotaFlat/i);
    });

    it('rejeita faixa com aliquota negativa', async () => {
      const svc = criarServico({
        collection: vi.fn().mockReturnValue({}),
        getDocs: vi.fn().mockResolvedValue(snapFake(buildComUF('SP', {
          uf: 'SP', tipo: 'progressivo gradual', aliquotaFlat: null,
          faixas: [{ limite: 1000, aliquota: -1 }, { limite: null, aliquota: 3 }],
          indexador: null
        })))
      });
      await expect(svc.carregar()).rejects.toThrow(/aliquota de faixa/i);
    });

    it('rejeita faixa com limite = 0', async () => {
      const svc = criarServico({
        collection: vi.fn().mockReturnValue({}),
        getDocs: vi.fn().mockResolvedValue(snapFake(buildComUF('SP', {
          uf: 'SP', tipo: 'progressivo gradual', aliquotaFlat: null,
          faixas: [{ limite: 0, aliquota: 1 }, { limite: null, aliquota: 3 }],
          indexador: null
        })))
      });
      await expect(svc.carregar()).rejects.toThrow(/limite de faixa/i);
    });

    it('rejeita faixa intermediária com limite = null', async () => {
      const svc = criarServico({
        collection: vi.fn().mockReturnValue({}),
        getDocs: vi.fn().mockResolvedValue(snapFake(buildComUF('SP', {
          uf: 'SP', tipo: 'progressivo gradual', aliquotaFlat: null,
          faixas: [{ limite: null, aliquota: 1 }, { limite: null, aliquota: 3 }],
          indexador: null
        })))
      });
      await expect(svc.carregar()).rejects.toThrow(/última faixa/i);
    });

    it('rejeita faixas com limites fora de ordem crescente', async () => {
      const svc = criarServico({
        collection: vi.fn().mockReturnValue({}),
        getDocs: vi.fn().mockResolvedValue(snapFake(buildComUF('SP', {
          uf: 'SP', tipo: 'progressivo gradual', aliquotaFlat: null,
          faixas: [{ limite: 2000, aliquota: 1 }, { limite: 1000, aliquota: 3 }, { limite: null, aliquota: 5 }],
          indexador: null
        })))
      });
      await expect(svc.carregar()).rejects.toThrow(/crescente/i);
    });

    it('rejeita indexador.valor negativo', async () => {
      const doc = docProgressivoValido('SP');
      doc.indexador = { nome: 'UPF', valor: -1, vigencia: '2026', status: 'oficial', fonte: 'seed' };
      const svc = criarServico({
        collection: vi.fn().mockReturnValue({}),
        getDocs: vi.fn().mockResolvedValue(snapFake(buildComUF('SP', doc)))
      });
      await expect(svc.carregar()).rejects.toThrow(/indexador\.valor/i);
    });

    it('rejeita indexador.valor não finito (NaN)', async () => {
      const doc = docProgressivoValido('SP');
      doc.indexador = { nome: 'UPF', valor: NaN, vigencia: '2026', status: 'oficial', fonte: 'seed' };
      const svc = criarServico({
        collection: vi.fn().mockReturnValue({}),
        getDocs: vi.fn().mockResolvedValue(snapFake(buildComUF('SP', doc)))
      });
      await expect(svc.carregar()).rejects.toThrow(/indexador\.valor/i);
    });

    it('rejeita indexador com status fora do contrato canonico (bootstrap do Firestore)', async () => {
      const doc = docProgressivoValido('SP');
      doc.indexador = { nome: 'UPF', valor: 50, vigencia: '2026', status: 'temporario' as never, fonte: 'seed' };
      const svc = criarServico({
        collection: vi.fn().mockReturnValue({}),
        getDocs: vi.fn().mockResolvedValue(snapFake(buildComUF('SP', doc)))
      });
      await expect(svc.carregar()).rejects.toThrow(/indexador\.status.*contrato canônico/i);
    });

    it('rejeita indexador com nome apenas de espacos (whitespace-only)', async () => {
      const doc = docProgressivoValido('SP');
      doc.indexador = { nome: '   ', valor: 50, vigencia: '2026', status: 'oficial', fonte: 'seed' };
      const svc = criarServico({
        collection: vi.fn().mockReturnValue({}),
        getDocs: vi.fn().mockResolvedValue(snapFake(buildComUF('SP', doc)))
      });
      await expect(svc.carregar()).rejects.toThrow(/indexador.*nome|nome.*indexador/i);
    });

    it('rejeita indexador com nome excedendo 30 caracteres', async () => {
      const doc = docProgressivoValido('SP');
      doc.indexador = { nome: 'n'.repeat(31), valor: 50, vigencia: '2026', status: 'oficial', fonte: 'seed' };
      const svc = criarServico({
        collection: vi.fn().mockReturnValue({}),
        getDocs: vi.fn().mockResolvedValue(snapFake(buildComUF('SP', doc)))
      });
      await expect(svc.carregar()).rejects.toThrow(/nome.*30|30.*nome/i);
    });

    it('rejeita indexador com vigencia excedendo 30 caracteres', async () => {
      const doc = docProgressivoValido('SP');
      doc.indexador = { nome: 'UPF', valor: 50, vigencia: 'v'.repeat(31), status: 'oficial', fonte: 'seed' };
      const svc = criarServico({
        collection: vi.fn().mockReturnValue({}),
        getDocs: vi.fn().mockResolvedValue(snapFake(buildComUF('SP', doc)))
      });
      await expect(svc.carregar()).rejects.toThrow(/vigencia.*30|30.*vigencia/i);
    });

    it('rejeita indexador com fonte apenas de espacos (whitespace-only)', async () => {
      const doc = docProgressivoValido('SP');
      doc.indexador = { nome: 'UPF', valor: 50, vigencia: '2026', status: 'oficial', fonte: '   ' };
      const svc = criarServico({
        collection: vi.fn().mockReturnValue({}),
        getDocs: vi.fn().mockResolvedValue(snapFake(buildComUF('SP', doc)))
      });
      await expect(svc.carregar()).rejects.toThrow(/indexador.*fonte|fonte.*indexador/i);
    });

    it('rejeita indexador com fonte excedendo 500 caracteres', async () => {
      const doc = docProgressivoValido('SP');
      doc.indexador = { nome: 'UPF', valor: 50, vigencia: '2026', status: 'oficial', fonte: 'f'.repeat(501) };
      const svc = criarServico({
        collection: vi.fn().mockReturnValue({}),
        getDocs: vi.fn().mockResolvedValue(snapFake(buildComUF('SP', doc)))
      });
      await expect(svc.carregar()).rejects.toThrow(/fonte.*500|500.*fonte/i);
    });

    it('rejeita indexador com observacao excedendo 500 caracteres', async () => {
      const doc = docProgressivoValido('SP');
      doc.indexador = { nome: 'UPF', valor: 50, vigencia: '2026', status: 'oficial', fonte: 'seed', observacao: 'o'.repeat(501) };
      const svc = criarServico({
        collection: vi.fn().mockReturnValue({}),
        getDocs: vi.fn().mockResolvedValue(snapFake(buildComUF('SP', doc)))
      });
      await expect(svc.carregar()).rejects.toThrow(/observacao.*500|500.*observacao/i);
    });

    it('rejeita indexador com status invalido no cache local', async () => {
      const corrompido = buildValidMap();
      corrompido.set('MG', {
        ...docProgressivoValido('MG'),
        indexador: { nome: 'UFP', valor: 30, vigencia: '2026', status: 'expirado' as never, fonte: 'seed' }
      });
      const obj: Record<string, ItcmdParametroFirestore> = {};
      for (const [uf, doc] of corrompido) obj[uf] = doc;
      storage.set('itcmd_parametros_cache_v1', JSON.stringify(obj));

      const adapter = {
        collection: vi.fn().mockReturnValue({}),
        getDocs: vi.fn().mockRejectedValue(new Error('Firestore offline'))
      };
      const svc = criarServico(adapter);

      await expect(svc.carregar()).rejects.toThrow('Parâmetros de ITCMD não disponíveis');
    });

    it('rejeita snapshot corrompido no cache local (aliquotaFlat negativa)', async () => {
      const corrompido = buildValidMap();
      corrompido.set('MG', { uf: 'MG', tipo: 'flat', aliquotaFlat: -3, faixas: [], indexador: null });
      const obj: Record<string, ItcmdParametroFirestore> = {};
      for (const [uf, doc] of corrompido) obj[uf] = doc;
      storage.set('itcmd_parametros_cache_v1', JSON.stringify(obj));

      const adapter = {
        collection: vi.fn().mockReturnValue({}),
        getDocs: vi.fn().mockRejectedValue(new Error('Firestore offline'))
      };
      const svc = criarServico(adapter);

      await expect(svc.carregar()).rejects.toThrow('Parâmetros de ITCMD não disponíveis');
    });
  });
});
