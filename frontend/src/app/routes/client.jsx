// Routes publiques et espace client : catalogue, panier, commande, suivi.
import { LandingPage } from '../../features/catalog/LandingPage.jsx';
import { CatalogPage } from '../../features/catalog/CatalogPage.jsx';
import { RestaurantMenuPage } from '../../features/catalog/RestaurantMenuPage.jsx';
import { CartPage } from '../../features/cart/CartPage.jsx';
import {
  ForgotPasswordPage,
  LoginPage,
  PartnerRegisterPage,
  RegisterPage,
  ResetPasswordPage,
} from '../../features/auth/AuthPages.jsx';
import {
  MockPaymentPage,
  OrderTrackingPage,
  OrdersHistoryPage,
} from '../../features/orders/OrderPages.jsx';
import { PaymentPage } from '../../features/orders/PaymentPage.jsx';
import { ClientHomePage } from '../../features/client/ClientHomePage.jsx';
import { ProfilePage } from '../../features/client/ProfilePage.jsx';
import { RoleGate, useAuth } from '../providers.jsx';

const client = (element) => <RoleGate role="CLIENT">{element}</RoleGate>;

// Le client connecte arrive sur son espace personnalise ; les visiteurs gardent l'accueil public.
function HomeSwitch() {
  const { user } = useAuth();
  return user?.role === 'CLIENT' ? <ClientHomePage /> : <LandingPage />;
}

export const clientRoutes = [
  { path: '/', element: <HomeSwitch /> },
  { path: '/profil', element: client(<ProfilePage />) },
  { path: '/restaurants', element: <CatalogPage /> },
  { path: '/restaurants/:restaurantId', element: <RestaurantMenuPage /> },
  { path: '/cart', element: <CartPage /> },
  { path: '/connexion', element: <LoginPage /> },
  { path: '/inscription', element: <RegisterPage /> },
  { path: '/inscription/restaurateur', element: <PartnerRegisterPage role="RESTAURATEUR" /> },
  { path: '/inscription/livreur', element: <PartnerRegisterPage role="COURIER" /> },
  { path: '/mot-de-passe-oublie', element: <ForgotPasswordPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  { path: '/paiement/:orderId', element: client(<PaymentPage />) },
  { path: '/mock-payment', element: client(<MockPaymentPage />) },
  { path: '/commandes', element: client(<OrdersHistoryPage />) },
  { path: '/commandes/:orderId', element: client(<OrderTrackingPage />) },
  { path: '/orders/:orderId', element: client(<OrderTrackingPage />) },
];
