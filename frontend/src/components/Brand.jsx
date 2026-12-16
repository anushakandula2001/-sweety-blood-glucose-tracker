import { useId } from 'react';

export const DROP =
  'M16 1.600c.7 0 1.300.35 1.800.95C21.600 7.100 27.200 14.100 27.200 19.600a11.200 11.200 0 0 1-22.400 0C4.800 14.100 10.400 7.100 14.200 2.550c.5-.6 1.100-.95 1.800-.95z';
const LETTER = 'M18.500-1C24 8 23 13.200 16 17S8.400 25.400 14.500 33';

/** Two halves that form a drop; the gap between them is an S. The same drawing is in public/favicon.svg. */
export function Brand() {
  const id = useId();
  return (
    <span className="brand">
      <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
        <mask id={`${id}gap`}>
          <path fill="#fff" d="M0 0h32v32H0z" />
          <path fill="none" stroke="#000" strokeWidth="2.200" d={LETTER} />
        </mask>
        <clipPath id={`${id}drop`}>
          <path d={DROP} />
        </clipPath>
        <g clipPath={`url(#${id}drop)`} mask={`url(#${id}gap)`}>
          <path className="brand-light" d="M0 0h32v32H0z" />
          <path className="brand-deep" d={`${LETTER}H0V0z`} />
        </g>
      </svg>
      Sweety
    </span>
  );
}
