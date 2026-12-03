// @vitest-environment jsdom
import '@angular/compiler';
import { ChangeDetectorRef, Injector, NgZone } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { Router } from '@angular/router';
import type { User } from '@angular/fire/auth';
import { Observable, Subject, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HomeComponent } from './home.component';
import { AuthService } from '../infrastructure/auth.service';
import { EspolioStateService } from '../application/espolio-state.service';
import { criarEspolio } from '../test-helpers';

const CHAVE_PERFIL_PENDENTE = 'partilha-legal:perfil-pendente:v1';

type AuthMock = {
  user$: Observable<User | null>;
  loginGoogle: ReturnType<typeof vi.fn>;
  loginEmailSenha: ReturnType<typeof vi.fn>;
  registerEmailSenha: ReturnType<typeof vi.fn>;
  garantirPerfilUsuario: ReturnType<typeof vi.fn>;
  salvarPerfilUsuario: ReturnType<typeof vi.fn>;
  resetarSenha: ReturnType<typeof vi.fn>;
  logout: ReturnType<typeof vi.fn>;
};

type LocalStorageMock = {
  store: Record<string, string>;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  clear(): void;
};

function criarComponente(authOverrides: Partial<AuthMock> = {}, espolioOverrides: Partial<Record<string, ReturnType<typeof vi.fn>>> = {}) {
  const authMock = { ...authMockBase, ...authOverrides };

  const espolioMock = {
    listar: vi.fn().mockReturnValue([]),
    sincronizar: vi.fn().mockResolvedValue(undefined),
    limparCache: vi.fn(),
    aguardarPersistenciaPendente: vi.fn().mockResolvedValue(undefined),
    criar: vi.fn(),
    remover: vi.fn(),
    setAtual: vi.fn(),
    registrarAceiteDisclaimer: vi.fn(),
    ...espolioOverrides
  };
  const routerMock = { navigate: vi.fn() };
  const cdrMock = { detectChanges: vi.fn() };
  const ngZoneMock = { run: vi.fn((fn: () => void) => fn()) };

  const injector = Injector.create({
    providers: [
      FormBuilder,
      { provide: EspolioStateService, useValue: espolioMock },
      { provide: AuthService, useValue: authMock },
      { provide: Router, useValue: routerMock },
      { provide: ChangeDetectorRef, useValue: cdrMock },
      { provide: NgZone, useValue: ngZoneMock },
    ]
  });

  const comp = new HomeComponent(
    injector.get(FormBuilder),
    injector.get(EspolioStateService),
    injector.get(AuthService),
    injector.get(Router),
    injector.get(ChangeDetectorRef),
    injector.get(NgZone)
  );

  comp.ngOnInit();

  return { comp, authMock, espolioMock, routerMock };
}

const authMockBase: AuthMock = {
  user$: of(null),
  loginGoogle: vi.fn(),
  loginEmailSenha: vi.fn(),
  registerEmailSenha: vi.fn(),
  garantirPerfilUsuario: vi.fn().mockResolvedValue(undefined),
  salvarPerfilUsuario: vi.fn().mockResolvedValue(undefined),
  resetarSenha: vi.fn(),
  logout: vi.fn()
};

