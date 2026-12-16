import { createContext } from 'react';

/** Whose unit and target range to use on a shared page. Elsewhere it is the logged-in patient. */
export const PatientContext = createContext(null);
