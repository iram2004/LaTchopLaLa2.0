// Espace restaurateur sous /restaurateur (role RESTAURATEUR uniquement).
import { RestaurateurPage } from '../../features/restaurateur/RestaurateurPage.jsx';
import { RoleGate } from '../providers.jsx';

export const restaurateurRoutes = [
  {
    path: '/restaurateur',
    element: (
      <RoleGate role="RESTAURATEUR">
        <RestaurateurPage />
      </RoleGate>
    ),
  },
];
