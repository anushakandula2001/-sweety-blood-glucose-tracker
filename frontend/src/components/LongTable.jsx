import { ChevronDown } from 'lucide-react';
import { useState } from 'react';

// Keep in step with .folded in styles/layout.css.
const SHOWN = 10;

/** Shows only the latest rows of a long table until asked for all. Printing always includes every row. */
export function LongTable({ count, label, children }) {
  const [open, setOpen] = useState(false);
  if (count <= SHOWN + 2) return children;
  return (
    <div className={open ? undefined : 'folded'}>
      {children}
      {!open && (
        <p className="fold-note no-print">
          <span className="muted">
            Latest {SHOWN} of {count}
          </span>
          <button type="button" className="button button-quiet" onClick={() => setOpen(true)}>
            Show all {count} {label}
            <ChevronDown aria-hidden="true" />
          </button>
        </p>
      )}
    </div>
  );
}
