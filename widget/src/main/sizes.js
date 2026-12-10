// Card size is a percentage of the 540 x 80 base card; hover opacity is how solid the card stays under the pointer.
const SIZE_RANGE = { min: 70, max: 150, step: 5, def: 100 };
const OPACITY_RANGE = { min: 0.1, max: 1, step: 0.05, def: 0.25 };
// before v0.5.3 the size was one of three names
const LEGACY_SIZES = { small: 80, medium: 100, large: 130 };

// Nearest allowed value inside the range, or null when the input is not a number at all.
function snap(value, range) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const clamped = Math.min(range.max, Math.max(range.min, value));
  return Math.round(Math.round(clamped / range.step) * range.step * 100) / 100;
}

function normalizeSize(value) {
  if (Object.prototype.hasOwnProperty.call(LEGACY_SIZES, value)) return LEGACY_SIZES[value];
  const s = snap(value, SIZE_RANGE);
  return s === null ? SIZE_RANGE.def : s;
}

function normalizeOpacity(value) {
  const s = snap(value, OPACITY_RANGE);
  return s === null ? OPACITY_RANGE.def : s;
}

function scaleFor(size) {
  return normalizeSize(size) / 100;
}

function scaledSize(base, size) {
  const s = scaleFor(size);
  return { width: Math.round(base.width * s), height: Math.round(base.height * s) };
}

module.exports = { SIZE_RANGE, OPACITY_RANGE, snap, normalizeSize, normalizeOpacity, scaleFor, scaledSize };
