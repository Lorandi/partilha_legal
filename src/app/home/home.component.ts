import { ChangeDetectorRef, Component, ElementRef, HostListener, NgZone, OnDestroy, OnInit, Optional, ViewChild } from '@angular/core';
import { NgFor, DatePipe } from '@angular/common';
import { ReactiveFormsModule, FormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import type { User } from '@angular/fire/auth';
import type { Espolio } from '../domain/entities/espolio.types';
import { EspolioStateService } from '../application/espolio-state.service';
import { AuthService } from '../infrastructure/auth.service';
import { PlanoService, Plano } from '../infrastructure/plano.service';
import { IconActionButtonComponent } from '../shared/icon-action-button.component';
import { TextLimitDirective } from '../shared/text-limit.directive';
import { TipoLimiteTexto, LIMITE_CARACTERES_TEXTO, criarValidadorTexto } from '../shared/input-validation';

const CHAVE_PERFIL_PENDENTE = 'partilha-legal:perfil-pendente:v1';

type AcaoAposAceite =
  | { tipo: 'novo' }
  | { tipo: 'abrir'; id: string }
  | { tipo: 'editar'; id: string };

type PerfilPendenteCadastro = {
  uid: string;
  nome: string;
  email: string;
};

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [ReactiveFormsModule, FormsModule, NgFor, DatePipe, IconActionButtonComponent, TextLimitDirective],
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.css']
})
export class HomeComponent implements OnInit, OnDestroy {
  @ViewChild('nomeCalculoInput') nomeCalculoInput!: ElementRef<HTMLInputElement>;

  readonly tipoLimiteTexto = TipoLimiteTexto;
  readonly limiteCaracteresTexto = LIMITE_CARACTERES_TEXTO;

  // Estado de autenticação
  usuario: User | null = null;
  carregando = true;
  erroLogin: string | null = null;
  msgResetSenha: string | null = null;
  loginGoogleEmAndamento = false;
  sincronizacaoInicialEmAndamento = false;
  encerrandoSessao = false;
  erroSessao: string | null = null;
  plano: Plano = 'free';
  private sincronizacaoInicialFalhou = false;

  // Disclaimer legal
  disclaimerAberto = false;
  disclaimerAceito = false;
  private acaoAposAceite: AcaoAposAceite | null = null;
  private dataAceiteDisclaimer: string | null = null;

  // Formulários
  modalAberto = false;
  modalCadastroAberto = false;
  form!: FormGroup;
  formLogin!: FormGroup;
  formCadastro!: FormGroup;
  modoAuth: 'login' | 'cadastro' = 'login';
  erroCadastro: string | null = null;
  enviandoCadastro = false;

  espolios: Espolio[] = [];
  private authSub?: Subscription;
  private planoSub?: Subscription;
  private recuperandoPerfilPendente = false;
  private uidsComGarantiaEmAndamento = new Set<string>();

  readonly regimes = [
    { value: 'comunhao_parcial',       label: 'Comunhão parcial de bens' },
    { value: 'comunhao_universal',     label: 'Comunhão universal de bens' },
    { value: 'separacao_convencional', label: 'Separação convencional de bens' },
    { value: 'separacao_obrigatoria',  label: 'Separação obrigatória de bens' }
  ];

  readonly estados = [
    'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA',
    'MT','MS','MG','PA','PB','PE','PI','PR','RJ','RN',
    'RO','RR','RS','SC','SE','SP','TO'
  ];

  constructor(
    private fb: FormBuilder,
    private espolioService: EspolioStateService,
    private authService: AuthService,
    private router: Router,
    private cdr: ChangeDetectorRef,
    private ngZone: NgZone,
    @Optional() private planoService: PlanoService | null = null
  ) {}

