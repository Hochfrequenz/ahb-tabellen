import {
  isLocalStorageAvailable,
  safeItemGet,
  safeItemRemove,
  safeItemSet,
  safeStorageGet,
  safeStorageRemove,
  safeStorageSet,
} from './safe-storage';

/** A Storage whose every operation throws, e.g. Safari private mode / disabled storage. */
const throwingStorage: Storage = {
  get length(): number {
    throw new Error('nope');
  },
  clear() {
    throw new Error('nope');
  },
  getItem() {
    throw new Error('nope');
  },
  key() {
    throw new Error('nope');
  },
  removeItem() {
    throw new Error('nope');
  },
  setItem() {
    throw new Error('nope');
  },
};

/** Make `window[name]` throw on access, as browsers do when storage is blocked. Returns a restore function. */
function blockWindowStorage(name: 'localStorage' | 'sessionStorage'): () => void {
  const original = Object.getOwnPropertyDescriptor(window, name);
  Object.defineProperty(window, name, {
    configurable: true,
    get() {
      throw new DOMException('denied', 'SecurityError');
    },
  });
  return () => {
    if (original) Object.defineProperty(window, name, original);
    else delete (window as unknown as Record<string, unknown>)[name];
  };
}

describe('safe-storage', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('reads/writes/removes through a working storage by name', () => {
    safeStorageSet('session', 'k', 'v');
    expect(safeStorageGet('session', 'k')).toBe('v');
    expect(sessionStorage.getItem('k')).toBe('v');
    safeStorageRemove('session', 'k');
    expect(safeStorageGet('session', 'k')).toBeNull();
  });

  it('reads/writes/removes through a given Storage object', () => {
    const store: Record<string, string> = {};
    const storage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => void (store[k] = v),
      removeItem: (k: string) => void delete store[k],
    } as unknown as Storage;

    safeItemSet(storage, 'k', 'v');
    expect(safeItemGet(storage, 'k')).toBe('v');
    safeItemRemove(storage, 'k');
    expect(safeItemGet(storage, 'k')).toBeNull();
  });

  it('never throws when the underlying Storage object throws', () => {
    expect(() => safeItemSet(throwingStorage, 'k', 'v')).not.toThrow();
    expect(() => safeItemRemove(throwingStorage, 'k')).not.toThrow();
    expect(safeItemGet(throwingStorage, 'k')).toBeNull();
  });

  it.each(['localStorage', 'sessionStorage'] as const)(
    'never throws when window.%s is blocked',
    windowName => {
      const name = windowName === 'localStorage' ? 'local' : 'session';
      const restore = blockWindowStorage(windowName);
      try {
        expect(() => safeStorageSet(name, 'k', 'v')).not.toThrow();
        expect(() => safeStorageRemove(name, 'k')).not.toThrow();
        expect(safeStorageGet(name, 'k')).toBeNull();
      } finally {
        restore();
      }
    }
  );
});

describe('isLocalStorageAvailable', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is true for a working storage and leaves nothing behind', () => {
    localStorage.clear();
    expect(isLocalStorageAvailable()).toBe(true);
    expect(localStorage.length).toBe(0);
  });

  it.each(['getItem', 'setItem'] as const)('is false when %s throws', method => {
    jest.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(isLocalStorageAvailable()).toBe(false);
  });
});
