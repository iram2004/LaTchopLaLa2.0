// Espace livreur sous /livreur (role COURIER uniquement).
import { CourierPage } from '../../features/courier/CourierPage.jsx';
import { RoleGate } from '../providers.jsx';

export const courierRoutes = [
  {
    path: '/livreur',
    element: (
      <RoleGate role="COURIER">
        <CourierPage />
      </RoleGate>
    ),
  },
];
