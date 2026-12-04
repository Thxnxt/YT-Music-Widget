const DEFAULT_MARGIN = 24;

function clamp(v, min, max) {
  return Math.min(Math.max(v, min), Math.max(min, max));
}

// Keeps a hand-placed card fully inside the work area (a monitor may have been unplugged or resized).
function clampPosition(pos, workArea, size) {
  return {
    x: clamp(pos.x, workArea.x, workArea.x + workArea.width - size.width),
    y: clamp(pos.y, workArea.y, workArea.y + workArea.height - size.height),
  };
}

function computeBounds(corner, workArea, size, margin = DEFAULT_MARGIN, customPosition = null) {
  const { width, height } = size;
  if (corner === 'custom' && customPosition) return { ...clampPosition(customPosition, workArea, size), width, height };
  const left = workArea.x + margin;
  const right = workArea.x + workArea.width - width - margin;
  const top = workArea.y + margin;
  const bottom = workArea.y + workArea.height - height - margin;
  const x = corner.endsWith('left') ? left : right;
  const y = corner.startsWith('top') ? top : bottom;
  return { x, y, width, height };
}

module.exports = { computeBounds, clampPosition };
