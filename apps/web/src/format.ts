/** Mises en forme françaises. */

/** PK au mètre près, sans zéros inutiles : 452.1 → « 452,1 », 5 → « 5 ». */
export function pk(n: number): string {
  return String(Math.round(n * 1000) / 1000).replace('.', ',');
}

/** 12.345 → « 12,3 » ; absent ou invalide → « — ». */
export function nombre(n: number | null | undefined, decimales = 0): string {
  return n === null || n === undefined || Number.isNaN(n) ? '—' : n.toFixed(decimales).replace('.', ',');
}
