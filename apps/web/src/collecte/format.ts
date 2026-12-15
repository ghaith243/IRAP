/** Mises en forme françaises pour les écrans de collecte. */

/** 12.345 → « 12,3 » ; absent ou invalide → « — ». */
export function nombre(n: number | null | undefined, decimales = 0): string {
  return n === null || n === undefined || Number.isNaN(n) ? '—' : n.toFixed(decimales).replace('.', ',');
}

/** m/s → km/h (null reste null). */
export function msVersKmh(ms: number | null): number | null {
  return ms === null || Number.isNaN(ms) ? null : ms * 3.6;
}

/** Taille en octets → « 850 Ko », « 12,4 Mo », « 1,5 Go ». */
export function taille(octets: number): string {
  if (octets < 1024 * 1024) return `${Math.round(octets / 1024)} Ko`;
  if (octets < 1024 ** 3) return `${nombre(octets / 1024 ** 2, 1)} Mo`;
  return `${nombre(octets / 1024 ** 3, 1)} Go`;
}
