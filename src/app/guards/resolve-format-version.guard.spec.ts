import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { getCurrentEdifactFormatVersion } from '@hochfrequenz/efoli';
import { AHB_ROUTES } from '../features/ahbs/ahb.routes';
import { resolveFormatVersionGuard } from './resolve-format-version.guard';

@Component({ template: '' })
class PageComponent {}

describe('resolveFormatVersionGuard', () => {
  const open = async (url: string) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'ahb/:formatVersion/:pruefi',
            component: PageComponent,
            canActivate: [resolveFormatVersionGuard],
          },
        ]),
      ],
    });
    await RouterTestingHarness.create(url);
    expect(TestBed.inject(Location).path(true)).toBe(TestBed.inject(Router).url);
    return TestBed.inject(Router).url;
  };

  it.each([
    ['/ahb/2023-11-01/55001', '/ahb/FV2310/55001'],
    ['/ahb/2025-06-06/55001?query=foo&x=1#top', '/ahb/FV2504/55001?query=foo&x=1#top'],
    ['/ahb/current/55001?query=foo', `/ahb/${getCurrentEdifactFormatVersion()}/55001?query=foo`],
  ])('opens %s as %s', async (url, expected) => {
    expect(await open(url)).toBe(expected);
  });

  it.each(['/ahb/FV2310/55001?query=foo', '/ahb/2025-13-40/55001'])(
    'leaves %s alone',
    async url => {
      expect(await open(url)).toBe(url);
    }
  );

  it('is active on the AHB page', () => {
    const page = AHB_ROUTES.find(route => route.path === ':formatVersion/:pruefi');
    expect(page?.canActivate).toContain(resolveFormatVersionGuard);
  });
});
