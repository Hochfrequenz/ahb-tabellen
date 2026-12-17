import { environment } from '../../environments/environment';

/**
 * URL of the exact lookup of the processes of a Prüfidentifikator in MaKo-Prozesse.
 * The path carries no Formatversion on purpose: MaKo-Prozesse redirects to the one in force.
 */
export function buildMakoProzesseUrl(pruefi: string): string {
  return `${environment.makoProzesseBaseUrl}/prozesse?pruefi=${encodeURIComponent(pruefi)}`;
}
