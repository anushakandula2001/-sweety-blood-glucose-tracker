// Chrome and Edge offer installation through an event that fires once, early on. Keep it until Settings needs it.
let offer = null;
const listeners = new Set();
const set = (next) => {
  offer = next;
  listeners.forEach((listener) => listener());
};

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    set(event);
  });
  window.addEventListener('appinstalled', () => set(null));
}

export const installOffer = {
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  get: () => offer,
  async accept() {
    await offer.prompt();
    set(null); // an offer works only once
  },
};
export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
