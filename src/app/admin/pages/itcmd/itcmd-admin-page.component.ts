import { Component, OnInit, inject, signal } from '@angular/core';
import { AbstractControl, FormArray, FormBuilder, FormGroup, ReactiveFormsModule, ValidationErrors, ValidatorFn } from '@angular/forms';
import { AdminItcmdService } from '../../admin-itcmd.service';
import type { ItcmdParametroFirestore } from '../../../domain/itcmd/itcmd-parametros.port';
import { criarValidadorLimiteFaixaItcmd, criarValidadorNaoVazio, criarValidadorNumeroNaoNegativo, criarValidadorNumeroNaoNegativoOpcional, criarValidadorTexto } from '../../../shared/input-validation';
import { TipoLimiteTexto } from '../../../shared/text-limits';

interface ParametroRaw {
  uf: string; tipo: ItcmdParametroFirestore['tipo']; aliquotaFlat: number | null;
  faixas: Array<{ limite: number | null; aliquota: number }>;
  indexadorAtivo: boolean; indexadorNome: string; indexadorValor: number | null;
  indexadorVigencia: string; indexadorStatus: 'oficial' | 'ultimo-conhecido';
  indexadorFonte: string; indexadorObservacao: string;
}

@Component({ selector: 'app-itcmd-admin-page', standalone: true, imports: [ReactiveFormsModule], templateUrl: './itcmd-admin-page.component.html', styleUrl: './itcmd-admin-page.component.css' })
export class ItcmdAdminPageComponent implements OnInit {
  private service = inject(AdminItcmdService);
  private fb = inject(FormBuilder);
  readonly loading = signal(true); readonly erroCarregar = signal<string | null>(null);
  readonly salvando = signal(false); readonly erroSalvar = signal<string | null>(null); readonly sucesso = signal(false);
  form!: FormGroup; private original: ItcmdParametroFirestore[] = [];

  get parametrosArray(): FormArray { return this.form.get('parametros') as FormArray; }
  faixasArray(index: number): FormArray { return this.parametrosArray.at(index).get('faixas') as FormArray; }
  tipoGrupo(index: number): string { return this.parametrosArray.at(index).get('tipo')?.value as string; }
  temIndexador(index: number): boolean { return !!this.parametrosArray.at(index).get('indexadorAtivo')?.value; }

  async ngOnInit(): Promise<void> {
    this.form = this.fb.group({ parametros: this.fb.array([]) });
    try {
      const documentos = await this.service.carregar();
      this.original = documentos;
      documentos.forEach(documento => this.parametrosArray.push(this.criarGrupoParametro(documento)));
    } catch (erro) { this.erroCarregar.set(erro instanceof Error ? erro.message : String(erro)); }
    finally { this.loading.set(false); }
  }

  onTipoChange(index: number): void {
    const grupo = this.parametrosArray.at(index) as FormGroup;
    const tipo = grupo.get('tipo')?.value as string;
    const faixas = grupo.get('faixas') as FormArray;
    if (tipo === 'flat') while (faixas.length) faixas.removeAt(0);
    else if (!faixas.length) { faixas.push(this.criarGrupoFaixa(100000, 0)); faixas.push(this.criarGrupoFaixa(null, 0)); }
    this.atualizarValidadorAliquota(grupo, tipo);
  }
  adicionarFaixa(index: number): void { this.faixasArray(index).push(this.criarGrupoFaixa(null, 0)); }
  removerFaixa(parametro: number, faixa: number): void { this.faixasArray(parametro).removeAt(faixa); }
  toggleIndexador(index: number): void {
    const grupo = this.parametrosArray.at(index) as FormGroup;
    const ativo = !grupo.get('indexadorAtivo')?.value;
    grupo.get('indexadorAtivo')?.setValue(ativo);
    this.atualizarValidadoresIndexador(grupo, ativo);
  }

  async salvar(): Promise<void> {
    if (!confirm('Salvar as alterações de ITCMD? Elas serão aplicadas imediatamente.')) return;
    this.erroSalvar.set(null); this.sucesso.set(false); this.salvando.set(true);
    try {
      const parametros = this.extrairParametros();
      await this.service.salvar(parametros, this.original);
      this.original = parametros; this.sucesso.set(true);
    } catch (erro) { this.erroSalvar.set(erro instanceof Error ? erro.message : String(erro)); }
    finally { this.salvando.set(false); }
  }

