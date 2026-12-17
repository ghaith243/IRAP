/** Client de l'API : cookie de session envoyé automatiquement, erreurs { code, message, details } et 401 centralisé. */

export class ErreurApi extends Error {
  constructor(
    public readonly statut: number,
    public readonly code: string,
    message: string,
    public readonly details: unknown = null,
  ) {
    super(message);
    this.name = 'ErreurApi';
  }
}

let surNonConnecte: (() => void) | null = null;

/** Enregistre ce qu'il faut faire quand l'API répond 401 (session absente, expirée ou désactivée). */
export function definirSurNonConnecte(action: (() => void) | null): void {
  surNonConnecte = action;
}

interface Options {
  methode?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Objet envoyé en JSON, ou FormData envoyé tel quel (photos). */
  corps?: unknown;
  signal?: AbortSignal;
  /** Ne déconnecte pas l'écran sur un 401 : un envoi en arrière-plan ne doit pas interrompre la collecte. */
  garderEcranSi401?: boolean;
}

export async function appelApi<T = void>(chemin: string, { methode = 'GET', corps, signal, garderEcranSi401 = false }: Options = {}): Promise<T> {
  const formulaire = corps instanceof FormData;
  let reponse: Response;
  try {
    reponse = await fetch(`/api/v1${chemin}`, {
      method: methode,
      credentials: 'same-origin',
      headers: corps === undefined || formulaire ? undefined : { 'Content-Type': 'application/json' },
      body: corps === undefined ? undefined : formulaire ? corps : JSON.stringify(corps),
      signal,
    });
  } catch {
    throw new ErreurApi(0, 'reseau', "Impossible de joindre l'API. Vérifiez votre connexion.");
  }

  if (reponse.ok) return (reponse.status === 204 ? undefined : await reponse.json()) as T;

  if (reponse.status === 401 && !garderEcranSi401) surNonConnecte?.();
  const erreur = (await reponse.json().catch(() => null)) as { code?: string; message?: string; details?: unknown } | null;
  throw new ErreurApi(
    reponse.status,
    erreur?.code ?? 'erreur',
    erreur?.message ?? `Erreur ${reponse.status}`,
    erreur?.details ?? null,
  );
}
