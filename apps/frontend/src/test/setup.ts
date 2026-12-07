import '@testing-library/jest-dom/vitest'

// React Flow (@xyflow/react) relies on ResizeObserver, which jsdom does not
// implement. A no-op polyfill is enough for component tests (the real canvas is
// not laid out under jsdom).
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

if (!('ResizeObserver' in globalThis)) {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver
}

// Carbon's UI shell reads window.matchMedia, which jsdom does not implement.
if (typeof window.matchMedia !== 'function') {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}
