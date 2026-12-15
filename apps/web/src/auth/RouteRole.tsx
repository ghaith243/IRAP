import { Outlet } from 'react-router-dom';
import { rolesRequis, peutAcceder, ELEMENTS_MENU } from '../menu';
import { AccesRefuse } from '../pages/AccesRefuse';
import { useAuth } from './contexte';

/**
 * Réserve les pages qu'elle enveloppe aux rôles que menu.ts indique pour `chemin`.
 * À placer sous <RouteProtegee> : la page n'est pas seulement cachée du menu, elle est refusée.
 */
export function RouteRole({ chemin }: { chemin: string }) {
  const { utilisateur } = useAuth();
  rolesRequis(chemin); // lève une erreur claire si l'écran n'est pas déclaré dans menu.ts
  const element = ELEMENTS_MENU.find((e) => e.chemin === chemin)!;
  if (!peutAcceder(element, utilisateur?.roles ?? null)) return <AccesRefuse />;
  return <Outlet />;
}
