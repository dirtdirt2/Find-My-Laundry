import HomePage from './pages/home-page/HomePage.jsx';
import RegisterPage from './pages/register-page/RegisterPage.jsx';
import ProfilePage from './pages/profile-page/ProfilePage.jsx';
import LoginPage from './pages/login-page/LoginPage.jsx';
import Navigation from './pages/Navigation/Navigation.jsx';

export default function App() {
  const currentPath = window.location.pathname.replace(/\/+$/, '') || '/';
  const pages = {
    '/login': LoginPage,
    '/register': RegisterPage,
    '/profile': ProfilePage,
    '/navigation': Navigation,
  };
  const ActivePage = pages[currentPath] || HomePage;

  return (
    <div className="flex items-center justify-center min-h-screen bg-slate-900">
      {/* Mobile Device Frame (390x844px) */}
      <div className="w-[390px] h-[844px] bg-neutral-600 rounded-[40px] overflow-hidden shadow-2xl border-4 border-slate-700 flex flex-col">
        <ActivePage />
      </div>
    </div>
  );
}