  ngOnInit(): void {
    this.planoSub = this.planoService?.plano$.subscribe(plano => {
      this.plano = plano;
      this.cdr.detectChanges();
    });
    this.form = this.fb.group({
      nomeCalculo:  ['', [Validators.required, criarValidadorTexto(TipoLimiteTexto.TEXTO_CURTO)]],
      nomeFalecido: ['', [Validators.required, criarValidadorTexto(TipoLimiteTexto.TEXTO_CURTO)]],
      dataFalecimento: ['', Validators.required],
      temConjuge:   ['', Validators.required],
      regimeBens:   [''],
      estadoItcmd:  ['']
    });

    this.form.get('temConjuge')!.valueChanges.subscribe((valor: string) => {
      const regimeBensCtrl = this.form.get('regimeBens')!;
      if (valor === 'sim') {
        regimeBensCtrl.setValidators(Validators.required);
      } else {
        regimeBensCtrl.clearValidators();
        regimeBensCtrl.reset('');
      }
      regimeBensCtrl.updateValueAndValidity();
    });

    this.formLogin = this.fb.group({
      email: ['', [Validators.required, Validators.email, criarValidadorTexto(TipoLimiteTexto.TEXTO_LONGO)]],
      senha: ['', [Validators.required, Validators.minLength(6), criarValidadorTexto(TipoLimiteTexto.TEXTO_CURTO)]]
    });

    this.formCadastro = this.fb.group({
      nome:  ['', [Validators.required, Validators.minLength(2), criarValidadorTexto(TipoLimiteTexto.TEXTO_CURTO)]],
      email: ['', [Validators.required, Validators.email, criarValidadorTexto(TipoLimiteTexto.TEXTO_LONGO)]],
      senha: ['', [Validators.required, Validators.minLength(6), criarValidadorTexto(TipoLimiteTexto.TEXTO_CURTO)]]
    });

    this.authSub = this.authService.user$.subscribe(async (usuario) => {
      this.usuario = usuario;
      this.carregando = false;

      if (usuario) {
        this.erroLogin = null;
        if (this.loginGoogleEmAndamento) {
          try {
            await this.sincronizarInicialmente(usuario);
            this.ngZone.run(() => {
              this.loginGoogleEmAndamento = false;
              this.sincronizacaoInicialEmAndamento = false;
              this.cdr.detectChanges();
            });
          } catch {
            this.sincronizacaoInicialFalhou = true;
            this.ngZone.run(() => {
              this.loginGoogleEmAndamento = false;
              this.sincronizacaoInicialEmAndamento = false;
              this.erroLogin = 'Erro ao sincronizar dados. Tente novamente.';
              this.cdr.detectChanges();
            });
            await this.authService.logout();
            return;
          }
        } else {
          // Login por e-mail ou sessão restaurada: bloqueia a interface durante toda a sincronização.
          this.erroSessao = null;
          this.sincronizacaoInicialEmAndamento = true;
          this.cdr.detectChanges();
          try {
            await this.sincronizarInicialmente(usuario);
          } catch (e) {
            console.error('[Auth] Erro ao sincronizar:', e);
            this.erroSessao = 'Erro ao sincronizar dados. Tente novamente.';
            this.espolios = this.ordenarEspolios(this.espolioService.listar());
          } finally {
            this.sincronizacaoInicialEmAndamento = false;
          }
        }
      } else {
        if (!this.sincronizacaoInicialFalhou) {
          this.erroLogin = null;
        }
        this.sincronizacaoInicialFalhou = false;
        this.loginGoogleEmAndamento = false;
        this.sincronizacaoInicialEmAndamento = false;
        this.encerrandoSessao = false;
        this.espolios = [];
      }
      this.cdr.detectChanges();
    });
  }

  ngOnDestroy(): void {
    this.authSub?.unsubscribe();
    this.planoSub?.unsubscribe();
  }

  // ── Auth ──────────────────────────────────────────────────────────────────────

