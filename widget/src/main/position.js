const DEFAULT_MARGIN = 24;

function computeBounds(corner, workArea, size, margin = DEFAULT_MARGIN) {
  const { width, height } = size;
  const left = workArea.x + margin;
  const right = workArea.x + workArea.width - width - margin;
  const top = workArea.y + margin;
  const bottom = workArea.y + workArea.height - height - margin;
  const x = corner.endsWith('left') ? left : right;
  const y = corner.startsWith('top') ? top : bottom;
  return { x, y, width, height };
}

module.exports = { computeBounds };
