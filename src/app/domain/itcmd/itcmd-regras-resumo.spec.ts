import '@angular/compiler';
import { beforeEach, describe, expect, it } from 'vitest';
import { ItcmdParametrosRepository } from '../../infrastructure/itcmd-parametros.repository';

describe('RegraItcmdResumo — derivação a partir do dataset versionado', () => {
  let repo: ItcmdParametrosRepository;

  beforeEach(() => {
    repo = new ItcmdParametrosRepository();
  });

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
    expect(go.faixas).toHaveLength(4);
  });
});
