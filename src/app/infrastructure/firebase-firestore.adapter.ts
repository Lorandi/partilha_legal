import { Injectable } from '@angular/core';
import { doc, getDoc, onSnapshot, setDoc, collection, getDocs, writeBatch } from '@angular/fire/firestore';
import type {
  DocumentData, DocumentReference, DocumentSnapshot,
  Firestore, SetOptions, Unsubscribe,
  CollectionReference, QuerySnapshot, Query
} from '@angular/fire/firestore';

@Injectable({ providedIn: 'root' })
export class FirebaseFirestoreAdapter {
  doc<T = DocumentData>(firestore: Firestore, collectionPath: string, id: string): DocumentReference<T> {
    return doc(firestore, collectionPath, id) as DocumentReference<T>;
  }

  getDoc<T = DocumentData>(ref: DocumentReference<T>) {
    return getDoc(ref);
  }

  onSnapshot<T = DocumentData>(
    ref: DocumentReference<T>,
    next: (snapshot: { data(): Record<string, unknown> | undefined }) => void,
    error?: () => void
  ): Unsubscribe {
    return onSnapshot(ref, next as (snapshot: DocumentSnapshot<T>) => void, error);
  }

  setDoc<T extends DocumentData>(ref: DocumentReference<T>, data: T): Promise<void>;
  setDoc<T extends DocumentData>(ref: DocumentReference<T>, data: Partial<T>, options: SetOptions): Promise<void>;
  setDoc<T extends DocumentData>(ref: DocumentReference<T>, data: Partial<T>, options?: SetOptions): Promise<void> {
    if (options) {
      return setDoc(ref, data as Partial<T>, options);
    }

    return setDoc(ref, data as T);
  }

  collection(firestore: Firestore, path: string): CollectionReference {
    return collection(firestore, path);
  }

  getDocs(ref: CollectionReference | Query): Promise<QuerySnapshot> {
    return getDocs(ref);
  }

  async executarBatchSet(
    firestore: Firestore,
    operacoes: Array<{ ref: DocumentReference; data: DocumentData }>
  ): Promise<void> {
    const batch = writeBatch(firestore);
    for (const operacao of operacoes) batch.set(operacao.ref, operacao.data);
    await batch.commit();
  }
}
