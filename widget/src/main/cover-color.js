const { dominantColor } = require('../renderer/accent');

// The extension is trusted only as far as its token; the widget still fetches covers from YouTube hosts only.
const ALLOWED_HOSTS = ['ytimg.com', 'googleusercontent.com', 'ggpht.com'];

function isAllowedCoverUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    if (url.port !== '' && url.port !== '443') return false;
    return ALLOWED_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

// fetchFn(url, {signal, headers}) -> fetch-like response; decode(buffer) -> {bitmap, width, height} | null (BGRA).
// Resolves to {r,g,b}, or null for any failure (the card then keeps its default colours).
function createCoverColorLoader({ fetchFn, decode, maxBytes = 2 * 1024 * 1024, timeoutMs = 5000, cacheSize = 30 }) {
  const cache = new Map();
  return async function load(url) {
    if (!isAllowedCoverUrl(url)) return null;
    if (cache.has(url)) return cache.get(url);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchFn(url, { signal: controller.signal, headers: { Accept: 'image/jpeg,image/png' } });
      if (!res.ok) return null;
      const declared = Number(res.headers && res.headers.get && res.headers.get('content-length'));
      if (Number.isFinite(declared) && declared > maxBytes) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > maxBytes) return null;
      const img = decode(buf);
      if (!img) return null;
      const color = dominantColor(img.bitmap, img.width, img.height);
      if (color) {
        cache.set(url, color);
        if (cache.size > cacheSize) cache.delete(cache.keys().next().value);
      }
      return color;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
}

module.exports = { isAllowedCoverUrl, createCoverColorLoader, ALLOWED_HOSTS };
