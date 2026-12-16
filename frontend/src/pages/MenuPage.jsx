import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { MORE_PAGES } from '../components/pages.js';

/** Everything that does not fit in the bottom bar of a phone. */
export function MenuPage() {
  return (
    <>
      <h1>Menu</h1>
      <ul className="menu">
        {MORE_PAGES.map(({ to, label, description, icon: Icon }) => (
          <li key={to}>
            <Link to={to}>
              <Icon aria-hidden="true" />
              <span>
                <strong>{label}</strong>
                <span className="muted">{description}</span>
              </span>
              <ChevronRight aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
