import { Link } from 'react-router';

/** Switches between views of one page. Each view has its own address. */
export function Segments({ label, options, current }) {
  return (
    <nav className="segments" aria-label={label}>
      {options.map((option) => (
        <Link key={option.value} to={option.to} aria-current={option.value === current ? 'page' : undefined}>
          {option.label}
        </Link>
      ))}
    </nav>
  );
}
