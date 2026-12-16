// Runs before the page is painted, so nobody sees the wrong theme or text size flash by.
(() => {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const read = (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null; // storage is blocked
    }
  };
  const apply = () => {
    const theme = read('sweety-theme') ?? 'light';
    document.documentElement.dataset.theme = theme === 'system' ? (dark.matches ? 'dark' : 'light') : theme;
    document.documentElement.dataset.text = read('sweety-text') ?? 'standard';
  };
  apply();
  dark.addEventListener('change', apply);
  addEventListener('sweety-device-setting', apply);
})();
