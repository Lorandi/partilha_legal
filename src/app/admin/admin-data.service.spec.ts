import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { Firestore } from '@angular/fire/firestore';
import { describe, expect, it, vi } from 'vitest';
import { FirebaseFirestoreAdapter } from '../infrastructure/firebase-firestore.adapter';
import { AdminDataService } from './admin-data.service';

describe('AdminDataService', () => {
  it('lista usuários e trata plano ausente como Free', async () => {
    const adapter = {
      collection: vi.fn().mockReturnValue({}),
      getDocs: vi.fn().mockResolvedValue({ docs: [
        { id: 'u1', data: () => ({ nome: 'Ana', email: 'ana@teste.com', plano: 'pro' }) },
        { id: 'u2', data: () => ({ nome: 'Bia', email: 'bia@teste.com' }) },
      ] }),
      doc: vi.fn(), getDoc: vi.fn(), setDoc: vi.fn(),
    };
    const injector = Injector.create({ providers: [
      { provide: Firestore, useValue: {} },
      { provide: FirebaseFirestoreAdapter, useValue: adapter },
    ] });
    const service = runInInjectionContext(injector, () => new AdminDataService());
    await expect(service.getUsers()).resolves.toMatchObject([{ uid: 'u1', plano: 'pro' }, { uid: 'u2', plano: 'free' }]);
  });

  it('altera somente o plano com merge', async () => {
    const ref = {};
    const adapter = { collection: vi.fn(), getDocs: vi.fn(), getDoc: vi.fn(), doc: vi.fn().mockReturnValue(ref), setDoc: vi.fn().mockResolvedValue(undefined) };
    const injector = Injector.create({ providers: [
      { provide: Firestore, useValue: {} },
      { provide: FirebaseFirestoreAdapter, useValue: adapter },
    ] });
    const service = runInInjectionContext(injector, () => new AdminDataService());
    await service.updateUserPlan('u1', 'pro');
    expect(adapter.setDoc).toHaveBeenCalledWith(ref, { plano: 'pro' }, { merge: true });
  });
});
