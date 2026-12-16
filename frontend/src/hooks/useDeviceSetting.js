import { useCallback, useSyncExternalStore } from 'react';

const EVENT = 'sweety-device-setting';

function subscribe(listener) {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

function useDeviceSetting(key, fallback) {
  const value = useSyncExternalStore(subscribe, () => {
    try {
      return localStorage.getItem(key) ?? fallback;
    } catch {
      return fallback; // storage is blocked
    }
  });
  const setValue = useCallback(
    (next) => {
      try {
        localStorage.setItem(key, next);
      } catch {
        return;
      }
      window.dispatchEvent(new Event(EVENT)); // public/theme.js applies it
    },
    [key],
  );
  return [value, setValue];
}

/** 'light', 'dark' or 'system' (follow the device), remembered on this device. */
export const useTheme = () => useDeviceSetting('sweety-theme', 'light');

// Keep in step with the data-text rules in styles/base.css.
const TEXT_SCALES = { standard: 1, large: 1.15, largest: 1.3 };
/** 'standard', 'large' or 'largest', remembered on this device. */
export const useTextSize = () => useDeviceSetting('sweety-text', 'standard');
export const useTextScale = () => TEXT_SCALES[useTextSize()[0]] ?? 1;
