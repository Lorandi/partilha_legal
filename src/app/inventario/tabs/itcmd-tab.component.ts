import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { Component, HostListener, Input, inject } from '@angular/core';
import type { ResultadoCalculo } from '../../domain/calculo/calculo.service';
import type { Atribuicao, Espolio } from '../../domain/entities/espolio.types';
import { ItcmdPorDivisaoService } from '../../domain/itcmd/itcmd-por-divisao.service';
import type { ResultadoItcmdPorDivisao } from '../../domain/itcmd/itcmd-por-divisao.service';
import type { RegraItcmdResumo } from '../../domain/itcmd/itcmd-regras-resumo';
import { obterRotuloTipoRegraItcmd } from '../../domain/itcmd/itcmd-tipo';
import { ITCMD_PARAMETROS } from '../../domain/itcmd/itcmd-parametros.port';
import { ITCMD_PARAMETROS_REFERENCIA } from '../../domain/itcmd/itcmd-parametros.data';

@Component({
  selector: 'app-itcmd-tab',
  standalone: true,
  imports: [CurrencyPipe, DecimalPipe],
  templateUrl: './itcmd-tab.component.html',
  styleUrls: ['../inventario-shared.css', './itcmd-tab.component.css']
})
export class ItcmdTabComponent {
  @Input({ required: true }) espolio!: Espolio;
  @Input({ required: true }) resultado!: ResultadoCalculo | null;
  @Input({ required: true }) atribuicoes!: Atribuicao[];

  private itcmdSvc = inject(ItcmdPorDivisaoService);
  private itcmdParametros = inject(ITCMD_PARAMETROS);

  readonly dataBaseParametros = ITCMD_PARAMETROS_REFERENCIA;
  readonly avisoEstimativa =
    'Estimativa informativa de ITCMD. As regras, bases, isenções, faixas e indexadores devem ser conferidos na legislação estadual vigente e com profissional habilitado.';

  mostrarModalAliquotasItcmd = false;

  get regrasResumo(): RegraItcmdResumo[] {
    return this.itcmdParametros.listarResumo();
  }

  get calculoItcmd(): ResultadoItcmdPorDivisao | null {
    if (!this.resultado) return null;
    return this.itcmdSvc.calcular(this.espolio, this.resultado, this.atribuicoes);
  }

  abrirModalAliquotas(): void {
    this.mostrarModalAliquotasItcmd = true;
  }

  fecharModalAliquotas(): void {
    this.mostrarModalAliquotasItcmd = false;
  }

  unidadeFaixa(regra: RegraItcmdResumo): string {
    return regra.indexador ?? 'R$';
  }

  rotuloTipo(regra: RegraItcmdResumo): string {
    return obterRotuloTipoRegraItcmd(regra.tipo);
  }

  @HostListener('document:keydown.escape')
  fecharModalPorEscape(): void {
    if (this.mostrarModalAliquotasItcmd) {
      this.fecharModalAliquotas();
    }
  }
}
