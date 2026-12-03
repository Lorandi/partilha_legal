import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners, LOCALE_ID } from '@angular/core';
import { provideRouter } from '@angular/router';
import { registerLocaleData } from '@angular/common';
import localePtBr from '@angular/common/locales/pt';
import { provideFirebaseApp, initializeApp } from '@angular/fire/app';
import { provideAuth, getAuth } from '@angular/fire/auth';
import { browserSessionPersistence, setPersistence } from 'firebase/auth';
import { provideFirestore, getFirestore } from '@angular/fire/firestore';
import { environment } from '../environments/environment';
import { routes } from './app.routes';
import { ITCMD_PARAMETROS } from './domain/itcmd/itcmd-parametros.port';
import { ItcmdParametrosRepository } from './infrastructure/itcmd-parametros.repository';
import { ItcmdParametrosBootstrapService } from './infrastructure/itcmd-parametros-bootstrap.service';

registerLocaleData(localePtBr);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    { provide: LOCALE_ID, useValue: 'pt' },
    provideFirebaseApp(() => initializeApp(environment.firebase)),
    provideAuth(() => {
      const auth = getAuth();
      void setPersistence(auth, browserSessionPersistence);
      return auth;
    }),
    provideFirestore(() => getFirestore()),
    { provide: ITCMD_PARAMETROS, useExisting: ItcmdParametrosRepository },
    provideAppInitializer(() => inject(ItcmdParametrosBootstrapService).carregar()),
  ]
};
