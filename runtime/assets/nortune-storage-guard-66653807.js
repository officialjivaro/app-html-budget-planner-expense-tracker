(() => {
  const createMemoryStorage = () => {
    const entries = new Map();
    return {
      get length() { return entries.size; },
      clear() { entries.clear(); },
      getItem(key) { const normalized = String(key); return entries.has(normalized) ? entries.get(normalized) : null; },
      key(index) { return [...entries.keys()][Number(index)] ?? null; },
      removeItem(key) { entries.delete(String(key)); },
      setItem(key, value) { entries.set(String(key), String(value)); }
    };
  };
  const install = (name) => {
    const token = `__nortune_storage_probe_${Date.now()}_${Math.random()}`;
    try { const storage = window[name]; storage.setItem(token, token); storage.removeItem(token); return true; }
    catch { try { Object.defineProperty(window, name, { configurable: true, enumerable: true, value: createMemoryStorage() }); } catch {} return false; }
  };
  window.__NORTUNE_STORAGE_STATUS__ = Object.freeze({ localStorage: install('localStorage'), sessionStorage: install('sessionStorage') });
  if (!window.__NORTUNE_STORAGE_STATUS__.localStorage) {
    console.warn('[Nortune] Persistent storage is unavailable; this tool is using temporary memory.');
    const showWarning = () => {
      const warning = document.createElement('aside');
      warning.className = 'nortune-recovery';
      warning.setAttribute('role', 'status');
      warning.textContent = 'Temporary session: this browser cannot save data on this device. Keep this tab open and export or copy anything you need before reloading or leaving.';
      document.body.prepend(warning);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showWarning, { once: true });
    else showWarning();
  }
})();
