import { provideZoneChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';
import { loadUmami } from './app/core/analytics/umami';

// Reach measurement: a no-op unless the deployment set APP_UMAMI_WEBSITE_ID (see umami.ts).
loadUmami();

bootstrapApplication(AppComponent, {
  ...appConfig,
  providers: [provideZoneChangeDetection(), ...appConfig.providers],
}).catch(err => console.error(err));
