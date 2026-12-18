import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { getCurrentEdifactFormatVersion } from '@hochfrequenz/efoli';
import { BEDINGUNG_ROUTES } from '../features/bedingung/bedingung.routes';
import { resolveBedingungFormatVersionGuard } from './resolve-bedingung-format-version.guard';

@Component({ template: '' })
class PageComponent {}

describe('resolveBedingungFormatVersionGuard', () => {
  const open = async (url: string) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'bedingung/:formatVersion/:format/:key',
            component: PageComponent,
            canActivate: [resolveBedingungFormatVersionGuard],
          },
        ]),
      ],
    });
    await RouterTestingHarness.create(url);
    expect(TestBed.inject(Location).path(true)).toBe(TestBed.inject(Router).url);
    return TestBed.inject(Router).url;
  };

  it.each([
    ['/bedingung/2023-11-01/UTILMD/931', '/bedingung/FV2310/UTILMD/931'],
    [
      '/bedingung/2025-06-06/UTILMDS/2P?pruefi=55001#x',
      '/bedingung/FV2504/UTILMDS/2P?pruefi=55001#x',
    ],
    [
      '/bedingung/current/UTILMDS/UB1?pruefi=55001',
      `/bedingung/${getCurrentEdifactFormatVersion()}/UTILMDS/UB1?pruefi=55001`,
    ],
  ])('opens %s as %s', async (url, expected) => {
    expect(await open(url)).toBe(expected);
  });

  it.each(['/bedingung/FV2610/UTILMDS/931?pruefi=55001', '/bedingung/2025-13-40/UTILMD/931'])(
    'leaves %s alone',
    async url => {
      expect(await open(url)).toBe(url);
    }
  );

  it('is active on the Bedingung page', () => {
    const page = BEDINGUNG_ROUTES.find(route => route.path === ':formatVersion/:format/:key');
    expect(page?.canActivate).toContain(resolveBedingungFormatVersionGuard);
  });
});
