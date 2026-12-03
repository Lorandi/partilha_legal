import '@angular/compiler';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ItcmdParametrosRepository, UFS_OBRIGATORIAS, validarConjuntoItcmd } from './itcmd-parametros.repository';
import { ITCMD_PARAMETROS_REFERENCIA, ITCMD_PARAMETROS_VERSIONADOS } from '../domain/itcmd/itcmd-parametros.data';
import { validarDocumentoItcmd } from '../domain/itcmd/itcmd-parametros.port';
import type { ItcmdParametroFirestore } from '../domain/itcmd/itcmd-parametros.port';

function conjuntoValido(): Record<string, ItcmdParametroFirestore> {
  const copia: Record<string, ItcmdParametroFirestore> = {};
  for (const [uf, doc] of Object.entries<ItcmdParametroFirestore>(ITCMD_PARAMETROS_VERSIONADOS)) {
    copia[uf] = structuredClone(doc);
  }
  return copia;
}

describe('ITCMD_PARAMETROS_VERSIONADOS (dataset real)', () => {
  it('possui data-base abril/2026', () => {
    expect(ITCMD_PARAMETROS_REFERENCIA).toBe('abril/2026');
  });

  it('contém exatamente as 27 UFs canônicas', () => {
    expect(Object.keys(ITCMD_PARAMETROS_VERSIONADOS).sort()).toEqual([...UFS_OBRIGATORIAS].sort());
    expect(Object.keys(ITCMD_PARAMETROS_VERSIONADOS)).toHaveLength(27);
  });

  it('cada chave coincide com doc.uf', () => {
    for (const [uf, doc] of Object.entries<ItcmdParametroFirestore>(ITCMD_PARAMETROS_VERSIONADOS)) {
      expect(doc.uf).toBe(uf);
    }
  });

  it('todos os documentos passam por validarDocumentoItcmd', () => {
    for (const [uf, doc] of Object.entries<ItcmdParametroFirestore>(ITCMD_PARAMETROS_VERSIONADOS)) {
      expect(() => validarDocumentoItcmd(uf, doc, '[teste]'), uf).not.toThrow();
    }
  });

  it('o conjunto completo passa na validação estrutural', () => {
    expect(() => validarConjuntoItcmd(ITCMD_PARAMETROS_VERSIONADOS)).not.toThrow();
  });

  it('nenhum indexador cita arquivo ou URL interna', () => {
    for (const doc of Object.values<ItcmdParametroFirestore>(ITCMD_PARAMETROS_VERSIONADOS)) {
      if (!doc.indexador) continue;
      expect(doc.indexador.fonte).not.toMatch(/docs\/|https?:\/\//);
    }
  });
});

describe('ItcmdParametrosRepository (local)', () => {
  const repo = new ItcmdParametrosRepository();

  afterEach(() => vi.unstubAllGlobals());

  it('nasce carregado, sem carga remota ou assíncrona', () => {
    expect(repo.estaCarregado()).toBe(true);
    expect(Reflect.has(repo, 'carregar')).toBe(false);
  });

  it('funciona sem localStorage', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(new ItcmdParametrosRepository().estaCarregado()).toBe(true);
  });

  it('SP é flat 4%', () => {
    expect(repo.obterRegra('SP')).toEqual({ tipo: 'flat', aliquota: 4 });
  });

  it('RS é progressivo gradual com UPF-RS e vigência preservada', () => {
    const regra = repo.obterRegra('RS');
    expect(regra?.tipo).toBe('progressivo gradual');
    expect(regra?.indexador).toBe('UPF-RS');
    expect(regra?.valorIndexador).toBe(28.3264);
    const rs = repo.listarResumo().find(r => r.uf === 'RS');
    expect(rs?.vigenciaIndexador).toBe('abril/2026');
    expect(rs?.statusIndexador).toBe('oficial');
  });

  it('SE é último valor conhecido com vigência outubro/2025 e observação', () => {
    const se = repo.listarResumo().find(r => r.uf === 'SE');
    expect(se?.indexador).toBe('UFP/SE');
    expect(se?.valorIndexador).toBe(76.06);
    expect(se?.statusIndexador).toBe('ultimo-conhecido');
    expect(se?.vigenciaIndexador).toBe('outubro/2025');
    expect(se?.observacaoIndexador).toBeTruthy();
  });

  it('UF com limites em reais (GO) não tem indexador', () => {
    const regra = repo.obterRegra('GO');
    expect(regra?.indexador).toBeUndefined();
    expect(regra?.faixas?.[0]).toEqual({ limite: 25000, aliquota: 2 });
  });

  it('UF inexistente, null e undefined retornam null', () => {
    expect(repo.obterRegra('XX')).toBeNull();
    expect(repo.obterRegra(null)).toBeNull();
    expect(repo.obterRegra(undefined)).toBeNull();
    expect(repo.obterRegra('')).toBeNull();
  });

  it('listarResumo deriva do mesmo dataset, em ordem alfabética, com cache estável', () => {
    const resumo = repo.listarResumo();
    expect(resumo).toHaveLength(27);
    const ufs = resumo.map(r => r.uf);
    expect(ufs).toEqual([...ufs].sort());
    expect(repo.listarResumo()).toBe(resumo);
    for (const r of resumo) {
      const doc = ITCMD_PARAMETROS_VERSIONADOS[r.uf as keyof typeof ITCMD_PARAMETROS_VERSIONADOS];
      expect(r.aliquotaFlat).toBe(doc.tipo === 'flat' ? doc.aliquotaFlat : null);
      expect(r.faixas).toHaveLength(doc.faixas.length);
    }
  });
});

describe('validarConjuntoItcmd (dataset inválido não tem fallback silencioso)', () => {
  it('rejeita UF ausente', () => {
    const c = conjuntoValido();
    delete c['SP'];
    expect(() => validarConjuntoItcmd(c)).toThrow(/UF obrigatória ausente: SP/);
  });

  it('rejeita UF extra', () => {
    const c = conjuntoValido();
    c['XX'] = { ...c['SP'], uf: 'XX' };
    expect(() => validarConjuntoItcmd(c)).toThrow(/fora do conjunto canônico/);
  });

  it('rejeita chave divergente de doc.uf', () => {
    const c = conjuntoValido();
    c['SP'] = { ...c['SP'], uf: 'RJ' };
    expect(() => validarConjuntoItcmd(c)).toThrow(/diverge do campo uf/);
  });

  it('rejeita documento estruturalmente inválido', () => {
    const c = conjuntoValido();
    c['SP'] = { ...c['SP'], aliquotaFlat: -1 };
    expect(() => validarConjuntoItcmd(c)).toThrow(/aliquotaFlat válida/);
  });
});
