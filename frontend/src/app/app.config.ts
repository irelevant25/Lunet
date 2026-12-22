import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { PreloadAllModules, provideRouter, withPreloading } from '@angular/router';
import { routes, VIEW_ERRORS } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // every view is fetched once the page has started, so that its first press in a show does not wait for it
    provideRouter(routes, withPreloading(PreloadAllModules), ...VIEW_ERRORS),
  ],
};
