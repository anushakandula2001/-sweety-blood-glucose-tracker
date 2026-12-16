import { useEffect, useState } from 'react';
import { useAuth } from '../context/auth.js';
import { nowIn } from '../lib/dates.js';

/** The date and time on the patient's clock, kept up to date. */
export function useNow() {
  const { timezone } = useAuth().user;
  const [instant, setInstant] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setInstant(new Date()), 20_000);
    return () => clearInterval(timer);
  }, []);
  return nowIn(timezone, instant);
}
