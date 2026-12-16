import { Alert } from './Alert.jsx';

/** Shows a useApi result: a placeholder at first, an error with a retry, or the content. */
export function Loadable({ source, height = 160, children }) {
  const { data, error, loading, reload } = source;
  if (error) return <Alert onRetry={reload}>{Object.values(error.fields)[0] ?? error.message}</Alert>;
  if (!data) {
    return (
      <div className="skeleton" style={{ minHeight: height }} role="status">
        <span className="visually-hidden">Loading…</span>
      </div>
    );
  }
  return (
    <div className={`loadable ${loading ? 'is-stale' : ''}`} aria-busy={loading}>
      {children(data)}
    </div>
  );
}
