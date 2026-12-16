import { CloudOff, LogOut, Menu, Plus, Settings } from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../context/auth.js';
import { useEditor } from '../context/editor.js';
import { useConnected } from '../hooks/useConnection.js';
import { useLogOut } from '../hooks/useLogOut.js';
import { Brand } from './Brand.jsx';
import { GROUPS, MAIN_PAGES, MORE_PAGES, SETTINGS } from './pages.js';

function PageLink({ to, label, icon: Icon, active }) {
  return (
    <NavLink to={to} end={to === '/'} className={active ? 'active' : undefined}>
      <Icon aria-hidden="true" />
      {label}
    </NavLink>
  );
}

const initials = (name) => {
  const words = name.trim().split(/\s+/);
  return [words[0], ...words.slice(1).slice(-1)].map((word) => [...word][0].toUpperCase()).join('');
};

export function Layout() {
  const { user } = useAuth();
  const { add } = useEditor();
  const connected = useConnected();
  const { pathname } = useLocation();
  const logOut = useLogOut();

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="sidebar">
        <Brand />
        <button type="button" className="button sidebar-add" onClick={() => add()}>
          <Plus aria-hidden="true" />
          Add reading
        </button>
        <nav aria-label="Main">
          {GROUPS.map(({ title, pages }) => (
            <div key={title} role="group" aria-label={title}>
              <span className="nav-title" aria-hidden="true">
                {title}
              </span>
              {pages.map(({ to, label, icon }) => (
                <PageLink key={to} to={to} label={label} icon={icon} />
              ))}
            </div>
          ))}
          <PageLink to={SETTINGS.to} label={SETTINGS.label} icon={SETTINGS.icon} />
        </nav>
        <div className="sidebar-user">
          <span className="avatar" aria-hidden="true">
            {initials(user.fullName)}
          </span>
          <span className="sidebar-name">{user.fullName}</span>
          <button type="button" className="icon-button" aria-label="Log out" title="Log out" onClick={logOut}>
            <LogOut aria-hidden="true" />
          </button>
        </div>
      </header>

      <header className="topbar">
        <Brand />
        <NavLink to="/settings" className="icon-button" aria-label="Settings">
          <Settings aria-hidden="true" />
        </NavLink>
      </header>

      <main id="main" tabIndex={-1}>
        <div role="status" className="offline">
          {!connected && (
            <p>
              <CloudOff aria-hidden="true" />
              Sweety cannot reach the internet. You can still add readings; they are saved to your account later.
            </p>
          )}
        </div>
        <Outlet />
        <footer>Sweety keeps records and is not medical advice. Follow the plan agreed with your care team.</footer>
      </main>

      <nav className="tabbar" aria-label="Main, bottom">
        {MAIN_PAGES.slice(0, 2).map((page) => (
          <PageLink key={page.to} {...page} />
        ))}
        <button type="button" className="tabbar-add" aria-label="Add reading" onClick={() => add()}>
          <Plus aria-hidden="true" />
        </button>
        <PageLink {...MAIN_PAGES[2]} />
        <PageLink to="/menu" label="Menu" icon={Menu} active={pathname === '/menu' || MORE_PAGES.some(({ to }) => to === pathname)} />
      </nav>
    </div>
  );
}