  private criarGrupoParametro(doc: ItcmdParametroFirestore): FormGroup {
    const grupo = this.fb.group({
      uf: [{ value: doc.uf, disabled: true }], tipo: [doc.tipo],
      aliquotaFlat: [doc.aliquotaFlat, criarValidadorNumeroNaoNegativoOpcional()],
      faixas: this.fb.array((doc.faixas ?? []).map(faixa => this.criarGrupoFaixa(faixa.limite, faixa.aliquota)), this.criarValidadorFaixas()),
      indexadorAtivo: [!!doc.indexador], indexadorNome: [doc.indexador?.nome ?? '', criarValidadorTexto(TipoLimiteTexto.TEXTO_CURTO)],
      indexadorValor: [doc.indexador?.valor ?? null, criarValidadorNumeroNaoNegativoOpcional()],
      indexadorVigencia: [doc.indexador?.vigencia ?? '', criarValidadorTexto(TipoLimiteTexto.TEXTO_CURTO)],
      indexadorStatus: [doc.indexador?.status ?? 'oficial'], indexadorFonte: [doc.indexador?.fonte ?? '', criarValidadorTexto(TipoLimiteTexto.TEXTO_LONGO)],
      indexadorObservacao: [doc.indexador?.observacao ?? '', criarValidadorTexto(TipoLimiteTexto.TEXTO_LONGO)],
    });
    this.atualizarValidadorAliquota(grupo, doc.tipo);
    this.atualizarValidadoresIndexador(grupo, !!doc.indexador);
    return grupo;
  }
  private criarGrupoFaixa(limite: number | null, aliquota: number): FormGroup {
    return this.fb.group({ limite: [limite, criarValidadorLimiteFaixaItcmd()], aliquota: [aliquota, criarValidadorNumeroNaoNegativo()] });
  }
  private extrairParametros(): ItcmdParametroFirestore[] {
    return this.parametrosArray.controls.map(controle => {
      const v = controle.getRawValue() as ParametroRaw;
      return { uf: v.uf, tipo: v.tipo, aliquotaFlat: v.tipo === 'flat' ? v.aliquotaFlat : null, faixas: v.tipo === 'flat' ? [] : v.faixas,
        indexador: v.indexadorAtivo ? { nome: v.indexadorNome, valor: v.indexadorValor as number, vigencia: v.indexadorVigencia, status: v.indexadorStatus, fonte: v.indexadorFonte, ...(v.indexadorObservacao ? { observacao: v.indexadorObservacao } : {}) } : null };
    });
  }
  private criarValidadorFaixas(): ValidatorFn {
    return (controle: AbstractControl): ValidationErrors | null => {
      const array = controle as FormArray; const tipo = controle.parent?.get('tipo')?.value as string | undefined;
      if (tipo && tipo !== 'flat' && !array.length) return { faixaInvalida: true };
      const limites = array.controls.map(item => item.get('limite')?.value as number | null);
      for (let i = 0; i < limites.length - 1; i++) if (limites[i] === null || (limites[i + 1] !== null && (limites[i + 1] as number) <= (limites[i] as number))) return { faixaInvalida: true };
      return null;
    };
  }
  private atualizarValidadorAliquota(grupo: FormGroup, tipo: string): void {
    const controle = grupo.get('aliquotaFlat')!; controle.setValidators(tipo === 'flat' ? criarValidadorNumeroNaoNegativo() : criarValidadorNumeroNaoNegativoOpcional()); controle.updateValueAndValidity();
  }
  private atualizarValidadoresIndexador(grupo: FormGroup, ativo: boolean): void {
    for (const [campo, limite] of [['indexadorNome', TipoLimiteTexto.TEXTO_CURTO], ['indexadorVigencia', TipoLimiteTexto.TEXTO_CURTO], ['indexadorFonte', TipoLimiteTexto.TEXTO_LONGO]] as const) {
      const controle = grupo.get(campo)!; controle.setValidators(ativo ? [criarValidadorNaoVazio(), criarValidadorTexto(limite)] : null); controle.updateValueAndValidity();
    }
    const valor = grupo.get('indexadorValor')!; valor.setValidators(ativo ? criarValidadorNumeroNaoNegativo() : criarValidadorNumeroNaoNegativoOpcional()); valor.updateValueAndValidity();
  }
}
