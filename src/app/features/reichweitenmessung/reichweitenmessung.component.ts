import { Component, ChangeDetectionStrategy, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { FooterComponent } from '../../shared/components/footer/footer.component';
import {
  browserLocalStorage,
  configuredUmamiWebsiteId,
  isUmamiOptedOut,
  setUmamiOptedOut,
} from '../../core/analytics/umami';

/** Link target of the footer's "Datenschutz" link, reused here. */
export const PRIVACY_POLICY_URL = 'https://www.hochfrequenz.de/datenschutz/';

/**
 * Explains the reach measurement and lets the visitor opt out in this browser. Public (no login)
 * and independent of whether the deployment configured a website id.
 */
@Component({
  selector: 'app-reichweitenmessung',
  standalone: true,
  imports: [RouterLink, FooterComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './reichweitenmessung.component.html',
})
export class ReichweitenmessungComponent implements OnInit {
  private readonly title = inject(Title);
  private readonly storage = browserLocalStorage();

  readonly privacyPolicyUrl = PRIVACY_POLICY_URL;
  /** Whether this deployment measures at all; until it does, the toggle is only stored. */
  readonly measurementConfigured = configuredUmamiWebsiteId() !== undefined;
  readonly storageAvailable = this.storage !== null;
  readonly optedOut = signal(isUmamiOptedOut(this.storage));

  ngOnInit(): void {
    this.title.setTitle('AHB-Tabellen - Reichweitenmessung');
  }

  toggle(): void {
    setUmamiOptedOut(!this.optedOut(), this.storage);
    this.optedOut.set(isUmamiOptedOut(this.storage));
  }
}
