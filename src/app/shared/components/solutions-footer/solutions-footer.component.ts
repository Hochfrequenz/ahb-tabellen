import { Component, ChangeDetectionStrategy } from '@angular/core';

import { environment } from '../../../environments/environment';

/**
 * The MaKo-Prozesse app goes live on 2026-12-18 (Berlin time). Until then its pill stays hidden.
 * TODO: this gate can be deleted after 2026-12-18 (render the pill unconditionally).
 */
export const MAKO_PROZESSE_LIVE_FROM = new Date('2026-12-18T00:00:00+01:00');

export function isMakoProzesseLive(now: Date): boolean {
  return now.getTime() >= MAKO_PROZESSE_LIVE_FROM.getTime();
}

@Component({
  selector: 'app-solutions-footer',
  standalone: true,
  imports: [],
  templateUrl: './solutions-footer.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './solutions-footer.component.scss',
})
export class SolutionsFooterComponent {
  public ahbTabellenUrl = environment.apiUrl;
  public fristenkalenderUrl = environment.fristenkalenderBaseUrl;
  public bedingungsbaumUrl = environment.bedingungsbaumBaseUrl;
  public ebdUrl = environment.ebdBaseUrl;
  public makoProzesseUrl = environment.makoProzesseBaseUrl;
  public showMakoProzesse = isMakoProzesseLive(new Date());
}