  async loginGoogle(): Promise<void> {
    this.erroLogin = null;
    this.loginGoogleEmAndamento = true;
    this.sincronizacaoInicialEmAndamento = true;
    this.cdr.detectChanges();
    try {
      await this.authService.loginGoogle();
    } catch (e: unknown) {
      const codigo = typeof e === 'object' && e !== null && 'code' in e
        ? String((e as { code: unknown }).code)
        : '';
      const cancelouPopup =
        codigo === 'auth/popup-closed-by-user' ||
        codigo === 'auth/cancelled-popup-request';
      if (!cancelouPopup) {
        console.error('[Auth] Erro ao entrar com Google:', e);
      }
      this.ngZone.run(() => {
        this.loginGoogleEmAndamento = false;
        this.sincronizacaoInicialEmAndamento = false;
        if (!cancelouPopup) {
          this.erroLogin = 'Erro ao entrar com Google.';
        }
        this.cdr.detectChanges();
      });
    }
  }

  async loginEmail(): Promise<void> {
    if (this.formLogin.invalid) { this.formLogin.markAllAsTouched(); return; }
    this.erroLogin = null;
    this.enviandoLogin = true;
    this.cdr.detectChanges();
    const { email, senha } = this.formLogin.value;
    try {
      await this.authService.loginEmailSenha(email, senha);
    } catch {
      this.erroLogin = 'E-mail ou senha incorretos.';
    } finally {
      this.ngZone.run(() => {
        this.enviandoLogin = false;
        this.cdr.detectChanges();
      });
    }
  }

  abrirModalCadastro(): void {
    this.formCadastro.reset();
    this.erroCadastro = null;
    this.modalCadastroAberto = true;
  }

  fecharModalCadastro(): void {
    this.modalCadastroAberto = false;
  }

  async cadastrar(): Promise<void> {
    if (this.formCadastro.invalid) { this.formCadastro.markAllAsTouched(); return; }
    this.erroCadastro = null;
    this.enviandoCadastro = true;
    this.cdr.detectChanges();
    const { nome, email, senha } = this.formCadastro.value;
    try {
      const cred = await this.authService.registerEmailSenha(email, senha);
      this.uidsComGarantiaEmAndamento.add(cred.user.uid);
      await this.salvarPerfilComFallback({ uid: cred.user.uid, nome, email });

      this.fecharModalCadastro();
    } catch (e: unknown) {
      console.error('[Auth] Erro ao cadastrar usuário:', e);
      const codigo = typeof e === 'object' && e !== null && 'code' in e ? String(e.code) : null;
      this.erroCadastro = codigo === 'auth/email-already-in-use'
        ? 'Este e-mail já está cadastrado. Tente entrar ou recuperar a senha.'
        : 'Não foi possível criar a conta. Verifique os dados ou tente outro e-mail.';
    } finally {
      this.ngZone.run(() => {
        this.enviandoCadastro = false;
        this.cdr.detectChanges();
      });
    }
  }

  enviandoLogin = false;
  enviandoReset = false;

  async resetarSenha(): Promise<void> {
    const email = this.formLogin.get('email')?.value;
    if (!email) return;
    this.erroLogin = null;
    this.msgResetSenha = null;
    this.enviandoReset = true;
    this.cdr.detectChanges();
    try {
      await this.authService.resetarSenha(email);
      this.msgResetSenha = 'Se este endereço estiver cadastrado, você receberá um e-mail de recuperação em instantes.';
    } catch {
      this.erroLogin = 'Não foi possível enviar o e-mail de recuperação. Verifique o endereço.';
    } finally {
      this.ngZone.run(() => {
        this.enviandoReset = false;
        this.cdr.detectChanges();
      });
    }
  }

