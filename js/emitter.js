// Minimal publish/subscribe used by the store, prefs, router and UI state.
export function emitter() {
  const subs = new Set();
  return {
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
    emit(...a) { for (const fn of [...subs]) fn(...a); },
  };
}
