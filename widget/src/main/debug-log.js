// In-memory ring buffer of recent events, saved to a file from the tray menu when something looks off.
function createDebugLog(capacity = 300) {
  let items = [];
  return {
    add(kind, data) {
      items.push({ t: Date.now(), kind, data: JSON.parse(JSON.stringify(data ?? {})) });
      if (items.length > capacity) items = items.slice(items.length - capacity);
    },
    entries() {
      return items.map((e) => ({ t: e.t, kind: e.kind, data: JSON.parse(JSON.stringify(e.data)) }));
    },
    toText() {
      return items.map((e) => `${new Date(e.t).toISOString()} ${e.kind} ${JSON.stringify(e.data)}`).join('\n') + '\n';
    },
  };
}

module.exports = { createDebugLog };
