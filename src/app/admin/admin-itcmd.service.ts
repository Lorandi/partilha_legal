import { Injectable, inject } from '@angular/core';
import { Firestore } from '@angular/fire/firestore';
import { firstValueFrom } from 'rxjs';
import { validarDocumentoItcmd } from '../domain/itcmd/itcmd-parametros.port';
import type { ItcmdParametroFirestore } from '../domain/itcmd/itcmd-parametros.port';
import { AuthService } from '../infrastructure/auth.service';
import { FirebaseFirestoreAdapter } from '../infrastructure/firebase-firestore.adapter';
import { ItcmdParametrosRepository, UFS_OBRIGATORIAS } from '../infrastructure/itcmd-parametros.repository';

const COLLECTION = 'itcmd_parametros';
const UFS_SET = new Set<string>(UFS_OBRIGATORIAS);

@Injectable({ providedIn: 'root' })
export class AdminItcmdService {
  private firestore = inject(Firestore);
  private adapter = inject(FirebaseFirestoreAdapter);
  private repository = inject(ItcmdParametrosRepository);
  private auth = inject(AuthService);
  private snapshotRemotoVazio = false;

  async carregar(): Promise<ItcmdParametroFirestore[]> {
    const snapshot = await this.adapter.getDocs(this.adapter.collection(this.firestore, COLLECTION));
    if (snapshot.empty) {
      this.snapshotRemotoVazio = true;
      return this.repository.listarDocumentos().sort((a, b) => a.uf.localeCompare(b.uf));
    }
    const documentos: ItcmdParametroFirestore[] = [];
    snapshot.forEach(item => {
      const dados = item.data() as ItcmdParametroFirestore;
      if (item.id !== dados.uf) throw new Error(`Documento ${item.id} diverge da UF ${dados.uf}.`);
      documentos.push(dados);
    });
    this.validarSnapshot(documentos);
    this.snapshotRemotoVazio = false;
    return documentos.sort((a, b) => a.uf.localeCompare(b.uf));
  }

  async salvar(parametros: ItcmdParametroFirestore[], original: ItcmdParametroFirestore[]): Promise<void> {
    this.validarSnapshot(parametros);
    const alterados = this.calcularDiff(this.snapshotRemotoVazio ? [] : original, parametros);
    if (alterados.length === 0) return;

    const usuario = await firstValueFrom(this.auth.user$);
    const updatedAt = new Date().toISOString();
    const updatedBy = usuario?.uid ?? '';
    await this.adapter.executarBatchSet(this.firestore, alterados.map(parametro => ({
      ref: this.adapter.doc(this.firestore, COLLECTION, parametro.uf),
      data: { ...parametro, updatedAt, updatedBy } as Record<string, unknown>,
    })));

    const atualizados = new Map(parametros.map(parametro => [
      parametro.uf,
      { ...parametro, updatedAt, updatedBy } as ItcmdParametroFirestore,
    ]));
    this.repository.sincronizarCache(atualizados);
    this.snapshotRemotoVazio = false;
  }

  private validarSnapshot(parametros: ItcmdParametroFirestore[]): void {
    if (parametros.length !== UFS_OBRIGATORIAS.length) throw new Error('A configuração deve conter as 27 UFs.');
    const ufs = new Set(parametros.map(parametro => parametro.uf));
    for (const uf of UFS_OBRIGATORIAS) if (!ufs.has(uf)) throw new Error(`UF obrigatória ausente: ${uf}.`);
    for (const parametro of parametros) {
      if (!UFS_SET.has(parametro.uf)) throw new Error(`UF inválida: ${parametro.uf}.`);
      validarDocumentoItcmd(parametro.uf, parametro, '[AdminItcmd]');
    }
  }

  private calcularDiff(original: ItcmdParametroFirestore[], novo: ItcmdParametroFirestore[]): ItcmdParametroFirestore[] {
    const semMeta = ({ updatedAt: _at, updatedBy: _by, ...dados }: ItcmdParametroFirestore) => dados;
    const anteriores = new Map(original.map(parametro => [parametro.uf, semMeta(parametro)]));
    return novo.filter(parametro => JSON.stringify(anteriores.get(parametro.uf)) !== JSON.stringify(semMeta(parametro)));
  }
}
