/**
 * Web Storage access that never throws. `localStorage`/`sessionStorage` can throw in private
 * mode, when disabled by policy, or on quota — and an auth/startup path must not crash the app
 * because of it. Reads degrade to `null`; writes/removes are best-effort no-ops on failure.
 *
 * Callers pass the storage by name, not as an object: the property access `window.localStorage`
 * itself throws when the browser blocks storage, so it has to happen inside the `try`.
 */
export type StorageName = 'local' | 'session';

export function safeStorageGet(name: StorageName, key: string): string | null {
  try {
    return safeItemGet(storageByName(name), key);
  } catch {
    return null;
  }
}

export function safeStorageSet(name: StorageName, key: string, value: string): void {
  try {
    safeItemSet(storageByName(name), key, value);
  } catch {
    // ignore — storage unavailable
  }
}

export function safeStorageRemove(name: StorageName, key: string): void {
  try {
    safeItemRemove(storageByName(name), key);
  } catch {
    // ignore — storage unavailable
  }
}

/** Read from an already obtained Storage object; `null` when it throws. */
export function safeItemGet(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

/** Write to an already obtained Storage object; a no-op when it throws. */
export function safeItemSet(storage: Storage, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    // ignore — storage unavailable
  }
}

/** Remove from an already obtained Storage object; a no-op when it throws. */
export function safeItemRemove(storage: Storage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // ignore — storage unavailable
  }
}

function storageByName(name: StorageName): Storage {
  return name === 'local' ? window.localStorage : window.sessionStorage;
}

/** Whether `localStorage` can be read and written, for libraries that use it without a fallback. */
export function isLocalStorageAvailable(): boolean {
  const key = 'ahb.storageProbe';
  try {
    localStorage.setItem(key, '1');
    const readable = localStorage.getItem(key) === '1';
    localStorage.removeItem(key);
    return readable;
  } catch {
    return false;
  }
}
