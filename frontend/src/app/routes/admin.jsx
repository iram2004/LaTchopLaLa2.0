// Espace administrateur sous /admin (role ADMIN uniquement).
import { AdminPage } from '../../features/admin/AdminPage.jsx';
import { RoleGate } from '../providers.jsx';

export const adminRoutes = [
  {
    path: '/admin',
    element: (
      <RoleGate role="ADMIN">
        <AdminPage />
      </RoleGate>
    ),
  },
];
