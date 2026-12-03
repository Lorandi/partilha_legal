import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { Firestore } from '@angular/fire/firestore';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import { FirebaseAuthAdapter } from './firebase-auth.adapter';
import { FirebaseFirestoreAdapter } from './firebase-firestore.adapter';

const CAMPOS_PROIBIDOS = ['betaProAcceptedAt', 'betaProUnlockedAt', 'betaProUnlockExpiresAt'];

function expectSemCamposComerciais(dados: Record<string, unknown>): void {
  for (const campo of CAMPOS_PROIBIDOS) {
    expect(Object.keys(dados)).not.toContain(campo);
  }
}

describe('AuthService', () => {
  let service: AuthService;
  let auth: { currentUser: { uid: string; email: string; metadata: { lastSignInTime?: string } } };
  let firestore: Record<string, never>;
  let provider: { setCustomParameters: ReturnType<typeof vi.fn> };

  let authAdapter: {
    user$: ReturnType<typeof vi.fn>;
    createGoogleProvider: ReturnType<typeof vi.fn>;
    signInWithPopup: ReturnType<typeof vi.fn>;
    signInWithEmailAndPassword: ReturnType<typeof vi.fn>;
    createUserWithEmailAndPassword: ReturnType<typeof vi.fn>;
    sendPasswordResetEmail: ReturnType<typeof vi.fn>;
    signOut: ReturnType<typeof vi.fn>;
  };

  let firestoreAdapter: {
    doc: ReturnType<typeof vi.fn>;
    getDoc: ReturnType<typeof vi.fn>;
    setDoc: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    provider = { setCustomParameters: vi.fn() };
    auth = { currentUser: { uid: 'user-1', email: 'ana@example.com', metadata: {} } };
    firestore = {};

    authAdapter = {
      user$: vi.fn().mockReturnValue(of(null)),
      createGoogleProvider: vi.fn().mockReturnValue(provider),
      signInWithPopup: vi.fn().mockResolvedValue({ user: auth.currentUser }),
      signInWithEmailAndPassword: vi.fn().mockResolvedValue({ user: auth.currentUser }),
      createUserWithEmailAndPassword: vi.fn().mockResolvedValue({ user: auth.currentUser }),
      sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
      signOut: vi.fn().mockResolvedValue(undefined),
    };

    firestoreAdapter = {
      doc: vi.fn(),
      getDoc: vi.fn(),
      setDoc: vi.fn(),
    };

    const injector = Injector.create({
      providers: [
        { provide: Auth, useValue: auth },
        { provide: Firestore, useValue: firestore },
        { provide: FirebaseAuthAdapter, useValue: authAdapter },
        { provide: FirebaseFirestoreAdapter, useValue: firestoreAdapter },
      ]
    });

    service = runInInjectionContext(injector, () => new AuthService());
  });

  it('configura o provider Google para sempre abrir selecao de conta', async () => {
    await service.loginGoogle();

    expect(authAdapter.createGoogleProvider).toHaveBeenCalledTimes(1);
    expect(provider.setCustomParameters).toHaveBeenCalledWith({ prompt: 'select_account' });
    expect(authAdapter.signInWithPopup).toHaveBeenCalledWith(auth, provider);
  });

  it('expõe uid e email do usuário autenticado', () => {
    expect(service.uid).toBe('user-1');
    expect(service.email).toBe('ana@example.com');
  });

  it('loginEmailSenha delega para signInWithEmailAndPassword', async () => {
    await service.loginEmailSenha('ana@example.com', 'senha123');

    expect(authAdapter.signInWithEmailAndPassword).toHaveBeenCalledWith(auth, 'ana@example.com', 'senha123');
  });

  it('loginEmailSenha propaga erro quando credenciais são inválidas', async () => {
    authAdapter.signInWithEmailAndPassword.mockRejectedValue(new Error('auth/wrong-password'));

    await expect(service.loginEmailSenha('ana@example.com', 'errada')).rejects.toThrow('auth/wrong-password');
  });

  it('registerEmailSenha delega para createUserWithEmailAndPassword', async () => {
    await service.registerEmailSenha('novo@example.com', 'senha123');

    expect(authAdapter.createUserWithEmailAndPassword).toHaveBeenCalledWith(auth, 'novo@example.com', 'senha123');
  });

  it('registerEmailSenha propaga erro quando email já está em uso', async () => {
    authAdapter.createUserWithEmailAndPassword.mockRejectedValue(new Error('auth/email-already-in-use'));

    await expect(service.registerEmailSenha('existente@example.com', 'senha123')).rejects.toThrow('auth/email-already-in-use');
  });

  it('resetarSenha delega para sendPasswordResetEmail', async () => {
    await service.resetarSenha('ana@example.com');

    expect(authAdapter.sendPasswordResetEmail).toHaveBeenCalledWith(auth, 'ana@example.com');
  });

  it('resetarSenha propaga erro do Firebase', async () => {
    authAdapter.sendPasswordResetEmail.mockRejectedValue(new Error('auth/too-many-requests'));

    await expect(service.resetarSenha('ana@example.com')).rejects.toThrow('auth/too-many-requests');
  });

  it('delegates logout to Firebase Auth', async () => {
    await service.logout();

    expect(authAdapter.signOut).toHaveBeenCalledWith(auth);
  });

  it('salvarPerfilUsuario cria o perfil Free com uid, nome, email e lastLoginAt usando merge', async () => {
    const ref = {};
    firestoreAdapter.doc.mockReturnValue(ref);
    firestoreAdapter.setDoc.mockResolvedValue(undefined);

    await service.salvarPerfilUsuario('uid1', 'Ana', 'ana@example.com');

    expect(firestoreAdapter.doc).toHaveBeenCalledWith(firestore, 'users', 'uid1');
    expect(firestoreAdapter.setDoc).toHaveBeenCalledTimes(1);
    const [refUsado, dados, opcoes] = firestoreAdapter.setDoc.mock.calls[0] as [unknown, Record<string, unknown>, unknown];
    expect(refUsado).toBe(ref);
    expect(opcoes).toEqual({ merge: true });
    expect(Object.keys(dados).sort()).toEqual(['email', 'lastLoginAt', 'nome', 'plano', 'uid']);
    expect(dados['plano']).toBe('free');
    expect(dados['uid']).toBe('uid1');
    expect(dados['nome']).toBe('Ana');
    expect(dados['email']).toBe('ana@example.com');
    const lastLoginAt = dados['lastLoginAt'];
    expect(typeof lastLoginAt).toBe('string');
    expect(new Date(String(lastLoginAt)).toISOString()).toBe(lastLoginAt);
    expectSemCamposComerciais(dados);
  });

  it('perfilUsuarioExiste retorna true quando o documento do usuario existe', async () => {
    const ref = {};
    firestoreAdapter.doc.mockReturnValue(ref);
    firestoreAdapter.getDoc.mockResolvedValue({ exists: () => true });

    await expect(service.perfilUsuarioExiste('uid1')).resolves.toBe(true);

    expect(firestoreAdapter.doc).toHaveBeenCalledWith(firestore, 'users', 'uid1');
    expect(firestoreAdapter.getDoc).toHaveBeenCalledWith(ref);
  });

  it('perfilUsuarioExiste retorna false quando o documento do usuario nao existe', async () => {
    const ref = {};
    firestoreAdapter.doc.mockReturnValue(ref);
    firestoreAdapter.getDoc.mockResolvedValue({ exists: () => false });

    await expect(service.perfilUsuarioExiste('uid1')).resolves.toBe(false);
  });

  it('garantirPerfilUsuario grava somente o perfil minimo quando o documento ainda nao existe', async () => {
    const ref = {};
    firestoreAdapter.doc.mockReturnValue(ref);
    firestoreAdapter.getDoc.mockResolvedValue({ exists: () => false });
    firestoreAdapter.setDoc.mockResolvedValue(undefined);

    await service.garantirPerfilUsuario('uid1', 'Ana', 'ana@example.com');

    const [, dados] = firestoreAdapter.setDoc.mock.calls[0] as [unknown, Record<string, unknown>];
    expect(dados['uid']).toBe('uid1');
    expect(dados['nome']).toBe('Ana');
    expect(dados['email']).toBe('ana@example.com');
    expect(dados['lastLoginAt']).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect(Object.keys(dados).sort()).toEqual(['email', 'lastLoginAt', 'nome', 'plano', 'uid']);
    expect(dados['plano']).toBe('free');
    expectSemCamposComerciais(dados);
  });

  it('garantirPerfilUsuario completa uid, nome e email com lastLoginAt sem propagar campos desconhecidos', async () => {
    const ref = {};
    firestoreAdapter.doc.mockReturnValue(ref);
    firestoreAdapter.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ campoDesconhecido: 'x' })
    });
    firestoreAdapter.setDoc.mockResolvedValue(undefined);

    await service.garantirPerfilUsuario('uid1', 'Ana', 'ana@example.com');

    const [, dados] = firestoreAdapter.setDoc.mock.calls[0] as [unknown, Record<string, unknown>];
    expect(dados['uid']).toBe('uid1');
    expect(dados['nome']).toBe('Ana');
    expect(dados['email']).toBe('ana@example.com');
    expect(dados['lastLoginAt']).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect(Object.keys(dados).sort()).toEqual(['email', 'lastLoginAt', 'nome', 'plano', 'uid']);
    expect(dados['plano']).toBe('free');
    expect(dados['campoDesconhecido']).toBeUndefined();
    expectSemCamposComerciais(dados);
  });

  it('garantirPerfilUsuario grava apenas lastLoginAt quando o perfil ja esta completo', async () => {
    const ref = {};
    firestoreAdapter.doc.mockReturnValue(ref);
    firestoreAdapter.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ uid: 'uid1', nome: 'Ana', email: 'ana@example.com', plano: 'free', campoDesconhecido: 'x' })
    });
    firestoreAdapter.setDoc.mockResolvedValue(undefined);

    await service.garantirPerfilUsuario('uid1', 'Ana', 'ana@example.com');

    const [, dados] = firestoreAdapter.setDoc.mock.calls[0] as [unknown, Record<string, unknown>];
    expect(Object.keys(dados)).toEqual(['lastLoginAt']);
    expectSemCamposComerciais(dados);
    expect(dados['lastLoginAt']).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  });

});
