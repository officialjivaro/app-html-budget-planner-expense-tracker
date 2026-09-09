import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { saveState } from '../src/lib/persistence.js';

test('temporary memory is never reported as a successful persistent save', () => {
  let writes = 0;
  globalThis.window = { __NORTUNE_STORAGE_STATUS__: { localStorage: false } };
  try {
    assert.throws(() => saveState({}, { setItem() { writes++; } }), /Persistent storage unavailable/);
    assert.equal(writes, 0);
  } finally { delete globalThis.window; }
});

test('storage guard retains an usable temporary store and exposes a persistent warning', () => {
  const notices = [];
  const window = {};
  for (const key of ['localStorage', 'sessionStorage']) Object.defineProperty(window, key, { configurable: true, get() { throw new Error('blocked'); } });
  runInNewContext(readFileSync(new URL('../runtime/assets/nortune-storage-guard-66653807.js', import.meta.url), 'utf8'), {
    window, console: { warn() {} },
    document: { readyState: 'complete', createElement: () => ({ setAttribute() {} }), body: { prepend: (node) => notices.push(node) } },
  });
  assert.equal(window.__NORTUNE_STORAGE_STATUS__.localStorage, false);
  window.localStorage.setItem('fixture', 42);
  assert.equal(window.localStorage.getItem('fixture'), '42');
  assert.equal(window.localStorage.length, 1);
  assert.match(notices[0].textContent, /cannot save data/);
  window.localStorage.removeItem('fixture');
  assert.equal(window.localStorage.getItem('fixture'), null);
});
