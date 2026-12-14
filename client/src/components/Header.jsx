import { useEffect, useRef } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import Avatar from './Avatar.jsx';

function BrandMark() {
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#fff" fillOpacity="0.12" />
      <rect x="6" y="7" width="20" height="5" rx="1.5" fill="#fff" />
      <rect x="6" y="14" width="20" height="5" rx="1.5" fill="#fff" />
      <rect x="6" y="21" width="20" height="5" rx="1.5" fill="#fff" />
      <circle cx="22" cy="9.5" r="1.3" fill="#17a468" />
      <circle cx="22" cy="16.5" r="1.3" fill="#d9820f" />
      <circle cx="22" cy="23.5" r="1.3" fill="#17a468" />
    </svg>
  );
}

export default function Header() {
  const { user, logout } = useAuth();
  const navRef = useRef(null);
  const location = useLocation();

  // On a phone the menu scrolls sideways: keep the current page's link in view.
  useEffect(() => {
    const nav = navRef.current;
    const active = nav && nav.querySelector('a.active');
    if (!active || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
  }, [location.pathname]);

  return (
    <header className="header">
      <div className="header-inner">
        <Link to="/" className="brand">
          <BrandMark />
          <span>
            Device Rack
            <small>Codewave test devices</small>
          </span>
        </Link>
        <nav className="nav" aria-label="Main" ref={navRef}>
          <NavLink to="/" end>
            Devices
          </NavLink>
          <NavLink to="/history">History</NavLink>
          {user.role === 'admin' && <NavLink to="/admin" end>Manage devices</NavLink>}
          {user.role === 'admin' && <NavLink to="/admin/users">Manage users</NavLink>}
        </nav>
        <div className="user-chip">
          <div className="who">
            {user.name}
            <small>{user.role === 'admin' ? 'Admin' : user.designation || user.email}</small>
          </div>
          <Avatar name={user.name} />
          <button type="button" className="btn btn-quiet btn-small" onClick={logout}>
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}
