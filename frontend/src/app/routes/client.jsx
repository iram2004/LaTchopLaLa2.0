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
import { RoleGate } from '../providers.jsx';

const client = (element) => <RoleGate role="CLIENT">{element}</RoleGate>;

export const clientRoutes = [
  { path: '/', element: <LandingPage /> },
  { path: '/restaurants', element: <CatalogPage /> },
  { path: '/restaurants/:restaurantId', element: <RestaurantMenuPage /> },
  { path: '/cart', element: <CartPage /> },
  { path: '/connexion', element: <LoginPage /> },
  { path: '/inscription', element: <RegisterPage /> },
  { path: '/inscription/restaurateur', element: <PartnerRegisterPage role="RESTAURATEUR" /> },
  { path: '/inscription/livreur', element: <PartnerRegisterPage role="COURIER" /> },
  { path: '/mot-de-passe-oublie', element: <ForgotPasswordPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  { path: '/mock-payment', element: client(<MockPaymentPage />) },
  { path: '/commandes', element: client(<OrdersHistoryPage />) },
  { path: '/commandes/:orderId', element: client(<OrderTrackingPage />) },
  { path: '/orders/:orderId', element: client(<OrderTrackingPage />) },
];
