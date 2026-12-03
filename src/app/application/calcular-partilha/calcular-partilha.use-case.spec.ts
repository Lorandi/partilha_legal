import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { CalcularPartilhaUseCase } from './calcular-partilha.use-case';
import { CalculoService } from '../../domain/calculo/calculo.service';
import { DistribuicaoService } from '../../domain/divisao/distribuicao.service';
import { EspolioStateService } from '../espolio-state.service';
import { ITCMD_PARAMETROS } from '../../domain/itcmd/itcmd-parametros.port';
import type { ItcmdParametrosPort } from '../../domain/itcmd/itcmd-parametros.port';
import type { Atribuicao } from '../../domain/entities/espolio.types';
import { bemComum, criarEspolio, filho } from '../../test-helpers';

const fakeItcmdParametros: ItcmdParametrosPort = {
  estaCarregado: () => true,
  obterRegra: () => null,
  listarResumo: () => []
};
const itcmdInjector = Injector.create({ providers: [{ provide: ITCMD_PARAMETROS, useValue: fakeItcmdParametros }] });

describe('CalcularPartilhaUseCase', () => {
  let salvarDivisao: ReturnType<typeof vi.fn>;
  let useCase: CalcularPartilhaUseCase;

  beforeEach(() => {
    salvarDivisao = vi.fn();
    const injector = Injector.create({
      providers: [
        { provide: EspolioStateService, useValue: { salvarDivisao } },
      ]
    });
    useCase = new CalcularPartilhaUseCase(
      runInInjectionContext(itcmdInjector, () => new CalculoService()),
      new DistribuicaoService(),
      injector.get(EspolioStateService)
    );
  });

  it('calcula a partilha sem sugerir divisao quando incluirSugestao = false', () => {
    const espolio = criarEspolio({
      herdeiros: [filho('Ana')],
      bens: [bemComum(100_000)]
    });

    const { resultado, atribuicoes } = useCase.executar(espolio, { incluirSugestao: false });

    expect(resultado.quotas).toHaveLength(1);
    expect(atribuicoes).toEqual(espolio.atribuicoes);
    expect(salvarDivisao).not.toHaveBeenCalled();
  });

  it('calcula, sugere e persiste atribuicoes quando incluirSugestao = true', () => {
    const espolio = criarEspolio({
      herdeiros: [filho('Ana')],
      bens: [bemComum(100_000)]
    });

    const { resultado, atribuicoes } = useCase.executar(espolio, { incluirSugestao: true });

    expect(resultado.quotas).toHaveLength(1);
    expect(atribuicoes).toEqual<Atribuicao[]>([
      expect.objectContaining({ bemId: espolio.bens[0].id, herdeiroId: espolio.herdeiros[0].id, percentual: 100 }) as Atribuicao
    ]);
    expect(salvarDivisao).toHaveBeenCalledTimes(1);
    expect(salvarDivisao).toHaveBeenCalledWith(atribuicoes);
  });

  it('retorna [] quando atribuicoes é undefined e incluirSugestao = false', () => {
    const espolio = criarEspolio({
      herdeiros: [filho('Ana')],
      bens: [bemComum(50_000)],
      atribuicoes: undefined
    });

    const { atribuicoes } = useCase.executar(espolio, { incluirSugestao: false });

    expect(atribuicoes).toEqual([]);
    expect(salvarDivisao).not.toHaveBeenCalled();
  });

  it('distribui bens entre múltiplos herdeiros quando incluirSugestao = true', () => {
    const ana = filho('Ana');
    const bruno = filho('Bruno');
    const espolio = criarEspolio({
      herdeiros: [ana, bruno],
      bens: [bemComum(100_000)]
    });

    const { resultado, atribuicoes } = useCase.executar(espolio, { incluirSugestao: true });

    expect(resultado.quotas).toHaveLength(2);
    expect(resultado.heranca).toBe(100_000);
    expect(resultado.meacao).toBe(0);
    const bemId = espolio.bens[0].id;
    const herdeiroIds = atribuicoes.map(a => a.herdeiroId);
    expect(herdeiroIds).toContain(ana.id);
    expect(herdeiroIds).toContain(bruno.id);
    const totalPercentual = atribuicoes
      .filter(a => a.bemId === bemId)
      .reduce((acc, a) => acc + a.percentual, 0);
    expect(totalPercentual).toBe(100);
    expect(salvarDivisao).toHaveBeenCalledTimes(1);
  });

  it('calcula corretamente heranca e meacao no resultado', () => {
    const espolio = criarEspolio({
      herdeiros: [filho('Ana')],
      bens: [bemComum(200_000)]
    });

    const { resultado } = useCase.executar(espolio, { incluirSugestao: false });

    expect(resultado.heranca).toBe(200_000);
    expect(resultado.meacao).toBe(0);
    expect(resultado.quotas[0].percentual).toBe(100);
  });
});
