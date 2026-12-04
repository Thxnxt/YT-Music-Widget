const SIZES = ['small', 'medium', 'large'];
const SCALES = { small: 0.8, medium: 1, large: 1.3 };
const HOVER_OPACITIES = [0.1, 0.25, 0.5, 1];

function scaleFor(name) {
  return SCALES[name] || 1;
}

function scaledSize(base, name) {
  const s = scaleFor(name);
  return { width: Math.round(base.width * s), height: Math.round(base.height * s) };
}

module.exports = { SIZES, SCALES, HOVER_OPACITIES, scaleFor, scaledSize };
