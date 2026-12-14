import { createContext, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { get, post } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [config, setConfig] = useState({});
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  // A fresh sign in (password, Google or a new account) always lands on the Home page,
  // whatever page the person was on when they signed out. Reloading while signed in keeps the page.
  function signedIn(nextUser) {
    navigate('/', { replace: true });
    window.scrollTo(0, 0);
    setUser(nextUser);
  }

  useEffect(() => {
    (async () => {
      try {
        const [cfg, me] = await Promise.all([get('/api/config'), get('/api/me')]);
        setConfig(cfg);
        setUser(me.user);
      } catch (e) {
        // The server is unreachable; the login page will explain.
      }
      setLoading(false);
    })();
  }, []);

  async function login(email, password) {
    const res = await post('/api/auth/login', { email, password });
    signedIn(res.user);
  }

  async function register(details) {
    const res = await post('/api/auth/register', details);
    signedIn(res.user);
  }

  async function loginGoogle(credential) {
    const res = await post('/api/auth/google', { credential });
    signedIn(res.user);
  }

  async function logout() {
    await post('/logout');
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, config, loading, login, register, loginGoogle, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
