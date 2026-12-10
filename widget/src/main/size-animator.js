// Eases the card from its current scale to a new one, so dragging the Size slider grows and shrinks the card
// smoothly instead of jumping in 5% steps. A new target mid-flight starts from wherever the card is now.
function createSizeAnimator({ apply, duration = 140, frameMs = 16, now = Date.now, setIntervalFn = setInterval, clearIntervalFn = clearInterval }) {
  let current = null;
  let from = 0;
  let to = 0;
  let startedAt = 0;
  let timer = null;

  function stop() {
    if (timer !== null) clearIntervalFn(timer);
    timer = null;
  }

  function tick() {
    const t = Math.min(1, (now() - startedAt) / duration);
    current = from + (to - from) * (1 - Math.pow(1 - t, 3));
    apply(current);
    if (t >= 1) stop();
  }

  return {
    snapTo(scale) {
      stop();
      current = scale;
      apply(scale);
    },
    animateTo(scale) {
      if (current === null || scale === to && timer === null && current === scale) return this.snapTo(scale);
      from = current;
      to = scale;
      startedAt = now();
      if (timer === null) timer = setIntervalFn(tick, frameMs);
    },
    stop,
    isAnimating: () => timer !== null,
    current: () => current,
  };
}

module.exports = { createSizeAnimator };
