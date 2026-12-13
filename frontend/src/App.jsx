import HomePage from './pages/home-page/HomePage.jsx';
import RegisterPage from './pages/register-page/RegisterPage.jsx';
import ProfilePage from './pages/profile-page/ProfilePage.jsx';
import LoginPage from './pages/login-page/LoginPage.jsx';
import LaundryShopDetailPage from './pages/laundryshopdetail/customer/LaundryShopDetailPage.jsx';
import OrdersPage from './pages/orders-page/OrdersPage.jsx';

export default function App() {
  const currentPath = window.location.pathname.replace(/\/+$/, '') || '/';
  const shopDetailMatch = currentPath.match(/^\/shops\/([^/]+)$/);
  const pages = {
    '/login': LoginPage,
    '/register': RegisterPage,
    '/profile': ProfilePage,
    '/orders': OrdersPage,
  };
  const ActivePage = pages[currentPath] || HomePage;

  return (
    <div className="min-h-screen bg-slate-100">
      <div className="mx-auto min-h-screen w-full max-w-5xl bg-slate-50 shadow-sm">
        {shopDetailMatch ? (
          <LaundryShopDetailPage shopId={shopDetailMatch[1]} />
        ) : (
          <ActivePage />
        )}
      </div>
    </div>
  );
}
