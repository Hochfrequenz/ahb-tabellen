import { ComponentFixture, TestBed } from '@angular/core/testing';

import { environment } from '../../../environments/environment';
import { environment as productionEnvironment } from '../../../environments/environment.prod';

import { isMakoProzesseLive, SolutionsFooterComponent } from './solutions-footer.component';

describe('SolutionsFooterComponent', () => {
  let component: SolutionsFooterComponent;
  let fixture: ComponentFixture<SolutionsFooterComponent>;

  const createAt = async (instant: string) => {
    jest.useFakeTimers({ now: new Date(instant), doNotFake: ['nextTick', 'setImmediate'] });
    await TestBed.configureTestingModule({
      imports: [SolutionsFooterComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(SolutionsFooterComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  const linkTexts = () =>
    Array.from(fixture.nativeElement.querySelectorAll('#solutions a'), link =>
      (link as HTMLAnchorElement).textContent?.trim()
    );

  beforeEach(async () => {
    await createAt('2026-12-18T00:00:00+01:00');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('renders all five solution links with their expected hrefs', () => {
    const links = fixture.nativeElement.querySelectorAll('#solutions a');

    expect(
      Array.from(links, link => [
        (link as HTMLAnchorElement).textContent?.trim(),
        (link as HTMLAnchorElement).getAttribute('href'),
      ])
    ).toEqual([
      ['AHB-Tabellen', environment.apiUrl],
      ['Fristenkalender', environment.fristenkalenderBaseUrl],
      ['Bedingungsbaum', environment.bedingungsbaumBaseUrl],
      ['Entscheidungsbaumdiagramm', environment.ebdBaseUrl],
      ['MaKo-Prozesse', environment.makoProzesseBaseUrl],
    ]);
  });

  // The test above resolves `environment` to environment.ts (the dev file), so the literal
  // that ships in the production bundle is pinned here. Both use the same URL, see the
  // comments in the environment files.
  it('pins the MaKo-Prozesse URL of the dev and production environments', () => {
    expect(environment.makoProzesseBaseUrl).toBe('https://mako-prozesse.hochfrequenz.app');
    expect(productionEnvironment.makoProzesseBaseUrl).toBe(
      'https://mako-prozesse.hochfrequenz.app'
    );
  });

  // Date gate, can be deleted together with the component's gate after 2026-12-18.
  it('hides the MaKo-Prozesse pill before 2026-12-18 Berlin time', async () => {
    TestBed.resetTestingModule();
    await createAt('2026-12-17T23:59:59+01:00');

    expect(linkTexts()).not.toContain('MaKo-Prozesse');
    expect(linkTexts()).toHaveLength(4);
  });

  it('shows the MaKo-Prozesse pill from 2026-12-18 Berlin time on', async () => {
    TestBed.resetTestingModule();
    await createAt('2026-12-18T00:00:00+01:00');

    expect(linkTexts()).toContain('MaKo-Prozesse');
  });

  it('isMakoProzesseLive switches exactly at 2026-12-18T00:00:00+01:00', () => {
    expect(isMakoProzesseLive(new Date('2026-12-17T23:59:59+01:00'))).toBe(false);
    expect(isMakoProzesseLive(new Date('2026-12-18T00:00:00+01:00'))).toBe(true);
  });
});
