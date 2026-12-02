// The widget window is click-through, so it never sees mouse events. Instead main polls the cursor
// position and tells the renderer when the pointer is over the card.

function nextHoverState(prev, point, bounds, marginPx = 4) {
  const m = prev ? marginPx : 0;
  const left = bounds.x - m;
  const top = bounds.y - m;
  const right = bounds.x + bounds.width + m;
  const bottom = bounds.y + bounds.height + m;
  return point.x >= left && point.x < right && point.y >= top && point.y < bottom;
}

function createHoverWatcher({ getBounds, getCursor, onChange, intervalMs = 100 }) {
  let timer = null;
  let hovered = false;

  function set(next) {
    if (next === hovered) return;
    hovered = next;
    onChange(hovered);
  }

  function poll() {
    set(nextHoverState(hovered, getCursor(), getBounds()));
  }

  return {
    start() {
      if (timer) return;
      timer = setInterval(poll, intervalMs);
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
      set(false);
    },
  };
}

module.exports = { nextHoverState, createHoverWatcher };
