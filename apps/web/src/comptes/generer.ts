/** Mot de passe temporaire tiré au hasard (crypto.getRandomValues), sans caractères qu'on confond à la lecture. */

const MINUSCULES = 'abcdefghijkmnopqrstuvwxyz'; // sans l
const MAJUSCULES = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // sans I et O
const CHIFFRES = '23456789'; // sans 0 et 1
const ALPHABET = MINUSCULES + MAJUSCULES + CHIFFRES;

export type Hasard = (n: number) => Uint32Array;

const hasardNavigateur: Hasard = (n) => crypto.getRandomValues(new Uint32Array(n));

/** Entier uniforme dans [0, max[ : on rejette les tirages qui feraient pencher vers les premiers caractères. */
function tirer(max: number, hasard: Hasard): number {
  const limite = Math.floor(0x1_0000_0000 / max) * max;
  for (;;) {
    const [v] = hasard(1);
    if (v! < limite) return v! % max;
  }
}

/** `longueur` caractères (au moins 8), avec au moins une minuscule, une majuscule et un chiffre. */
export function genererMotDePasse(longueur = 14, hasard: Hasard = hasardNavigateur): string {
  if (longueur < 8) throw new Error('Un mot de passe temporaire fait au moins 8 caractères');
  for (;;) {
    const m = Array.from({ length: longueur }, () => ALPHABET[tirer(ALPHABET.length, hasard)]!).join('');
    if (/[a-z]/.test(m) && /[A-Z]/.test(m) && /\d/.test(m)) return m;
  }
}
