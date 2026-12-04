// Card colours derived from the album cover. Classic script (loaded by index.html) that also works with require().
(function () {
  // bitmap: BGRA bytes (Electron's NativeImage.toBitmap order), width * height pixels. Returns {r,g,b} or null.
  function dominantColor(bitmap, width, height) {
    const n = Math.min(width * height, Math.floor(bitmap.length / 4));
    let wr = 0, wg = 0, wb = 0, wsum = 0;
    for (let i = 0; i < n; i++) {
      const b = bitmap[i * 4], g = bitmap[i * 4 + 1], r = bitmap[i * 4 + 2], a = bitmap[i * 4 + 3];
      if (a < 128) continue;
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      const v = max / 255;
      const sat = max === 0 ? 0 : (max - min) / max;
      // colourful pixels count most; near-black and near-white pixels barely count
      let w = sat * sat + 0.05;
      if (v < 0.15 || v > 0.95) w *= 0.2;
      wr += r * w; wg += g * w; wb += b * w; wsum += w;
    }
    if (wsum === 0) return null;
    return { r: Math.round(wr / wsum), g: Math.round(wg / wsum), b: Math.round(wb / wsum) };
  }

  function rgbToHsl({ r, g, b }) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (d === 0) return { h: 0, s: 0, l };
    const s = d / (1 - Math.abs(2 * l - 1));
    let h;
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return { h: (h * 60 + 360) % 360, s, l };
  }

  function hslToRgb(h, s, l) {
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return [r, g, b].map((v) => Math.round((v + m) * 255));
  }

  const css = (h, s, l, a) => {
    const [r, g, b] = hslToRgb(h, s, l);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  };

  // CSS custom properties for the card: a dark tint for the text panel and the clock panel, a light tint for
  // the progress bar and equalizer.
  function accentVars(rgb) {
    const { h, s } = rgbToHsl(rgb);
    return {
      '--info-bg': css(h, Math.min(s, 0.65), 0.22, 0.85),
      '--timing-bg': css(h, Math.min(s, 0.5), 0.1, 0.92),
      '--accent-light': css(h, Math.min(s, 0.9), 0.82, 1),
    };
  }

  const api = { dominantColor, accentVars };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.Accent = api;
})();
