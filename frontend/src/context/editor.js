import { createContext, useContext } from 'react';

/**
 * Adding, editing and deleting readings, available from every page.
 * `version` grows after each change, which makes useApi load again.
 */
export const EditorContext = createContext({ version: 0 });
export const useEditor = () => useContext(EditorContext);
