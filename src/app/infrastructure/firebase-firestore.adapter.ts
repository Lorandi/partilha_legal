import { Injectable } from '@angular/core';
import { doc, getDoc, setDoc, collection, getDocs } from '@angular/fire/firestore';
import type {
  DocumentData, DocumentReference,
  Firestore, SetOptions,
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
}