describe('HomeComponent', () => {
  let comp: HomeComponent;
  let authMock: AuthMock;
  const usuarioAutenticado = {
    uid: 'uid1',
    displayName: 'Ana Silva',
    email: 'ana@example.com',
    providerData: [{ providerId: 'google.com' }]
  } as User;
  const usuarioEmailSenha = {
    uid: 'uid2',
    displayName: null,
    email: 'ana@example.com',
    providerData: [{ providerId: 'password' }]
  } as User;

  beforeEach(() => {
    vi.clearAllMocks();
    const localStorageMock: LocalStorageMock = {
      store: {} as Record<string, string>,
      getItem(key: string) {
        return localStorageMock.store[key] ?? null;
      },
      setItem(key: string, value: string) {
        localStorageMock.store[key] = value;
      },
      removeItem(key: string) {
        delete localStorageMock.store[key];
      },
      clear() {
        localStorageMock.store = {};
      }
    };
    vi.stubGlobal('localStorage', localStorageMock);
    ({ comp, authMock } = criarComponente());
  });

  describe('abrirModalCadastro', () => {
    it('define modalCadastroAberto como true e limpa erroCadastro', () => {
      comp.erroCadastro = 'erro anterior';
      comp.abrirModalCadastro();
      expect(comp.modalCadastroAberto).toBe(true);
      expect(comp.erroCadastro).toBeNull();
    });

    it('reseta o formCadastro ao abrir', () => {
      comp.formCadastro.setValue({ nome: 'Ana', email: 'x@x.com', senha: 'abc123' });
      comp.abrirModalCadastro();
      expect(comp.formCadastro.value).toEqual({ nome: null, email: null, senha: null });
    });
  });

  describe('fecharModalCadastro', () => {
    it('define modalCadastroAberto como false', () => {
      comp.modalCadastroAberto = true;
      comp.fecharModalCadastro();
      expect(comp.modalCadastroAberto).toBe(false);
    });
  });

  describe('loginGoogle', () => {
    it('delegates loginGoogle ao servico de autenticacao', async () => {
      authMock.loginGoogle.mockResolvedValue({ user: usuarioAutenticado });

      await comp.loginGoogle();

      expect(authMock.loginGoogle).toHaveBeenCalled();
    });

    it('define erroLogin quando o login Google falha com erro real', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      authMock.loginGoogle.mockRejectedValue(new Error('auth/network-request-failed'));

      await comp.loginGoogle();

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[Auth] Erro ao entrar com Google:',
        expect.any(Error)
      );
      expect(comp.erroLogin).toBe('Erro ao entrar com Google.');
      consoleErrorSpy.mockRestore();
    });

    it('nao exibe erro quando usuario cancela o popup Google voluntariamente', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      authMock.loginGoogle.mockRejectedValue({ code: 'auth/popup-closed-by-user' });

      await comp.loginGoogle();

      expect(comp.erroLogin).toBeNull();
      expect(comp.sincronizacaoInicialEmAndamento).toBe(false);
      expect(consoleErrorSpy).not.toHaveBeenCalled();
      consoleErrorSpy.mockRestore();
    });

    it('nao exibe erro quando popup Google e cancelado por nova requisicao', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      authMock.loginGoogle.mockRejectedValue({ code: 'auth/cancelled-popup-request' });

      await comp.loginGoogle();

      expect(comp.erroLogin).toBeNull();
      expect(comp.sincronizacaoInicialEmAndamento).toBe(false);
      expect(consoleErrorSpy).not.toHaveBeenCalled();
      consoleErrorSpy.mockRestore();
    });
  });

  describe('cadastrar', () => {
    it('nao chama o servico quando o formCadastro esta invalido', async () => {
      await comp.cadastrar();
      expect(authMock.registerEmailSenha).not.toHaveBeenCalled();
    });

    it('chama registerEmailSenha com email e senha validos e fecha o modal', async () => {
      const cred = { user: { uid: 'uid1' } };
      authMock.registerEmailSenha.mockResolvedValue(cred);
      comp.abrirModalCadastro();
      comp.formCadastro.setValue({ nome: 'Ana', email: 'novo@example.com', senha: 'senha123' });

      await comp.cadastrar();

      expect(authMock.registerEmailSenha).toHaveBeenCalledWith('novo@example.com', 'senha123');
      expect(authMock.garantirPerfilUsuario).toHaveBeenCalledWith('uid1', 'Ana', 'novo@example.com');
      expect(comp.modalCadastroAberto).toBe(false);
      expect(localStorage.getItem(CHAVE_PERFIL_PENDENTE)).toBeNull();
    });

    it('fecha o modal, registra o erro e guarda a pendencia quando salvarPerfilUsuario falha', async () => {
      const cred = { user: { uid: 'uid1' } };
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      authMock.registerEmailSenha.mockResolvedValue(cred);
      authMock.garantirPerfilUsuario.mockRejectedValueOnce(new Error('firestore/unavailable'));
      comp.abrirModalCadastro();
      comp.formCadastro.setValue({ nome: 'Ana', email: 'novo@example.com', senha: 'senha123' });

      await comp.cadastrar();

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[Auth] Erro ao salvar perfil, guardando pendência:',
        expect.any(Error)
      );
      expect(comp.modalCadastroAberto).toBe(false);
      expect(comp.erroCadastro).toBeNull();
      expect(localStorage.getItem(CHAVE_PERFIL_PENDENTE)).toBe(JSON.stringify({
        uid: 'uid1',
        nome: 'Ana',
        email: 'novo@example.com'
      }));
      consoleErrorSpy.mockRestore();
    });

    it('mostra mensagem especifica quando o email ja esta em uso', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      authMock.registerEmailSenha.mockRejectedValue({ code: 'auth/email-already-in-use' });
      comp.abrirModalCadastro();
      comp.formCadastro.setValue({ nome: 'Ana', email: 'existente@example.com', senha: 'senha123' });

      await comp.cadastrar();

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[Auth] Erro ao cadastrar usuário:',
        expect.objectContaining({ code: 'auth/email-already-in-use' })
      );
      expect(comp.erroCadastro).toBe('Este e-mail já está cadastrado. Tente entrar ou recuperar a senha.');
      expect(comp.modalCadastroAberto).toBe(true);
      expect(comp.enviandoCadastro).toBe(false);
      consoleErrorSpy.mockRestore();
    });

    it('mostra mensagem generica quando o cadastro falha sem codigo conhecido', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      authMock.registerEmailSenha.mockRejectedValue(new Error('auth/network-request-failed'));
      comp.abrirModalCadastro();
      comp.formCadastro.setValue({ nome: 'Ana', email: 'novo@example.com', senha: 'senha123' });

      await comp.cadastrar();

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[Auth] Erro ao cadastrar usuário:',
        expect.any(Error)
      );
      expect(comp.erroCadastro).toBe('Não foi possível criar a conta. Verifique os dados ou tente outro e-mail.');
      expect(comp.modalCadastroAberto).toBe(true);
      expect(comp.enviandoCadastro).toBe(false);
      consoleErrorSpy.mockRestore();
    });

    it('ignora a primeira emissao do user$ apos o cadastro para nao garantir o perfil duas vezes', async () => {
      const userSubject = new Subject<User | null>();
      const authCadastro = {
        ...authMockBase,
        user$: userSubject.asObservable(),
        registerEmailSenha: vi.fn().mockResolvedValue({ user: { uid: 'uid1' } }),
        garantirPerfilUsuario: vi.fn().mockResolvedValue(undefined)
      };
      const { comp: compCadastro } = criarComponente(authCadastro);

      compCadastro.abrirModalCadastro();
      compCadastro.formCadastro.setValue({ nome: 'Ana', email: 'novo@example.com', senha: 'senha123' });

      await compCadastro.cadastrar();
      userSubject.next({
        uid: 'uid1',
        displayName: null,
        email: 'novo@example.com',
        providerData: [{ providerId: 'password' }]
      } as User);
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(authCadastro.garantirPerfilUsuario).toHaveBeenCalledTimes(1);
      expect(authCadastro.garantirPerfilUsuario).toHaveBeenCalledWith('uid1', 'Ana', 'novo@example.com');
    });
  });

  describe('recuperacao de perfil pendente', () => {
    it('recria o perfil pendente ao iniciar com o mesmo usuario autenticado', async () => {
      localStorage.setItem(CHAVE_PERFIL_PENDENTE, JSON.stringify({
        uid: 'uid1',
        nome: 'Ana',
        email: 'ana@example.com'
      }));

      const authRecuperacao = {
        ...authMockBase,
        user$: of(usuarioAutenticado),
        garantirPerfilUsuario: vi.fn().mockResolvedValue(undefined)
      };

      criarComponente(authRecuperacao);
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(authRecuperacao.garantirPerfilUsuario).toHaveBeenCalledWith('uid1', 'Ana Silva', 'ana@example.com');
      expect(localStorage.getItem(CHAVE_PERFIL_PENDENTE)).toBeNull();
    });

    it('limpa a pendencia sem sobrescrever quando o perfil ja existe', async () => {
      localStorage.setItem(CHAVE_PERFIL_PENDENTE, JSON.stringify({
        uid: 'uid1',
        nome: 'Ana',
        email: 'ana@example.com'
      }));

      const authRecuperacao = {
        ...authMockBase,
        user$: of(usuarioAutenticado),
        garantirPerfilUsuario: vi.fn().mockResolvedValue(undefined),
        salvarPerfilUsuario: vi.fn()
      };

      criarComponente(authRecuperacao);
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(authRecuperacao.garantirPerfilUsuario).toHaveBeenCalledWith('uid1', 'Ana Silva', 'ana@example.com');
      expect(authRecuperacao.salvarPerfilUsuario).not.toHaveBeenCalled();
      expect(localStorage.getItem(CHAVE_PERFIL_PENDENTE)).toBeNull();
    });

    it('garante perfil automaticamente ao receber usuario autenticado sem pendencia local', async () => {
      const authRecuperacao = {
        ...authMockBase,
        user$: of(usuarioAutenticado),
        garantirPerfilUsuario: vi.fn().mockResolvedValue(undefined)
      };

      criarComponente(authRecuperacao);
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(authRecuperacao.garantirPerfilUsuario).toHaveBeenCalledWith('uid1', 'Ana Silva', 'ana@example.com');
    });

    it('tambem tenta completar perfil no login por email e senha quando necessario', async () => {
      const authRecuperacao = {
        ...authMockBase,
        user$: of(usuarioEmailSenha),
        garantirPerfilUsuario: vi.fn().mockResolvedValue(undefined)
      };

      criarComponente(authRecuperacao);
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(authRecuperacao.garantirPerfilUsuario).toHaveBeenCalledWith('uid2', 'ana', 'ana@example.com');
    });
  });

  describe('disclaimer legal', () => {
    let espolioMockLocal: ReturnType<typeof criarComponente>['espolioMock'];
    let routerMockLocal: ReturnType<typeof criarComponente>['routerMock'];
    let compLocal: HomeComponent;

    beforeEach(() => {
      ({ comp: compLocal, espolioMock: espolioMockLocal, routerMock: routerMockLocal } = criarComponente());
    });

    describe('abrirDisclaimer', () => {
      it('abre o modal e define a acao pendente', () => {
        compLocal.abrirDisclaimer({ tipo: 'novo' });
        expect(compLocal.disclaimerAberto).toBe(true);
        expect(compLocal.disclaimerAceito).toBe(false);
      });

      it('reseta o aceite ao abrir novamente', () => {
        compLocal.disclaimerAceito = true;
        compLocal.abrirDisclaimer({ tipo: 'novo' });
        expect(compLocal.disclaimerAceito).toBe(false);
      });
    });

    describe('fecharDisclaimer', () => {
      it('fecha o modal e limpa a acao pendente', () => {
        compLocal.abrirDisclaimer({ tipo: 'abrir', id: 'algum-id' });
        compLocal.fecharDisclaimer();
        expect(compLocal.disclaimerAberto).toBe(false);
      });
    });

    describe('confirmarDisclaimer', () => {
      it('nao faz nada quando o aceite nao foi marcado', () => {
        compLocal.abrirDisclaimer({ tipo: 'novo' });
        compLocal.disclaimerAceito = false;
        compLocal.confirmarDisclaimer();
        expect(compLocal.disclaimerAberto).toBe(true);
      });

      it('chama abrirModal quando a acao e novo', () => {
        const abrirModalSpy = vi.spyOn(compLocal, 'abrirModal').mockImplementation(() => {});
        compLocal.abrirDisclaimer({ tipo: 'novo' });
        compLocal.disclaimerAceito = true;
        compLocal.confirmarDisclaimer();
        expect(compLocal.disclaimerAberto).toBe(false);
        expect(abrirModalSpy).toHaveBeenCalled();
      });

      it('persiste o aceite, define o atual e navega quando a acao e abrir', () => {
        compLocal.abrirDisclaimer({ tipo: 'abrir', id: 'espolio-123' });
        compLocal.disclaimerAceito = true;
        compLocal.confirmarDisclaimer();
        expect(espolioMockLocal.registrarAceiteDisclaimer).toHaveBeenCalledWith('espolio-123');
        expect(espolioMockLocal.setAtual).toHaveBeenCalledWith('espolio-123');
        expect(routerMockLocal.navigate).toHaveBeenCalledWith(['/inventario']);
        expect(compLocal.disclaimerAberto).toBe(false);
      });

      it('persiste o aceite, define o atual e navega com query param quando a acao e editar', () => {
        compLocal.abrirDisclaimer({ tipo: 'editar', id: 'espolio-456' });
        compLocal.disclaimerAceito = true;
        compLocal.confirmarDisclaimer();
        expect(espolioMockLocal.registrarAceiteDisclaimer).toHaveBeenCalledWith('espolio-456');
        expect(espolioMockLocal.setAtual).toHaveBeenCalledWith('espolio-456');
        expect(routerMockLocal.navigate).toHaveBeenCalledWith(['/inventario'], { queryParams: { editar: 'dados' } });
        expect(compLocal.disclaimerAberto).toBe(false);
      });
    });

    describe('abrirEspolio', () => {
      it('abre o disclaimer quando o espolio nao tem aceite', () => {
        espolioMockLocal.listar.mockReturnValue([{ id: 'abc', disclaimerAceitoEm: undefined }]);
        const abrirDisclaimerSpy = vi.spyOn(compLocal, 'abrirDisclaimer');
        compLocal.abrirEspolio('abc');
        expect(abrirDisclaimerSpy).toHaveBeenCalledWith({ tipo: 'abrir', id: 'abc' });
        expect(routerMockLocal.navigate).not.toHaveBeenCalled();
      });

      it('navega diretamente quando o espolio ja tem aceite', () => {
        espolioMockLocal.listar.mockReturnValue([{ id: 'abc', disclaimerAceitoEm: '2026-04-18T00:00:00.000Z' }]);
        compLocal.abrirEspolio('abc');
        expect(espolioMockLocal.setAtual).toHaveBeenCalledWith('abc');
        expect(routerMockLocal.navigate).toHaveBeenCalledWith(['/inventario']);
      });
    });

    describe('editarEspolio', () => {
      it('para propagacao do evento', () => {
        const event = new MouseEvent('click');
        const stopPropagationSpy = vi.spyOn(event, 'stopPropagation');
        espolioMockLocal.listar.mockReturnValue([{ id: 'abc', disclaimerAceitoEm: '2026-04-18T00:00:00.000Z' }]);
        compLocal.editarEspolio('abc', event);
        expect(stopPropagationSpy).toHaveBeenCalled();
      });

      it('navega para inventario com query param de edicao quando disclaimer ja foi aceito', () => {
        espolioMockLocal.listar.mockReturnValue([{ id: 'abc', disclaimerAceitoEm: '2026-04-18T00:00:00.000Z' }]);
        compLocal.editarEspolio('abc', new MouseEvent('click'));
        expect(espolioMockLocal.setAtual).toHaveBeenCalledWith('abc');
        expect(routerMockLocal.navigate).toHaveBeenCalledWith(['/inventario'], { queryParams: { editar: 'dados' } });
      });

      it('abre o disclaimer com acao de editar quando espolio nao tem aceite', () => {
        espolioMockLocal.listar.mockReturnValue([{ id: 'abc', disclaimerAceitoEm: undefined }]);
        const abrirDisclaimerSpy = vi.spyOn(compLocal, 'abrirDisclaimer');
        compLocal.editarEspolio('abc', new MouseEvent('click'));
        expect(abrirDisclaimerSpy).toHaveBeenCalledWith({ tipo: 'editar', id: 'abc' });
        expect(routerMockLocal.navigate).not.toHaveBeenCalled();
      });
    });
  });

  describe('sincronizacaoInicial (Google)', () => {
    const usuarioGoogle = {
      uid: 'uid-google',
      displayName: 'Google User',
      email: 'google@example.com',
      providerData: [{ providerId: 'google.com' }]
    } as User;

    it('ativa sincronizacaoInicialEmAndamento imediatamente ao clicar em loginGoogle', () => {
      const authGoogle = {
        ...authMockBase,
        loginGoogle: vi.fn().mockReturnValue(new Promise<void>(() => {}))
      };
      const { comp: compGoogle } = criarComponente(authGoogle);

      compGoogle.loginGoogle();

      expect(compGoogle.sincronizacaoInicialEmAndamento).toBe(true);
    });

    it('mantem overlay ativo ate fim de sincronizar e desliga apos sucesso', async () => {
      let resolveSincronizar!: () => void;
      const syncPromise = new Promise<void>(res => { resolveSincronizar = res; });

      const userSubject = new Subject<User | null>();
      const authGoogle = {
        ...authMockBase,
        user$: userSubject.asObservable(),
        loginGoogle: vi.fn().mockResolvedValue({}),
        garantirPerfilUsuario: vi.fn().mockResolvedValue(undefined)
      };
      const { comp: compGoogle, espolioMock: espolioGoogle } = criarComponente(authGoogle);
      espolioGoogle.sincronizar.mockReturnValue(syncPromise);

      await compGoogle.loginGoogle();

      userSubject.next(usuarioGoogle);
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(compGoogle.sincronizacaoInicialEmAndamento).toBe(true);

      resolveSincronizar();
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(compGoogle.sincronizacaoInicialEmAndamento).toBe(false);
    });

    it('remove loading, exibe erro e chama logout em falha de sincronizacao inicial', async () => {
      const userSubject = new Subject<User | null>();
      const authGoogle = {
        ...authMockBase,
        user$: userSubject.asObservable(),
        loginGoogle: vi.fn().mockResolvedValue({}),
        garantirPerfilUsuario: vi.fn().mockResolvedValue(undefined),
        logout: vi.fn().mockResolvedValue(undefined)
      };
      const { comp: compGoogle, espolioMock: espolioGoogle } = criarComponente(authGoogle);
      espolioGoogle.sincronizar.mockRejectedValue(new Error('Firestore indisponível'));

      await compGoogle.loginGoogle();

      userSubject.next(usuarioGoogle);
      await new Promise(resolve => setTimeout(resolve, 0));

      userSubject.next(null);
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(compGoogle.sincronizacaoInicialEmAndamento).toBe(false);
      expect(compGoogle.erroLogin).toBe('Erro ao sincronizar dados. Tente novamente.');
      expect(espolioGoogle.limparCache).not.toHaveBeenCalled();
      expect(authGoogle.logout).toHaveBeenCalled();
    });

    it('overlay garante bloqueio de interacao impedindo fechamento de modais via ESC', async () => {
      const userSubject = new Subject<User | null>();
      const authGoogle = {
        ...authMockBase,
        user$: userSubject.asObservable(),
        loginGoogle: vi.fn().mockResolvedValue({}),
        garantirPerfilUsuario: vi.fn().mockResolvedValue(undefined)
      };
      const { comp: compGoogle, espolioMock: espolioGoogle } = criarComponente(authGoogle);
      espolioGoogle.sincronizar.mockReturnValue(new Promise<void>(() => {}));

      await compGoogle.loginGoogle();
      userSubject.next(usuarioGoogle);
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(compGoogle.sincronizacaoInicialEmAndamento).toBe(true);

      compGoogle.disclaimerAberto = true;
      compGoogle.onEsc();
      expect(compGoogle.disclaimerAberto).toBe(true);
    });
  });

  describe('sincronizacao inicial por e-mail e sessao restaurada', () => {
    function deferred() {
      let resolve!: () => void;
      let reject!: (erro: Error) => void;
      const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
      return { promise, resolve, reject };
    }
    const tick = () => new Promise(resolve => setTimeout(resolve, 0));

    it('bloqueia antes da sincronizacao, mantem bloqueio pendente, publica a lista so no fim e libera no sucesso', async () => {
      const user$ = new Subject<User | null>();
      const sync = deferred();
      const lista = [criarEspolio({ id: 'a' })];
      const { comp: compEmail, espolioMock } = criarComponente({ user$ });
      espolioMock.sincronizar.mockReturnValue(sync.promise);
      espolioMock.listar.mockReturnValue(lista);

      user$.next(usuarioEmailSenha);
      expect(compEmail.sincronizacaoInicialEmAndamento).toBe(true);

      await tick();
      expect(espolioMock.sincronizar).toHaveBeenCalledWith('uid2');
      expect(compEmail.sincronizacaoInicialEmAndamento).toBe(true);
      expect(compEmail.espolios).toEqual([]);

      sync.resolve();
      await tick();
      expect(compEmail.espolios.map(e => e.id)).toEqual(['a']);
      expect(compEmail.sincronizacaoInicialEmAndamento).toBe(false);
    });

    it('sessao restaurada ao abrir a aplicacao tambem fica bloqueada durante a sincronizacao', async () => {
      const sync = deferred();
      const { comp: compRestaurada } = criarComponente(
        { user$: of(usuarioAutenticado) },
        { sincronizar: vi.fn().mockReturnValue(sync.promise) }
      );
      // A emissao sincrona de of() ja ocorreu em ngOnInit: o bloqueio precisa estar ativo imediatamente.
      expect(compRestaurada.sincronizacaoInicialEmAndamento).toBe(true);
      sync.resolve();
      await tick();
      expect(compRestaurada.sincronizacaoInicialEmAndamento).toBe(false);
    });

    it('em falha libera o bloqueio, exibe mensagem clara e nao abre modal nem disclaimer', async () => {
      const user$ = new Subject<User | null>();
      const erroSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { comp: compEmail, espolioMock, routerMock } = criarComponente({ user$ });
      espolioMock.sincronizar.mockRejectedValue(new Error('Firestore indisponivel'));

      user$.next(usuarioEmailSenha);
      await tick();

      expect(compEmail.sincronizacaoInicialEmAndamento).toBe(false);
      expect(compEmail.erroSessao).toBe('Erro ao sincronizar dados. Tente novamente.');
      expect(compEmail.modalAberto).toBe(false);
      expect(compEmail.disclaimerAberto).toBe(false);
      expect(routerMock.navigate).not.toHaveBeenCalled();
      erroSpy.mockRestore();
    });

    it('nova emissao de user$ inicia novo bloqueio durante a nova sincronizacao', async () => {
      const user$ = new Subject<User | null>();
      const primeira = deferred();
      const segunda = deferred();
      const { comp: compEmail, espolioMock } = criarComponente({ user$ });
      espolioMock.sincronizar.mockReturnValueOnce(primeira.promise).mockReturnValueOnce(segunda.promise);

      user$.next(usuarioEmailSenha);
      primeira.resolve();
      await tick();
      expect(compEmail.sincronizacaoInicialEmAndamento).toBe(false);

      user$.next(usuarioEmailSenha);
      expect(compEmail.sincronizacaoInicialEmAndamento).toBe(true);
      segunda.resolve();
      await tick();
      expect(compEmail.sincronizacaoInicialEmAndamento).toBe(false);
    });
  });

  describe('logout aguarda a persistencia pendente', () => {
    function deferred() {
      let resolve!: () => void;
      let reject!: (erro: Error) => void;
      const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
      return { promise, resolve, reject };
    }
    const tick = () => new Promise(resolve => setTimeout(resolve, 0));

    it('so limpa o cache e encerra a sessao depois da espera, nessa ordem', async () => {
      const eventos: string[] = [];
      const espera = deferred();
      const { comp: compLogout, espolioMock, authMock: auth } = criarComponente({
        logout: vi.fn(async () => { eventos.push('signOut'); })
      });
      espolioMock.aguardarPersistenciaPendente.mockImplementation(() => { eventos.push('espera'); return espera.promise; });
      espolioMock.limparCache.mockImplementation(() => { eventos.push('limparCache'); });
      compLogout.espolios = [criarEspolio({ id: 'a' })];

      const execucao = compLogout.logout();
      await tick();

      expect(eventos).toEqual(['espera']);
      expect(espolioMock.limparCache).not.toHaveBeenCalled();
      expect(auth.logout).not.toHaveBeenCalled();
      expect(compLogout.encerrandoSessao).toBe(true);

      espera.resolve();
      await execucao;

      expect(eventos).toEqual(['espera', 'limparCache', 'signOut']);
      expect(auth.logout).toHaveBeenCalledTimes(1);
      expect(compLogout.espolios).toEqual([]);
      expect(compLogout.encerrandoSessao).toBe(false);
    });

    it('em falha da espera nao encerra a sessao, libera a UI e mostra mensagem segura', async () => {
      const erroSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { comp: compLogout, espolioMock, authMock: auth } = criarComponente();
      espolioMock.aguardarPersistenciaPendente.mockRejectedValue(new Error('detalhe interno com dados'));

      await compLogout.logout();

      expect(auth.logout).not.toHaveBeenCalled();
      expect(espolioMock.limparCache).not.toHaveBeenCalled();
      expect(compLogout.encerrandoSessao).toBe(false);
      expect(compLogout.erroSessao).toBe('Não foi possível encerrar a sessão. Tente novamente.');
      for (const chamada of erroSpy.mock.calls) {
        expect(JSON.stringify(chamada)).not.toContain('detalhe interno com dados');
      }
      erroSpy.mockRestore();
    });

    it('em falha do signOut libera a UI e permite nova tentativa', async () => {
      const erroSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const logout = vi.fn().mockRejectedValueOnce(new Error('falha')).mockResolvedValueOnce(undefined);
      const { comp: compLogout } = criarComponente({ logout });

      await compLogout.logout();
      expect(compLogout.encerrandoSessao).toBe(false);
      expect(compLogout.erroSessao).not.toBeNull();

      await compLogout.logout();
      expect(logout).toHaveBeenCalledTimes(2);
      expect(compLogout.erroSessao).toBeNull();
      erroSpy.mockRestore();
    });
  });

  describe('loginEmail', () => {
    it('nao chama o servico quando o formLogin esta invalido', async () => {
      await comp.loginEmail();
      expect(authMock.loginEmailSenha).not.toHaveBeenCalled();
    });

    it('chama loginEmailSenha com email e senha do form', async () => {
      authMock.loginEmailSenha.mockResolvedValue({});
      comp.formLogin.setValue({ email: 'ana@example.com', senha: 'senha123' });

      await comp.loginEmail();

      expect(authMock.loginEmailSenha).toHaveBeenCalledWith('ana@example.com', 'senha123');
    });

    it('define erroLogin e reseta enviandoLogin quando as credenciais sao invalidas', async () => {
      authMock.loginEmailSenha.mockRejectedValue(new Error('auth/wrong-password'));
      comp.formLogin.setValue({ email: 'ana@example.com', senha: 'senha123' });

      await comp.loginEmail();

      expect(comp.erroLogin).toBe('E-mail ou senha incorretos.');
      expect(comp.enviandoLogin).toBe(false);
    });
  });

  describe('deletar', () => {
    let espolioMockLocal: ReturnType<typeof criarComponente>['espolioMock'];
    let compLocal: HomeComponent;

    beforeEach(() => {
      ({ comp: compLocal, espolioMock: espolioMockLocal } = criarComponente());
      compLocal.espolios = [criarEspolio({ id: 'esp-1', disclaimerAceitoEm: '2026-01-01' })];
      vi.stubGlobal('confirm', vi.fn().mockReturnValue(true));
    });

    it('chama stopPropagation no evento para nao abrir o inventario', () => {
      const event = new MouseEvent('click');
      const stopPropagationSpy = vi.spyOn(event, 'stopPropagation');
      compLocal.deletar('esp-1', event);
      expect(stopPropagationSpy).toHaveBeenCalled();
    });

    it('chamar espolioService.remover com o id correto', () => {
      compLocal.deletar('esp-1', new MouseEvent('click'));
      expect(espolioMockLocal.remover).toHaveBeenCalledWith('esp-1');
    });

    it('nao remove quando confirm e cancelado', () => {
      vi.stubGlobal('confirm', vi.fn().mockReturnValue(false));
      compLocal.deletar('esp-1', new MouseEvent('click'));
      expect(espolioMockLocal.remover).not.toHaveBeenCalled();
    });
  });

  describe('onSubmit', () => {
    let espolioMockLocal: ReturnType<typeof criarComponente>['espolioMock'];
    let routerMockLocal: ReturnType<typeof criarComponente>['routerMock'];
    let compLocal: HomeComponent;

    beforeEach(() => {
      ({ comp: compLocal, espolioMock: espolioMockLocal, routerMock: routerMockLocal } = criarComponente());
    });

    it('nao chama espolioService.criar quando o form esta invalido (campos obrigatorios em branco)', () => {
      compLocal.onSubmit();
      expect(espolioMockLocal.criar).not.toHaveBeenCalled();
    });

    it('cria inventario sem limite de quantidade, mesmo com outros inventarios existentes', () => {
      compLocal.espolios = [criarEspolio({ id: 'a' }), criarEspolio({ id: 'b' }), criarEspolio({ id: 'c' })];
      compLocal.form.setValue({
        nomeCalculo: 'Inventario 4',
        nomeFalecido: 'Falecido',
        dataFalecimento: '2024-01-01',
        temConjuge: 'nao',
        regimeBens: '',
        estadoItcmd: ''
      });
      compLocal.onSubmit();
      expect(espolioMockLocal.criar).toHaveBeenCalledTimes(1);
    });

    it('delega a criacao ao state service com os dados validados e navega para o inventario', () => {
      compLocal.form.setValue({
        nomeCalculo: 'Inventario',
        nomeFalecido: 'Falecido',
        dataFalecimento: '2024-01-01',
        temConjuge: 'sim',
        regimeBens: 'comunhao_parcial',
        estadoItcmd: 'SP'
      });
      compLocal.onSubmit();
      expect(espolioMockLocal.criar).toHaveBeenCalledWith(expect.objectContaining({
        nomeCalculo: 'Inventario',
        nomeFalecido: 'Falecido',
        dataFalecimento: '2024-01-01',
        temConjuge: true,
        regimeBens: 'comunhao_parcial',
        estadoItcmd: 'SP'
      }));
      expect(routerMockLocal.navigate).toHaveBeenCalledWith(['/inventario']);
    });

    it('grava regimeBens nulo e estadoItcmd nulo quando nao informados', () => {
      compLocal.form.setValue({
        nomeCalculo: 'Inventario',
        nomeFalecido: 'Falecido',
        dataFalecimento: '2024-01-01',
        temConjuge: 'nao',
        regimeBens: '',
        estadoItcmd: ''
      });
      compLocal.onSubmit();
      expect(espolioMockLocal.criar).toHaveBeenCalledWith(expect.objectContaining({
        temConjuge: false,
        regimeBens: null,
        estadoItcmd: null
      }));
    });

    it('nao chama espolioService.criar quando nomeCalculo excede 500 caracteres', () => {
      compLocal.form.setValue({
        nomeCalculo: 'a'.repeat(501),
        nomeFalecido: 'Falecido Teste',
        dataFalecimento: '2024-01-01',
        temConjuge: 'nao',
        regimeBens: '',
        estadoItcmd: ''
      });
      compLocal.onSubmit();
      expect(espolioMockLocal.criar).not.toHaveBeenCalled();
    });

    it('nao chama espolioService.criar quando nomeFalecido excede 500 caracteres', () => {
      compLocal.form.setValue({
        nomeCalculo: 'Inventario Valido',
        nomeFalecido: 'b'.repeat(501),
        dataFalecimento: '2024-01-01',
        temConjuge: 'nao',
        regimeBens: '',
        estadoItcmd: ''
      });
      compLocal.onSubmit();
      expect(espolioMockLocal.criar).not.toHaveBeenCalled();
    });
  });

  describe('resetarSenha', () => {
    it('nao chama o servico quando o campo email esta vazio', async () => {
      comp.formLogin.patchValue({ email: '' });
      await comp.resetarSenha();
      expect(authMock.resetarSenha).not.toHaveBeenCalled();
    });

    it('define msgResetSenha em caso de sucesso', async () => {
      authMock.resetarSenha.mockResolvedValue(undefined);
      comp.formLogin.patchValue({ email: 'ana@example.com' });

      await comp.resetarSenha();

      expect(authMock.resetarSenha).toHaveBeenCalledWith('ana@example.com');
      expect(comp.msgResetSenha).toBeTruthy();
      expect(comp.erroLogin).toBeNull();
      expect(comp.enviandoReset).toBe(false);
    });

    it('define erroLogin e reseta enviandoReset quando o servico lanca erro', async () => {
      authMock.resetarSenha.mockRejectedValue(new Error('auth/too-many-requests'));
      comp.formLogin.patchValue({ email: 'ana@example.com' });

      await comp.resetarSenha();

      expect(comp.erroLogin).toBeTruthy();
      expect(comp.msgResetSenha).toBeNull();
      expect(comp.enviandoReset).toBe(false);
    });
  });

  describe('ordenacao de espolios', () => {
    let espolioMockLocal: ReturnType<typeof criarComponente>['espolioMock'];
    let compLocal: HomeComponent;

    beforeEach(() => {
      ({ comp: compLocal, espolioMock: espolioMockLocal } = criarComponente());
      vi.stubGlobal('confirm', vi.fn().mockReturnValue(true));
    });

    function triggerOrdenacao(lista: ReturnType<typeof criarEspolio>[]): void {
      espolioMockLocal.listar.mockReturnValue(lista);
      compLocal.deletar('id-inexistente', new MouseEvent('click'));
    }

    it('ordena por modifiedAt mais recente primeiro', () => {
      const a = criarEspolio({ id: 'a', modifiedAt: '2026-01-01T00:00:00.000Z' });
      const b = criarEspolio({ id: 'b', modifiedAt: '2026-03-01T00:00:00.000Z' });
      const c = criarEspolio({ id: 'c', modifiedAt: '2026-02-01T00:00:00.000Z' });
      triggerOrdenacao([a, b, c]);
      expect(compLocal.espolios.map(e => e.id)).toEqual(['b', 'c', 'a']);
    });

    it('usa createdAt como desempate quando modifiedAt e identico', () => {
      const ts = '2026-03-01T00:00:00.000Z';
      const a = criarEspolio({ id: 'a', modifiedAt: ts, createdAt: '2026-01-01T00:00:00.000Z' });
      const b = criarEspolio({ id: 'b', modifiedAt: ts, createdAt: '2026-02-01T00:00:00.000Z' });
      triggerOrdenacao([a, b]);
      expect(compLocal.espolios.map(e => e.id)).toEqual(['b', 'a']);
    });

    it('espolios sem modifiedAt ficam apos os que possuem modifiedAt', () => {
      const a = criarEspolio({ id: 'a', modifiedAt: '2026-01-01T00:00:00.000Z' });
      const b = criarEspolio({ id: 'b', modifiedAt: undefined });
      const c = criarEspolio({ id: 'c', modifiedAt: '2026-03-01T00:00:00.000Z' });
      triggerOrdenacao([a, b, c]);
      expect(compLocal.espolios.map(e => e.id)).toEqual(['c', 'a', 'b']);
    });

    it('nao introduce criterio arbitrario quando ambos nao tem createdAt no empate de modifiedAt', () => {
      const ts = '2026-03-01T00:00:00.000Z';
      const a = criarEspolio({ id: 'a', modifiedAt: ts, createdAt: undefined });
      const b = criarEspolio({ id: 'b', modifiedAt: ts, createdAt: undefined });
      triggerOrdenacao([a, b]);
      expect(compLocal.espolios.map(e => e.id)).toContain('a');
      expect(compLocal.espolios.map(e => e.id)).toContain('b');
    });
  });

  describe('escopo do inventario sem recursos comerciais', () => {
    it('sem usuario autenticado expoe formularios de login e cadastro e nao fica carregando', () => {
      expect(comp.usuario).toBeNull();
      expect(comp.carregando).toBe(false);
      expect(comp.formLogin.get('email')).not.toBeNull();
      expect(comp.formLogin.get('senha')).not.toBeNull();
      expect(comp.formCadastro.get('nome')).not.toBeNull();
      expect(typeof comp.loginGoogle).toBe('function');
      expect(typeof comp.loginEmail).toBe('function');
      expect(typeof comp.cadastrar).toBe('function');
      expect(typeof comp.resetarSenha).toBe('function');
    });

    it('com usuario autenticado sincroniza pelo uid e lista os inventarios do state service', async () => {
      const lista = [criarEspolio({ id: 'a', modifiedAt: '2026-01-01T00:00:00.000Z' }), criarEspolio({ id: 'b', modifiedAt: '2026-02-01T00:00:00.000Z' })];
      const user$ = new Subject<User | null>();
      const { comp: compAuth, espolioMock } = criarComponente({ user$ });
      espolioMock.listar.mockReturnValue(lista);
      user$.next(usuarioAutenticado);
      await vi.waitFor(() => expect(espolioMock.sincronizar).toHaveBeenCalledWith('uid1'));
      expect(compAuth.usuario).toBe(usuarioAutenticado);
      expect(compAuth.espolios.map(e => e.id)).toEqual(['b', 'a']);
    });

    it('logout limpa lista, cache local e encerra a sessao', async () => {
      const { comp: compLocal, espolioMock, authMock: auth } = criarComponente();
      compLocal.espolios = [criarEspolio({ id: 'a' })];
      await compLocal.logout();
      expect(compLocal.espolios).toEqual([]);
      expect(espolioMock.limparCache).toHaveBeenCalled();
      expect(auth.logout).toHaveBeenCalled();
    });

    it('mantem o plano apenas como indicador e nao possui recursos beta, importacao ou exportacao', () => {

      expect(comp.plano).toBe('free');
      for (const nome of ['proBetaModalAberto', 'abrirProBetaModal', 'onProBetaConcluido', 'clicarImportar', 'importar', 'exportar', 'fileImportInput']) {
        expect(Reflect.has(comp, nome)).toBe(false);
      }
    });
  });
});
