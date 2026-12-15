/** Écran maintenu allumé pendant la collecte (Wake Lock), redemandé au retour dans l'application. */
export class VerrouEcran {
  private sentinelle: WakeLockSentinel | null = null;
  private voulu = false;

  /** Demande le verrou. Renvoie false si le navigateur ne le gère pas ou le refuse. */
  async demander(): Promise<boolean> {
    this.voulu = true;
    return this.acquerir();
  }

  /** Le navigateur lâche le verrou quand l'application passe en arrière-plan : on le reprend au retour. */
  async redemander(): Promise<boolean> {
    if (!this.voulu || this.sentinelle) return this.sentinelle !== null;
    return this.acquerir();
  }

  async liberer(): Promise<void> {
    this.voulu = false;
    const s = this.sentinelle;
    this.sentinelle = null;
    await s?.release().catch(() => undefined);
  }

  private async acquerir(): Promise<boolean> {
    if (!('wakeLock' in navigator)) return false;
    try {
      const s = await navigator.wakeLock.request('screen');
      this.sentinelle = s;
      s.addEventListener('release', () => {
        if (this.sentinelle === s) this.sentinelle = null;
      });
      return true;
    } catch {
      return false;
    }
  }
}
