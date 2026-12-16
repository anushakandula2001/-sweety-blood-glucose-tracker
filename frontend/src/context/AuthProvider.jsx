import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from '../components/Alert.jsx';
import { api, setSessionEndedHandler } from '../lib/api.js';
import { forgetProfile, loadProfile, outbox, saveProfile } from '../lib/device.js';
import { AuthContext } from './auth.js';

export function AuthProvider({ children }) {
  const [user, setCurrentUser] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ready | failed

  const setUser = useCallback((next) => {
    if (next) saveProfile(next);
    else forgetProfile();
    setCurrentUser(next);
  }, []);

  const loadUser = useCallback(
    () =>
      api.get('/auth/me').then(
        (data) => {
          setUser(data.user);
          setStatus('ready');
        },
        (error) => {
          const saved = loadProfile();
          if (error.unreachable && saved) {
            setCurrentUser(saved); // offline: carry on with what this device knows
            setStatus('ready');
          } else {
            // "Not logged in" is a normal answer; anything else is a failure to show.
            setStatus(error.status === 401 ? 'ready' : 'failed');
          }
        },
      ),
    [setUser],
  );

  useEffect(() => {
    setSessionEndedHandler(() => setUser(null));
    loadUser();
  }, [loadUser, setUser]);

  const value = useMemo(
    () => ({
      user,
      setUser,
      async logOut() {
        await api.post('/auth/logout');
        outbox.clear(user.id);
        setUser(null);
      },
    }),
    [user, setUser],
  );

  if (status === 'loading') return <p className="splash">Loading…</p>;
  if (status === 'failed') {
    return (
      <div className="splash">
        <Alert onRetry={loadUser}>Sweety cannot be reached right now.</Alert>
      </div>
    );
  }
  return <AuthContext value={value}>{children}</AuthContext>;
}
