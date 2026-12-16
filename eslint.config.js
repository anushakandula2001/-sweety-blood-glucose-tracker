import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default [
  { ignores: ['**/node_modules/', '**/dist/', 'playwright-report/', 'test-results/'] },
  js.configs.recommended,
  { rules: { 'no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^(_|req|res|next)' }] } },
  { files: ['**/*.js'], languageOptions: { globals: globals.node } },
  { files: ['e2e/**/*.js', 'frontend/public/*.js'], languageOptions: { globals: globals.browser } },
  {
    files: ['frontend/service-worker.js'],
    languageOptions: { globals: { ...globals.serviceworker, __FILES__: 'readonly' } },
  },
  {
    files: ['frontend/src/**/*.{js,jsx}'],
    ...reactHooks.configs.flat.recommended,
    languageOptions: { globals: globals.browser, parserOptions: { ecmaFeatures: { jsx: true } } },
  },
];
