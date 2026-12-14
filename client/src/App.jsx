import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Header from './components/Header.jsx';
import Footer from './components/Footer.jsx';
import Login from './pages/Login.jsx';
import Home from './pages/Home.jsx';
import DeviceDetail from './pages/DeviceDetail.jsx';
import History from './pages/History.jsx';
import Admin from './pages/Admin.jsx';
import Users from './pages/Users.jsx';

export default function App() {
  const { user, loading } = useAuth();

  if (loading) return <div className="splash">Loading Device Rack</div>;
  if (!user) return <Login />;

  return (
    <div className="app-shell">
      <Header />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/devices/:id" element={<DeviceDetail />} />
        <Route path="/history" element={<History />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/admin/users" element={<Users />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Footer />
    </div>
  );
}