  async logout(): Promise<void> {
    if (this.encerrandoSessao) return;
    this.erroSessao = null;
    this.encerrandoSessao = true;
    this.cdr.detectChanges();
    try {
      // Nenhuma gravação/exclusão pendente pode começar depois do signOut: espera primeiro,
      // limpa o cache enquanto o usuário ainda está autenticado e só então encerra a sessão.
      await this.espolioService.aguardarPersistenciaPendente();
      this.espolioService.limparCache();
      await this.authService.logout();
      this.espolios = [];
      this.formLogin.reset();
    } catch {
      console.error('[Auth] Falha ao encerrar a sessão.');
      this.erroSessao = 'Não foi possível encerrar a sessão. Tente novamente.';
    } finally {
      this.ngZone.run(() => {
        this.encerrandoSessao = false;
        this.cdr.detectChanges();
      });
    }
  }

  private async sincronizarInicialmente(usuario: User): Promise<void> {
    if (this.deveGarantirPerfilNoLogin(usuario)) {
      await this.salvarPerfilComFallback(this.criarPerfilPendenteDoUsuario(usuario));
    }
    await this.recuperarPerfilPendente(usuario);
    await this.espolioService.sincronizar(usuario.uid);
    this.espolios = this.ordenarEspolios(this.espolioService.listar());
  }

  private async recuperarPerfilPendente(usuario: User): Promise<void> {
    if (this.recuperandoPerfilPendente) return;

    const perfilPendente = this.lerPerfilPendente();
    if (!perfilPendente || perfilPendente.uid !== usuario.uid) return;

    this.recuperandoPerfilPendente = true;

    try {
      await this.authService.garantirPerfilUsuario(usuario.uid, perfilPendente.nome, perfilPendente.email);
      this.limparPerfilPendente();
    } catch (e) {
      console.error('[Auth] Erro ao recuperar perfil pendente:', e);
    } finally {
      this.recuperandoPerfilPendente = false;
    }
  }

  private salvarPerfilPendente(perfil: PerfilPendenteCadastro): void {
    localStorage.setItem(CHAVE_PERFIL_PENDENTE, JSON.stringify(perfil));
  }

  private criarPerfilPendenteDoUsuario(usuario: User): PerfilPendenteCadastro {
    const email = usuario.email ?? '';
    const nome = usuario.displayName?.trim() || email.split('@')[0] || 'Usuário';

    return {
      uid: usuario.uid,
      nome,
      email
    };
  }

  private deveGarantirPerfilNoLogin(usuario: User): boolean {
    // Evita chamada duplicada quando o cadastro por e-mail já garantiu o perfil
    // antes da primeira emissão do user$ para o mesmo UID.
    if (this.uidsComGarantiaEmAndamento.has(usuario.uid)) {
      this.uidsComGarantiaEmAndamento.delete(usuario.uid);
      return false;
    }

    return true;
  }

  private async salvarPerfilComFallback(perfil: PerfilPendenteCadastro): Promise<void> {
    try {
      await this.authService.garantirPerfilUsuario(perfil.uid, perfil.nome, perfil.email);
      this.limparPerfilPendente();
    } catch (e) {
      console.error('[Auth] Erro ao salvar perfil, guardando pendência:', e);
      this.salvarPerfilPendente(perfil);
    }
  }

  private lerPerfilPendente(): PerfilPendenteCadastro | null {
    const raw = localStorage.getItem(CHAVE_PERFIL_PENDENTE);
    if (!raw) return null;

    try {
      return JSON.parse(raw) as PerfilPendenteCadastro;
    } catch {
      this.limparPerfilPendente();
      return null;
    }
  }

  private limparPerfilPendente(): void {
    localStorage.removeItem(CHAVE_PERFIL_PENDENTE);
  }

  private ordenarEspolios(lista: Espolio[]): Espolio[] {
    return lista.slice().sort((a, b) => {
      const ma = a.modifiedAt;
      const mb = b.modifiedAt;
      if (ma && mb) {
        if (ma !== mb) return ma > mb ? -1 : 1;
        const ca = a.createdAt;
        const cb = b.createdAt;
        if (ca && cb) return ca > cb ? -1 : ca < cb ? 1 : 0;
        if (ca) return -1;
        if (cb) return 1;
        return 0;
      }
      if (ma) return -1;
      if (mb) return 1;
      return 0;
    });
  }

