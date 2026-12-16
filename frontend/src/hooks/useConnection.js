import { useSyncExternalStore } from 'react';
import { connection } from '../lib/api.js';
import { outbox } from '../lib/device.js';

export const useConnected = () => useSyncExternalStore(connection.subscribe, connection.isConnected);
/** New readings on this device that the server does not have yet. */
export const useOutbox = (userId) => useSyncExternalStore(outbox.subscribe, () => outbox.list(userId));
