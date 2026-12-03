import { Injectable } from '@angular/core';
import type { ResultadoCalculo } from '../../domain/calculo/calculo.service';
import { CalculoService } from '../../domain/calculo/calculo.service';
import type { Atribuicao, Espolio } from '../../domain/entities/espolio.types';
import { EspolioStateService } from '../espolio-state.service';
import { DistribuicaoService } from '../../domain/divisao/distribuicao.service';

export interface CalcularPartilhaOptions {
  incluirSugestao: boolean;
}

export interface ResultadoPartilha {
  resultado: ResultadoCalculo;
  atribuicoes: Atribuicao[];
}

@Injectable({ providedIn: 'root' })
export class CalcularPartilhaUseCase {
  constructor(
    private calculoService: CalculoService,
    private distribuicaoService: DistribuicaoService,
    private espolioStateService: EspolioStateService
  ) {}

  executar(espolio: Espolio, options: CalcularPartilhaOptions): ResultadoPartilha {
    const resultado = this.calculoService.calcular(espolio);
    const atribuicoes = options.incluirSugestao
      ? this.distribuicaoService.sugerirDivisao(espolio, resultado)
      : espolio.atribuicoes ?? [];

    if (options.incluirSugestao) {
      this.espolioStateService.salvarDivisao(atribuicoes);
    }

    return { resultado, atribuicoes };
  }
}
