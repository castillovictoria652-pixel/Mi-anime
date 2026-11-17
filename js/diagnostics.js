const MAX_EVENTS = 120;
const SECRET_KEYS = /token|password|authorization|secret|cookie|api.?key/i;
let sequence = 0;

function safeValue(value) {
  if (value instanceof Error) return String(value.message || value.name || 'Error').slice(0, 240);
  if (typeof value === 'string') {
    return value
      .replace(/https?:\/\/[^\s"'\x60]+/gi, raw => {
        try { const url = new URL(raw); return url.origin + url.pathname; }
        catch { return '[url]'; }
      })
      .slice(0, 240);
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value == null) return value;
  if (Array.isArray(value)) return value.slice(0, 8).map(safeValue);
  if (typeof value === 'object') {
    const result = {};
    for (const [key, item] of Object.entries(value).slice(0, 12)) {
      if (!SECRET_KEYS.test(key)) result[key] = safeValue(item);
    }
    return result;
  }
  return String(value).slice(0, 120);
}

export function createDiagnostics() {
  const events = [];
  const subscribers = new Set();

  function record(type, detail = {}, level = 'info') {
    const item = Object.freeze({
      id: ++sequence,
      at: new Date().toISOString(),
      elapsedMs: Math.round(globalThis.performance?.now?.() || 0),
      type: String(type).slice(0, 80),
      level,
      detail: safeValue(detail)
    });
    events.push(item);
    if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
    subscribers.forEach(callback => {
      try { callback(item); } catch { /* Diagnostics must never break the app. */ }
    });
    return item;
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('error', event => {
      record('window.error', { message: event.message, file: event.filename, line: event.lineno }, 'error');
    });
    window.addEventListener('unhandledrejection', event => {
      record('promise.unhandled-rejection', { reason: safeValue(event.reason) }, 'error');
    });
    window.addEventListener('online', () => record('network.online'));
    window.addEventListener('offline', () => record('network.offline', {}, 'warning'));
    document.addEventListener('visibilitychange', () => record('app.visibility', { state: document.visibilityState }));
  }

  return Object.freeze({
    record,
    getEvents: () => events.slice(),
    clear() { events.length = 0; record('diagnostics.cleared'); },
    subscribe(callback) {
      if (typeof callback !== 'function') return () => {};
      subscribers.add(callback);
      return () => subscribers.delete(callback);
    },
    snapshot(context = {}) {
      return Object.freeze({
        capturedAt: new Date().toISOString(),
        context: safeValue(context),
        eventCount: events.length,
        events: events.slice()
      });
    }
  });
}
