import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { Firestore } from '@angular/fire/firestore';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ITCMD_PARAMETROS_VERSIONADOS } from '../domain/itcmd/itcmd-parametros.data';
import type { ItcmdParametroFirestore } from '../domain/itcmd/itcmd-parametros.port';
import { AuthService } from '../infrastructure/auth.service';
import { FirebaseFirestoreAdapter } from '../infrastructure/firebase-firestore.adapter';
import { ItcmdParametrosRepository } from '../infrastructure/itcmd-parametros.repository';
import { AdminItcmdService } from './admin-itcmd.service';

function criarServico(snapshot: { empty: boolean; forEach(callback: (item: { id: string; data(): ItcmdParametroFirestore }) => void): void }) {
  const documentos = Object.values(ITCMD_PARAMETROS_VERSIONADOS).map(item => structuredClone(item));
  const adapter = {
    collection: vi.fn().mockReturnValue({}), getDocs: vi.fn().mockResolvedValue(snapshot),
    doc: vi.fn((_db, _colecao, uf) => ({ uf })), executarBatchSet: vi.fn().mockResolvedValue(undefined),
  };
  const repository = { listarDocumentos: vi.fn().mockReturnValue(documentos), sincronizarCache: vi.fn() };
  const injector = Injector.create({ providers: [
    { provide: Firestore, useValue: {} },
    { provide: FirebaseFirestoreAdapter, useValue: adapter },
    { provide: ItcmdParametrosRepository, useValue: repository },
    { provide: AuthService, useValue: { user$: of({ uid: 'admin-1' }) } },
  ] });
  return { service: runInInjectionContext(injector, () => new AdminItcmdService()), adapter, repository, documentos };
}

describe('AdminItcmdService', () => {
  it('usa os 27 valores locais quando a coleção ainda está vazia', async () => {
    const { service } = criarServico({ empty: true, forEach: () => undefined });
    await expect(service.carregar()).resolves.toHaveLength(27);
  });

  it('no primeiro salvamento cria os 27 documentos e sincroniza o simulador', async () => {
    const { service, adapter, repository, documentos } = criarServico({ empty: true, forEach: () => undefined });
    await service.carregar();
    await service.salvar(documentos, documentos);
    expect(adapter.executarBatchSet).toHaveBeenCalledOnce();
    expect(adapter.executarBatchSet.mock.calls[0][1]).toHaveLength(27);
    expect(repository.sincronizarCache).toHaveBeenCalledOnce();
  });
});
