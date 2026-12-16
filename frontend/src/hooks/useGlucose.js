import { useContext, useMemo } from 'react';
import { useAuth } from '../context/auth.js';
import { PatientContext } from '../context/patient.js';
import { fromMgdl, statusOf } from '../lib/glucose.js';

/** The patient's unit and target range, with helpers that apply them. */
export function useGlucose() {
  const { user } = useAuth();
  const { unit, targetLow: low, targetHigh: high } = useContext(PatientContext) ?? user;
  return useMemo(
    () => ({
      unit,
      low,
      high,
      show: (mgdl) => fromMgdl(mgdl, unit),
      statusOf: (mgdl) => statusOf(mgdl, { low, high }),
      targetText: `${fromMgdl(low, unit)}–${fromMgdl(high, unit)}`,
    }),
    [unit, low, high],
  );
}
