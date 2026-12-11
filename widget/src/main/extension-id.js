const crypto = require('node:crypto');

// Chrome and Opera derive an extension's id from its public key: the first 128 bits of the SHA-256 of the
// key, written with the letters a to p. A manifest "key" therefore pins the id of an unpacked extension.
function extensionIdFromKey(base64Key) {
  if (typeof base64Key !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(base64Key)) return null;
  const der = Buffer.from(base64Key, 'base64');
  if (der.length === 0) return null;
  const hex = crypto.createHash('sha256').update(der).digest('hex').slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

const ID_RE = /^[a-p]{32}$/;

// The extension origins that may ask the widget for the pairing token: the copy the app ships (its id comes
// from the key in its manifest) and the copies published in an extension store (their ids are listed in main.js).
function pairOriginsFor({ manifestKey, storeIds = [] }) {
  const ids = [extensionIdFromKey(manifestKey), ...storeIds].filter((id) => typeof id === 'string' && ID_RE.test(id));
  return [...new Set(ids)].map((id) => `chrome-extension://${id}`);
}

module.exports = { extensionIdFromKey, pairOriginsFor };
