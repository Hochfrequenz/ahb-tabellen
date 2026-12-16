import { getCurrentEdifactFormatVersion, getEdifactFormatVersion } from '@hochfrequenz/efoli';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * The FV code for a format version from the URL: `current` and an ISO date (YYYY-MM-DD) are
 * resolved like the API does (a date means midnight Europe/Berlin). Everything else, including
 * an impossible date, is returned unchanged, so that the API answers with its error.
 */
export function resolveFormatVersionParam(value: string): string {
  if (value.toLowerCase() === 'current') return getCurrentEdifactFormatVersion();
  const match = ISO_DATE.exec(value);
  if (!match) return value;
  const [year, month, day] = match.slice(1).map(Number);
  const probe = new Date(Date.UTC(year, month - 1, day));
  // The year too: Date.UTC turns 0023 into 1923.
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return value;
  }
  return getEdifactFormatVersion({ year, month, day });
}
