import { useCallback, useEffect, useState } from 'react';
import { useEditor } from '../context/editor.js';
import { api } from '../lib/api.js';

/**
 * Loads `path`, and loads it again when the path, a reading or `refreshKey` changes. Earlier
 * data stays in `data` while new data loads, so pages do not flicker; `loading` says it is
 * out of date. A null path loads nothing.
 */
export function useApi(path, refreshKey = '') {
  const { version } = useEditor();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ data: null, error: null, key: null });
  const key = `${path} ${version} ${attempt} ${refreshKey}`;

  useEffect(() => {
    if (!path) return undefined;
    const controller = new AbortController();
    api.get(path, { signal: controller.signal }).then(
      (data) => setState({ data, error: null, key }),
      (error) => {
        if (error.name !== 'AbortError') setState({ data: null, error, key });
      },
    );
    return () => controller.abort();
  }, [path, key]);

  const reload = useCallback(() => setAttempt((count) => count + 1), []);
  return { data: state.data, error: state.error, loading: Boolean(path) && state.key !== key, reload };
}
