/** Mises en forme françaises. */

/** 12.345 → « 12,3 » ; absent ou invalide → « — ». */
export function nombre(n: number | null | undefined, decimales = 0): string {
  return n === null || n === undefined || Number.isNaN(n) ? '—' : n.toFixed(decimales).replace('.', ',');
}
