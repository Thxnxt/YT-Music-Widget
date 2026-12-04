const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '../src/renderer/style.css'), 'utf8');

function lineHeight(selector) {
  const block = new RegExp(`^\\.${selector}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  assert.ok(block, `.${selector} block exists`);
  const m = /line-height:\s*([\d.]+)\s*;/.exec(block[1]);
  assert.ok(m, `.${selector} sets a unitless line-height`);
  return Number(m[1]);
}

test('title and artist line-height leaves room for Thai tone marks (overflow is hidden)', () => {
  assert.ok(lineHeight('title') >= 1.4, 'title line-height too tight');
  assert.ok(lineHeight('artist') >= 1.4, 'artist line-height too tight');
});

function block(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`^${escaped}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  assert.ok(m, `${selector} block exists`);
  return m[1];
}

test('font stack: SF Pro first, then Inter, then Thai-capable system fonts', () => {
  const m = /font-family:\s*([^;]+);/.exec(block('html, body'));
  assert.ok(m, 'html, body sets font-family');
  const fonts = m[1].split(',').map((s) => s.trim());
  assert.equal(fonts[0], "'SF Pro Display'");
  assert.ok(fonts.indexOf("'Inter'") > 0, 'Inter is in the stack');
  assert.ok(fonts.indexOf("'Inter'") < fonts.indexOf("'Leelawadee UI'"), 'Inter comes before Leelawadee UI');
});

test('every @font-face is Inter, weights 500, 600 and 700', () => {
  const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);
  assert.equal(faces.length, 3);
  const weights = [];
  for (const f of faces) {
    assert.match(f, /font-family:\s*'Inter'/);
    weights.push(Number(/font-weight:\s*(\d+)/.exec(f)[1]));
    assert.match(f, /url\('fonts\/inter-latin-\d+-normal\.woff2'\)/);
  }
  assert.deepEqual(weights.sort(), [500, 600, 700]);
});

test('hover fade: bar goes see-through (default ~25%, adjustable via --hover-opacity) with a short opacity transition', () => {
  const op = /opacity:\s*var\(--hover-opacity,\s*([\d.]+)\)/.exec(block('body.hover .bar'));
  assert.ok(op, 'body.hover .bar takes its opacity from --hover-opacity');
  assert.ok(Number(op[1]) >= 0.2 && Number(op[1]) <= 0.3, `default opacity ${op[1]}`);
  const tr = /transition:\s*opacity\s+(\d+)ms/.exec(block('.bar'));
  assert.ok(tr, '.bar has an opacity transition');
  assert.ok(Number(tr[1]) <= 250, `transition ${tr[1]}ms`);
});

test('move mode: card is fully opaque and shows a drag outline, declared after the hover rule', () => {
  const b = block('body.moving .bar');
  assert.match(b, /opacity:\s*1\s*;/);
  assert.match(b, /outline:/);
  assert.ok(css.indexOf('body.moving .bar') > css.indexOf('body.hover .bar'), 'moving rule must win over hover');
});

test('accent colours are CSS variables with the old look as fallback', () => {
  assert.match(block('.info'), /var\(--info-bg,\s*rgba\(40, 10, 10, 0\.7\)\)/);
  assert.match(block('.timing'), /var\(--timing-bg,/);
  assert.match(block('.progress i'), /var\(--accent-light,\s*#fff\)/);
  assert.match(block('.eq i'), /var\(--accent-light,\s*#fff\)/);
});
