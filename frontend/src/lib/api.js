export class ApiError extends Error {
  constructor(status, { code, message, fields = {} }) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }

  /** The server could not be reached, or something in between answered for it. */
  get unreachable() {
    return this.code === 'NETWORK' || (this.code === 'UNEXPECTED' && this.status >= 500);
  }
}

let onSessionEnded = () => {};
/** Registers what to do when the server says the session is no longer valid. */
export function setSessionEndedHandler(handler) {
  onSessionEnded = handler;
}

// Whether the last request reached the server: more reliable than navigator.onLine.
let connected = true;
const connectionListeners = new Set();
function setConnected(next) {
  if (connected === next) return;
  connected = next;
  for (const listener of connectionListeners) listener();
}
export const connection = {
  subscribe(listener) {
    connectionListeners.add(listener);
    return () => connectionListeners.delete(listener);
  },
  isConnected: () => connected,
};

async function request(method, path, { body, signal } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      signal,
      headers: {
        'X-Requested-With': 'sweety', // the API requires it on writes (CSRF protection)
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    setConnected(false);
    throw new ApiError(0, { code: 'NETWORK', message: 'You seem to be offline. Check your connection and try again.' });
  }
  if (response.status === 204) {
    setConnected(true);
    return null;
  }
  const data = await response.json().catch(() => null);
  if (response.ok && data) {
    setConnected(true);
    return data;
  }
  const error = new ApiError(
    response.status,
    data?.error ?? { code: 'UNEXPECTED', message: 'The server is not responding properly. Please try again.' },
  );
  setConnected(!error.unreachable);
  if (error.code === 'UNAUTHENTICATED') onSessionEnded();
  throw error;
}

export const api = {
  get: (path, options) => request('GET', path, options),
  post: (path, body) => request('POST', path, { body }),
  put: (path, body) => request('PUT', path, { body }),
  patch: (path, body) => request('PATCH', path, { body }),
  delete: (path, body) => request('DELETE', path, { body }),
};
