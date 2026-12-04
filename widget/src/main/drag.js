// Moving the card by hand: the renderer only says "mouse down" / "mouse up"; main follows the cursor.
function dragBounds(startCursor, startBounds, cursor) {
  return {
    x: startBounds.x + (cursor.x - startCursor.x),
    y: startBounds.y + (cursor.y - startCursor.y),
    width: startBounds.width,
    height: startBounds.height,
  };
}

function createDragger({ getCursor, getBounds, setBounds, intervalMs = 16, setIntervalFn = setInterval, clearIntervalFn = clearInterval }) {
  let id = null;
  let startCursor = null;
  let startBounds = null;
  return {
    start() {
      if (id !== null) return;
      startCursor = getCursor();
      startBounds = getBounds();
      id = setIntervalFn(() => setBounds(dragBounds(startCursor, startBounds, getCursor())), intervalMs);
    },
    stop() {
      if (id !== null) clearIntervalFn(id);
      id = null;
    },
    isDragging: () => id !== null,
  };
}

module.exports = { dragBounds, createDragger };