  // ── Disclaimer legal ──────────────────────────────────────────────────────────

  abrirDisclaimer(acao: AcaoAposAceite): void {
    this.acaoAposAceite = acao;
    this.dataAceiteDisclaimer = null;
    this.disclaimerAceito = false;
    this.disclaimerAberto = true;
  }

  fecharDisclaimer(): void {
    this.disclaimerAberto = false;
    this.acaoAposAceite = null;
  }

  confirmarDisclaimer(): void {
    if (!this.disclaimerAceito) return;
    this.dataAceiteDisclaimer = new Date().toISOString();
    this.disclaimerAberto = false;
    const acao = this.acaoAposAceite;
    this.acaoAposAceite = null;
    if (!acao) return;
    if (acao.tipo === 'novo') {
      this.abrirModal();
    } else if (acao.tipo === 'abrir') {
      this.espolioService.registrarAceiteDisclaimer(acao.id);
      this.espolioService.setAtual(acao.id);
      this.router.navigate(['/inventario']);
    } else if (acao.tipo === 'editar') {
      this.espolioService.registrarAceiteDisclaimer(acao.id);
      this.espolioService.setAtual(acao.id);
      this.router.navigate(['/inventario'], { queryParams: { editar: 'dados' } });
    }
  }

  // ── Modal novo cálculo ────────────────────────────────────────────────────────

  get exibirRegimeBens(): boolean {
    return this.form.get('temConjuge')?.value === 'sim';
  }

  abrirModal(): void {
    this.form.reset();
    this.modalAberto = true;
    setTimeout(() => this.nomeCalculoInput.nativeElement.focus(), 0);
  }

  fecharModal(): void {
    this.modalAberto = false;
  }

  onOverlayClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('overlay')) {
      this.fecharModal();
    }
  }

  @HostListener('document:keydown.escape')
  onEsc(): void {
    if (this.sincronizacaoInicialEmAndamento) return;
    if (this.disclaimerAberto) { this.fecharDisclaimer(); return; }
    if (this.modalAberto) this.fecharModal();
  }

  // ── Espólios ──────────────────────────────────────────────────────────────────

  abrirEspolio(id: string): void {
    const espolio = this.espolioService.listar().find(e => e.id === id);
    if (espolio && !espolio.disclaimerAceitoEm) {
      this.abrirDisclaimer({ tipo: 'abrir', id });
      return;
    }
    this.espolioService.setAtual(id);
    this.router.navigate(['/inventario']);
  }

  editarEspolio(id: string, event: MouseEvent): void {
    event.stopPropagation();
    const espolio = this.espolioService.listar().find(e => e.id === id);
    if (espolio && !espolio.disclaimerAceitoEm) {
      this.abrirDisclaimer({ tipo: 'editar', id });
      return;
    }
    this.espolioService.setAtual(id);
    this.router.navigate(['/inventario'], { queryParams: { editar: 'dados' } });
  }

  deletar(id: string, event: MouseEvent): void {
    event.stopPropagation();
    if (!confirm('Excluir este cálculo? Esta ação não pode ser desfeita.')) return;
    this.espolioService.remover(id);
    this.espolios = this.ordenarEspolios(this.espolioService.listar());
  }

  onSubmit(): void {
    if (this.form.invalid) return;
    const { nomeCalculo, nomeFalecido, dataFalecimento, temConjuge, regimeBens, estadoItcmd } = this.form.value;
    this.espolioService.criar({
      nomeCalculo,
      nomeFalecido,
      dataFalecimento,
      temConjuge: temConjuge === 'sim',
      regimeBens: temConjuge === 'sim' ? regimeBens : null,
      estadoItcmd: estadoItcmd || null,
      disclaimerAceitoEm: this.dataAceiteDisclaimer ?? new Date().toISOString()
    });
    this.router.navigate(['/inventario']);
  }
}
